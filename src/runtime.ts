import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, existsSync, lstatSync, mkdirSync, realpathSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import type { Config } from './config.js'
import type { Store, Row } from './store/index.js'
import { hostVersionValid, ownerLedger } from './panel/routes.js'
import { decodeJson, encodeJson, redact } from './store/codec.js'
import { createPolicy } from './domain/policy.js'
import { revalidate, grantMandate } from './domain/mandate.js'
import { assignmentId, ticketId, threadKey } from './domain/ids.js'
import { transition as transitionTicket, validateTicketBrief, type Ticket, type TicketBrief, type TicketReview, type TicketReviewAction } from './domain/ticket.js'
import { createSessionHost, SessionHostError, SessionSource, type SessionProjectionCut, type SessionProjectionHost, type SessionQueryHost } from './sources/session.js'
import { SessionWorkSource, type SessionWorkListInput } from './sources/session-work.js'
import { SourceRegistry } from './sources/registry.js'
import { createEngine } from './engine/index.js'
import { startEval, settleEval } from './engine/eval.js'
import { startWorker, spawnerFromContext, type WorkerHandle } from './sessions/worker.js'
import { resumeAgentWorker, startAgentWorker, type AgentWorkerHandle, type WorkerAgentHost } from './sessions/agent-worker.js'
import { resolveExecutionBoundary, type BoundaryDecision } from './isolation/boundary.js'
import { IsolatedShell } from './isolation/shell.js'
import { COPY_RECEIPT_SCHEMA, prepareTicketCopy, sourceDigest, ticketCopyRetention, toTicketCopyRecord, type TicketCopyRecord } from './isolation/workcopy.js'
import { executeGoBash, validateGoBashParams } from './tools/go-bash.js'
import { generateReport, inspectReport, isAcceptableReport, isFinalReportState, validateReport, type FinalReport } from './engine/report.js'
import type { WorkerGuardSnapshot, RoleGuardRuntime } from './tools/runtime.js'
import { createWatchdog, type WatchdogAssignment } from './engine/watchdog.js'
import { sampleDeviation } from './sessions/watchdog.js'
import { createWorkspaceRuntime } from './workspace/runtime.js'
import { foldConversation } from './workspace/conversation.js'
import { createWorkItemService } from './workspace/work-items.js'
import { createWorkItemViews } from './workspace/work-item-views.js'
import { outputPathAllowed, prepareOutputs, previewOutput, registerOutputs, type OutputFence, type OutputBundle } from './workspace/local-outputs.js'
import { queryOwnerTasks, type TaskQuery } from './workspace/task-search.js'
import { createScopePreferences } from './workspace/scope-preferences.js'
import { createSessionActions, type SessionActionInput, type SessionTargetBinding } from './workspace/session-actions.js'
import { createWorkspaceImages } from './workspace/images.js'
import { createDeliveries, type DeliveryDispatchRecord, type DeliveryImageCapability, type DeliveryImageReference, type DeliveryModelSelection, type DeliveryTargetState, type DeliveryWakeDecision } from './workspace/deliveries.js'
import { chatModels } from './workspace/chat-model.js'
import { createStageModels, type StageCallConfig, type StageCatalogPort, type StageModelInfo } from './workspace/stage-models.js'
import { createStageCallHost, createStageLocateService, type StageCallHost, type StageLlmHost, type StageLocateService } from './workspace/stage-call.js'
import { WorkspaceError } from './workspace/commands.js'
import { createSessionDecisions, sessionDecisionDigest, sessionDecisionSnapshotDigest, type SessionDecisionProjection, type SessionDecisionDispatchDecision, type SessionDecisionRecord } from './workspace/session-decisions.js'
import { createConfigMutations, type ConfigMutationJSON, type ConfigMutationKind } from './workspace/config-mutations.js'
import type { Spawner } from './sessions/worker.js'
import { approvalImpact } from './engine/approval-impact.js'

/** Narrow Host adapter; DSH's live APIs remain at this boundary. */
// Read only the running installation's public package manifest. Never scan a profile or credentials.
export function dshHostVersion(root = process.env.DSH_INSTALL_DIR): string | null {
  try {
    if (!root || !isAbsolute(root)) return null
    const file = join(root, 'package.json'), stat = lstatSync(file)
    if (!stat.isFile() || stat.size > 262144) return null
    const pkg = JSON.parse(readFileSync(file, 'utf8')) as { name?: unknown; version?: unknown }
    return pkg?.name === '@deepseek-ai/dsh' && typeof pkg.version === 'string' && hostVersionValid(pkg.version) ? pkg.version : null
  } catch { return null }
}
function capability(probe: () => boolean): boolean { try { return probe() === true } catch { return false } }

export interface RuntimeContext {
  readonly agents: { get(id: string): any; create(input: any): Promise<any>; resume?(input: any): Promise<any> }
  readonly agentPresets: { mount(ctx: any, id: string): Promise<unknown>; composedPreset(ctx: any): string | undefined }
  readonly subagents: { startActivation(input: any): Promise<any>; interrupt?(id: string, cause: any): unknown }
  readonly sessionQuery: SessionQueryHost
  readonly sessionProjections?: SessionProjectionHost
  readonly remoteAccess?: { allows(resource: { kind: 'session' | 'workspace'; id: string }): boolean }
  readonly workspaceRegistry?: { list(): readonly { id: string; title: string; sessionIds: readonly string[] }[] }
  readonly get?: (name: string) => any
  readonly sessions?: { flush(session: any): Promise<boolean> }
  /** Durable Host attachment store; `saveImage` validates and commits immutable image bytes. */
  readonly attachments?: { saveImage(input: { data: Uint8Array; mediaType: string; name?: string }): Promise<any> }
  /**
   * Installed rc.5 exact continued-question answer service. `answer` only accepts the exact live
   * ordinary root Agent and a `continued` call, throws a coded error for a contract refusal and
   * returns true when the reply was admitted into that Agent's inbox (never completion/approval).
   */
  readonly userQuestions?: { answer(agent: any, callId: string, answer: { answers: readonly { id: string; selected: readonly string[]; custom?: string }[] }): boolean }
  readonly agentDefaultModel?: { currentSelection(): any }
  readonly llm?: { resolveCallConfig?(input: { provider: string; model: string }): Promise<any>; resolveModelInfo(provider: string, model: string, signal?: AbortSignal): Promise<any>; listProviders?(): readonly { id: string; name: string }[]; listModels?(provider: string): Promise<readonly { provider: string; id: string; name: string }[]>; prepareCall?(config: StageCallConfig, signal: AbortSignal | undefined, configure: (controls: Omit<StageCallConfig, 'provider' | 'model'>, info: StageModelInfo) => Omit<StageCallConfig, 'provider' | 'model'>): Promise<{ readonly config: StageCallConfig; stream(options: Readonly<Record<string, unknown>>): AsyncIterable<unknown> }>; stream?(options: Readonly<Record<string, unknown>>): AsyncIterable<unknown> }
  readonly effect: (factory: () => (() => void | Promise<void>)) => unknown
  readonly on: (event: string, callback: (...args: any[]) => any) => (() => void)
}
const safeConfigJSON = (value: unknown): ConfigMutationJSON => JSON.parse(JSON.stringify(value)) as ConfigMutationJSON
const message = (text: string) => ({ id: randomUUID(), role: 'user', content: [{ type: 'text', text }], source: { kind: 'superagent', form: 'notice', summary: 'Superagent runtime context' } })
/** Durable target evidence: the exact message id must be committed to the target session log.
 * A Host inbox splice is a committed event; an accepted dispatch is never inferred from a call return.
 */
function deliverySeen(snapshot: any, sessionId: string, messageId: string): boolean {
  return Boolean(snapshot?.session?.id === sessionId && Array.isArray(snapshot?.events) && snapshot.events.some((event: any) =>
    event?.type === 'user/message' && event.data?.id === messageId
    || event?.type === 'agent/inbox/spliced' && Array.isArray(event.data?.inserted) && event.data.inserted.some((item: any) => item?.id === messageId)))
}
/** Real interruption evidence from the target's committed log: an aborted/interrupted turn that
 * ended at or after the stop fence. Another actor's older abort never lends evidence to this stop.
 */
function stopSnapshot(snapshot: any, targetId: string): boolean {
  return snapshot?.session?.id === targetId && Array.isArray(snapshot.events)
}

function stopAbortEvidence(snapshot: any, since: number): 'turn-aborted' | undefined {
  // Only the most recent turn can prove this stop. An earlier aborted turn may
  // precede a later active or normally completed turn in the same snapshot.
  const end = snapshot.events.findLastIndex((event: any) => event?.type === 'turn/end' || event?.type === 'turn/start')
  const event = snapshot.events[end]
  if (event?.type !== 'turn/end' || (event.data?.reason?.kind !== 'aborted' && event.data?.reason?.kind !== 'interrupted')) return undefined
  return typeof event.time === 'number' && Number.isFinite(event.time) && event.time >= since ? 'turn-aborted' : undefined
}
/** An open turn (start without a later end) means the stop cannot be claimed as effective yet. */
function hasOpenTurn(snapshot: any): boolean {
  if (!Array.isArray(snapshot?.events)) return false
  const start = snapshot.events.findLastIndex((event: any) => event?.type === 'turn/start')
  return start >= 0 && !snapshot.events.slice(start + 1).some((event: any) => event?.type === 'turn/end')
}

/** Every tool execution obtains a fresh trusted DB snapshot, not model-supplied ids. */
export function readWorkerSnapshot(store: Store, sessionId: string): WorkerGuardSnapshot | undefined {
  const row = store.repos.assignment.all().find(row => row.session_id === sessionId)
  if (!row) return undefined
  const ticket = store.repos.ticket.get(row.ticket_id)
  if (!ticket) return undefined
  return { sessionId, workdir: String(ticket.workdir), binding: { assignmentId: row.id as any, ticketId: row.ticket_id as any }, ticket: { id: ticket.id as any, state: ticket.state as any, currentAssignment: ticket.current_assignment as any }, assignment: { id: row.id as any, ticketId: row.ticket_id as any, sessionId, state: row.state as any } }
}

const WORKER_COPY_KV = (ticket: string) => `worker-copy:v1:${ticket}`

/** Compare two directories by canonical identity when both exist. */
function samePath(left: string, right: string): boolean {
  try { return realpathSync(left) === realpathSync(right) } catch { return resolve(left) === resolve(right) }
}

function errorCodeOf(error: unknown, fallback = 'SA_EXECUTION_FAILED'): string {
  const code = (error as { code?: unknown } | undefined)?.code
  return typeof code === 'string' && /^SA_/.test(code) ? code : fallback
}

const SESSION_READ_MAX_MESSAGES = 10
const SESSION_READ_DEFAULT_MESSAGES = 5
const SESSION_READ_MAX_CHARS = 2_000

function safeSessionProject(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { kind: 'unknown', key: 'unknown' }
  const row = value as Record<string, unknown>
  const kind = row.kind === 'project' || row.kind === 'unassigned' || row.kind === 'unknown' ? row.kind : 'unknown'
  const key = typeof row.key === 'string' && row.key.length <= 256 ? row.key : kind
  return { kind, key, ...(kind === 'project' && typeof row.name === 'string' ? { name: redact(row.name.slice(0, 240)) } : {}) }
}

function safeSessionWorkItem(value: any): Record<string, unknown> {
  const result: Record<string, unknown> = {
    sessionId: typeof value?.sessionId === 'string' ? value.sessionId : '',
    title: typeof value?.title === 'string' ? redact(value.title.slice(0, 240)) : '',
    project: safeSessionProject(value?.project),
    runtime: typeof value?.runtime === 'string' ? value.runtime : 'unknown',
    observedAt: Number.isFinite(value?.observedAt) ? value.observedAt : 0,
    evidence: typeof value?.evidence === 'string' ? value.evidence : 'unavailable',
  }
  for (const key of ['objective', 'goalPhase', 'progress', 'nextAction', 'blocker', 'decision']) {
    if (typeof value?.[key] === 'string') result[key] = redact(value[key].slice(0, 600))
  }
  if (Array.isArray(value?.done)) result.done = value.done.slice(0, 3).filter((item: unknown) => typeof item === 'string').map((item: string) => redact(item.slice(0, 600)))
  if (value?.result && typeof value.result === 'object' && ['goal-complete', 'unverified'].includes(String(value.result.state))) {
    result.result = { state: value.result.state, acceptanceVerified: false, ...(typeof value.result.summary === 'string' ? { summary: redact(value.result.summary.slice(0, 600)) } : {}) }
  }
  if (typeof value?.factRevision === 'string' && /^[a-f0-9]{64}$/.test(value.factRevision)) result.factRevision = value.factRevision
  return result
}

function safeSessionCandidate(value: any): Record<string, unknown> {
  return { sessionId: value?.sessionId, title: typeof value?.title === 'string' ? redact(value.title.slice(0, 240)) : '', project: safeSessionProject(value?.project), ...(typeof value?.matchField === 'string' ? { matchField: value.matchField } : {}), ...(typeof value?.matchText === 'string' ? { matchText: redact(value.matchText.slice(0, 600)) } : {}), ...(typeof value?.factRevision === 'string' ? { factRevision: value.factRevision } : {}), ...(typeof value?.observedAt === 'number' ? { observedAt: value.observedAt } : {}), ...(typeof value?.evidence === 'string' ? { evidence: value.evidence } : {}) }
}

const sessionProjectKeyForTool = (value: any): string | undefined => value?.kind === 'project' && typeof value.key === 'string' ? `project:${value.key}` : value?.kind === 'unassigned' || value?.kind === 'unknown' ? value.kind : undefined

const validSessionIdForTool = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:@/-]{0,199}$/.test(value) && !value.includes('://')
const validProjectKeyForTool = (value: unknown): value is string => value === 'unassigned' || value === 'unknown' || typeof value === 'string' && /^project:[a-zA-Z0-9][a-zA-Z0-9_.:@/-]{0,199}$/.test(value)

/** Synthetic tests may inject a fake Spawner; production never obtains an execution bypass from Config or HTTP. */
export interface RuntimeTestAdapter { readonly spawner: Spawner; readonly legacyInput?: boolean }
type TicketReviewInput = { readonly epoch: string; readonly ticketId: string } & (
  | { readonly action: 'status' }
  | { readonly action: TicketReviewAction; readonly assignmentId: string; readonly reportRevision: string; readonly reason?: string }
)
export function createRuntime(ctx: RuntimeContext, store: Store, config: Config, roleGuard?: RoleGuardRuntime, testAdapter?: RuntimeTestAdapter) {
  let policy = createPolicy({ acceptedSources: config.sources.map(row => row.id as any), acceptMode: config.acceptMode, confirm: config.confirm, bots: config.bots, paused: config.paused, evalTimeoutMs: config.evalTimeoutMs, budgets: { maxWorkers: config.maxWorkers, maxStepsPerTicket: config.maxStepsPerTicket, maxTokensPerTicket: config.maxTokensPerTicket, maxDurationMsPerTicket: config.maxDurationMsPerTicket, maxRetries: config.maxRetries, queueLimit: config.queueLimit, watchdog: { intervalMs: config.watchdogIntervalMs, stallMs: config.stallMs, repeatCallThreshold: config.repeatCallThreshold } } })
  const sources = new SourceRegistry()
  const workers = new Map<string, WorkerHandle>()
  const ownedHandles: any[] = []
  /** Live handles published by a cold wake; disposal returns the Session to cold without deleting it. */
  const wokeHandles: any[] = []
  const tasks = new Set<Promise<unknown>>()
  const controller = new AbortController()
  const sessionHost = createSessionHost(() => ctx.sessionQuery, () => ctx.get ? ctx.get('sessionProjections') : ctx.sessionProjections)
  const remoteAccess = (): RuntimeContext['remoteAccess'] => ctx.get ? ctx.get('remoteAccess') : ctx.remoteAccess
  const hostVersion = dshHostVersion()
  const sessionInterfaces = () => capability(() => typeof ctx.sessionQuery.listSessions === 'function' && sessionHost.canProject())
  const healthHost = () => ({
    version: hostVersion, source: hostVersion ? 'runtime' : 'unavailable', reason: hostVersion ? 'runtime_metadata' : 'version_unavailable',
    // This is a local interface inventory, not a real Host acceptance receipt or permission grant.
    compatibility: 'unverified', capabilities: {
      sessionRead: sessionInterfaces(),
      sessionControl: capability(() => sessionInterfaces() && typeof ctx.sessionQuery.readSession === 'function' && typeof remoteAccess()?.allows === 'function' && typeof ctx.agents.get === 'function'),
      agent: capability(() => typeof ctx.agents.create === 'function' && typeof ctx.agentPresets.mount === 'function' && typeof ctx.agentPresets.composedPreset === 'function'),
      // Answering a timed user question is not a general Host tool approval adapter.
      approval: false,
    },
  })
  const canAccessSession = (id: string) => remoteAccess()?.allows?.({ kind: 'session', id }) === true
  const sessionHostFailure = (error: unknown): never => {
    if (error instanceof SessionHostError) throw new WorkspaceError(error.code, 503)
    throw error
  }
  let mainId: string | undefined
  let workspace: ReturnType<typeof createWorkspaceRuntime> | undefined
  // WorkItems use the runtime Store so drafts, confirmations, executions and evidence survive restart.
  const workItems = createWorkItemService(store)
  const workItemViews = createWorkItemViews(store, workItems)
  let sessionWork: SessionWorkSource | undefined
  let sessionActions: ReturnType<typeof createSessionActions> | undefined
  let images: ReturnType<typeof createWorkspaceImages> | undefined
  let deliveryConfirmations: ReturnType<typeof createDeliveries> | undefined
  let stageModels: ReturnType<typeof createStageModels> | undefined
  let stageCatalog: StageCatalogPort | undefined
  let stageCallHost: StageCallHost | undefined
  let stageLocate: StageLocateService | undefined
  let sessionDecisions: ReturnType<typeof createSessionDecisions> | undefined
  let configMutations: ReturnType<typeof createConfigMutations> | undefined
  let disposed = false
  let initialization: 'starting' | 'ready' | 'failed' = 'starting'
  let heartbeat: number | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  const audit = (action: string, detail: unknown, ticket?: string) => store.repos.audit.insert({ at: Date.now(), actor: 'superagent', action, ticket_id: ticket ?? null, thread_key: null, detail })
  // Stop audit carries the human operator and the exact reason (redacted by the store's audit sink).
  const auditStop = (record: Readonly<DeliveryDispatchRecord>, reason: string, detail: Record<string, unknown>) => {
    audit('session_stop', { by: 'human', sessionId: record.target.sessionId, requestId: record.requestId, confirmationId: record.confirmationId,
      operation: 'stop', reason: typeof reason === 'string' ? reason.slice(0, 2000) : '', ...detail })
  }
  const track = (task: Promise<unknown>) => { tasks.add(task); void task.catch(() => { if (!disposed) audit('runtime_error', { code: 'SA_RUNTIME_FAILURE' }) }).finally(() => tasks.delete(task)) }
  const sendRouter = async (text: string, wake = false, id?: string) => { if (!mainId) throw new Error('runtime: Router not ready'); const agent = ctx.agents.get(mainId); if (!agent) throw new Error('runtime: Router missing'); const value = { ...message(text), ...(id ? { id } : {}) }; await (wake ? agent.followup(value) : agent.inject(value)) }
  const engine = createEngine(store, { get policy() { return policy }, queueLimit: config.queueLimit, maxEvalRequeues: config.maxEvalRequeues, outbox: { maxRetries: config.outboxMaxAttempts, backoffMs: config.outboxBackoffMs, backoffMaxMs: config.outboxBackoffMaxMs, onDropped: row => audit('outbox_dropped', { id: row.id }) } }, {
    liveSessionIds: () => new Set(store.repos.assignment.all().map(row => String(row.session_id)).filter(id => ctx.agents.get(id))),
    sender: { async send(row) { const thread = store.repos.thread.get(row.threadKey); const source = thread ? sources.get(thread.source as any) : undefined; if (!source) throw new Error('source unavailable'); await source.reply(row.channel, row.threadKey, row.body, row.idempotencyKey) } },
  })
  const spawner = testAdapter?.spawner ?? spawnerFromContext({ subagents: ctx.subagents, agents: ctx.agents, superagentRoleGuard: roleGuard })
  // One production execution-boundary decision, consulted by start, recovery and the tool guard.
  const boundary: BoundaryDecision = resolveExecutionBoundary(config)
  const isolated = new IsolatedShell()
  /** Final-report waiters for the L1 self-composed Agent path (the spawn path uses activation.result). */
  const workerCompletions = new Map<string, (report: unknown) => void>()
  // Cordis guards direct service properties; optional capabilities must use get first.
  const hostDefaultModel = ctx.get ? ctx.get('agentDefaultModel') : ctx.agentDefaultModel
  const agentHost: WorkerAgentHost = {
    agents: ctx.agents, agentPresets: ctx.agentPresets,
    ...(hostDefaultModel && typeof hostDefaultModel.currentSelection === 'function' ? { agentDefaultModel: hostDefaultModel } : {}),
  }
  /** Read the durable provenance of this Ticket's working copy. */
  const readCopyReceipt = (ticket: string): TicketCopyRecord | undefined => {
    const value = store.repos.kv.get(WORKER_COPY_KV(ticket))?.v
    return value && typeof value === 'object' ? value as TicketCopyRecord : undefined
  }
  const writeCopyReceipt = (ticket: string, record: TicketCopyRecord): void => {
    const key = WORKER_COPY_KV(ticket)
    store.repos.kv.insertOrIgnore({ k: key, v: record })
    store.db.prepare('UPDATE kv SET v = ? WHERE k = ?').run(encodeJson(record, false), key)
  }
  /**
   * L2: build or reuse the per-Ticket copy before the Assignment becomes visible.
   * Reuse requires an explicit managed-copy receipt: a bare non-empty directory is
   * never trusted as a Worker boundary.
   */
  async function ensureTicketWorkCopy(ticket: Row): Promise<{ ticketDir: string; record: TicketCopyRecord }> {
    const brief = ticket.brief_json as TicketBrief
    const existing = readCopyReceipt(String(ticket.id))
    const result = await prepareTicketCopy({
      sourceDir: brief.scope.repo, workRoot: config.workRoot, ticketDir: String(ticket.workdir),
      ticketId: String(ticket.id), requestedBase: brief.base.ref,
      ...(existing === undefined ? {} : { existingReceipt: existing }),
    })
    const ticketDir = realpathSync(String(ticket.workdir))
    const record = toTicketCopyRecord(result.receipt)
    if (result.reused) audit('worker_copy_reused', { ticketId: record.ticketId, baselineDigest: record.baselineDigest }, String(ticket.id))
    else {
      writeCopyReceipt(String(ticket.id), record)
      audit('worker_copy_prepared', { ticketId: record.ticketId, headLength: result.receipt.head.length, baselineDigest: record.baselineDigest, excludedPaths: record.excludedPaths, droppedSymlinks: record.droppedSymlinks }, String(ticket.id))
    }
    return { ticketDir, record }
  }
  const assignmentFor = (sessionId: string) => store.repos.assignment.all().find(row => row.session_id === sessionId)
  const ticketFor = (id: string) => { const row = store.repos.ticket.get(id); if (!row) throw new Error('ticket not found'); return row }
  const mandateValid = (ticket: Row) => {
    try { return revalidate(ticket.mandate_json as any, policy).valid } catch { return false }
  }
  const idOf = (row: Row) => String(row.id)
  const approvalsReady = (id: string) => store.repos.approval.all().filter(row => String(row.ticket_id) === id).every(row => row.state === 'approved')
  const hasSubscription = (ticket: Row) => Boolean(store.db.prepare('SELECT 1 FROM thread_subscription WHERE thread_key = ? AND ticket_id = ?').get(String(ticket.thread_key), idOf(ticket)))
  const outputKey = (assignmentId: string) => `go-output:v1:${assignmentId}`
  function authorizedCopy(id: string): string | undefined {
    if (disposed || !boundary.allowed || config.paused || engine.paused()) return
    const ticket = store.repos.ticket.get(id), receipt = readCopyReceipt(id)
    if (!ticket || !mandateValid(ticket) || !hasSubscription(ticket) || !approvalsReady(id)) return
    if (!receipt || receipt.schemaVersion !== COPY_RECEIPT_SCHEMA || receipt.ticketId !== id) return
    if (receipt.sourceDigest !== sourceDigest((ticket.brief_json as TicketBrief).scope.repo)) return
    // Only admission claims may grant a WorkItem preview; workdir is not the Ticket ID.
    if (!id.startsWith('ticket:admission:')) return
    const planId = id.slice('ticket:admission:'.length)
    if (!planId || /[\\/]/.test(planId) || !outputPathAllowed(ticket.brief_json as TicketBrief)) return
    const expected = join(config.workRoot, `admission-${planId}`)
    if (!samePath(String(ticket.workdir), expected) || !lstatSync(expected).isDirectory() || lstatSync(expected).isSymbolicLink()) return
    return realpathSync(expected)
  }
  function ownerOutput(input: { epoch: string; id: string; ref: string }) {
    const view = workItemViews.detail(input.id, input.epoch)
    const report = view?.report?.source
    if (!report || !view?.artifacts.some(row => row.kind === 'managed-output' && row.id === input.ref)) return
    try {
      const dir = authorizedCopy(report.ticketId)
      const saved = store.repos.kv.get(outputKey(report.assignmentId))?.v as OutputBundle | undefined
      if (!dir || saved?.revision !== report.revision || saved.fence.assignment !== report.assignmentId) return
      const record = saved.entries.find(row => row.ref === input.ref)
      return record && previewOutput(dir, saved.fence, record)
    } catch { return undefined }
  }
  // Audit is the durable review fence; the existing question/approval paths own attention_json.
  const readReview = (id: string): TicketReview | undefined => {
    const row = store.db.prepare("SELECT detail FROM audit WHERE ticket_id = ? AND action IN ('ticket.review_requested', 'ticket.review_decided') ORDER BY id DESC LIMIT 1").get(id)
    return typeof row?.detail === 'string' ? decodeJson<TicketReview>(row.detail) : undefined
  }
  const ticketSnapshot = (row: Row, review?: TicketReview): Ticket => ({
    id: ticketId(idOf(row)), threadKey: threadKey(String(row.thread_key)), decisionId: row.decision_id as Ticket['decisionId'],
    mandate: row.mandate_json as Ticket['mandate'], brief: row.brief_json as TicketBrief, title: String(row.title),
    state: row.state as Ticket['state'], workdir: String(row.workdir), createdAt: Number(row.created_at), updatedAt: Number(row.updated_at),
    assignments: [], currentAssignment: typeof row.current_assignment === 'string' ? assignmentId(row.current_assignment) : undefined,
    stoppedByHuman: Boolean(row.stopped_by_human), review,
  })
  function reportRevision(assignment: Row): string {
    // Hash the persisted, redacted evidence, not a model-supplied revision or timestamp alone.
    return createHash('sha256').update(JSON.stringify([assignment.ticket_id, assignment.id, assignment.session_id, assignment.ended_at, assignment.ended_reason, assignment.report_json])).digest('hex')
  }
  const safeDetail = (value: unknown, depth = 0): unknown => {
    if (depth > 4) return '[REDACTED]'
    if (Array.isArray(value)) return value.slice(0, 50).map(item => safeDetail(item, depth + 1))
    if (value && typeof value === 'object') {
      const out: Record<string, unknown> = {}
      for (const [key, item] of Object.entries(value as Record<string, unknown>).slice(0, 50)) {
        if (/raw|secret|token|password|credential|authorization|payload|path|url/i.test(key)) continue
        out[key] = safeDetail(item, depth + 1)
      }
      return out
    }
    return typeof value === 'string' ? String(redact(value)).slice(0, 500) : value
  }
  function enqueueReport(id: string, assignmentId: string, report: FinalReport) {
    const ticket = ticketFor(id)
    const body = [String(ticket.title), `Executor report: ${report.state} — Awaiting owner review`,
      ...report.done.map((value: string) => `• ${value}`),
      ...report.todo.map((value: string) => `Remaining: ${value}`),
      ...report.acceptance.map(value => `${value.id}: ${value.result} — ${value.evidence}`),
      ...report.changedPaths.map((value: string) => `Changed: ${value}`),
      ...report.risks.map((value: string) => `Risk: ${value}`),
      ...report.needHuman.map((value: string) => `Needs your input: ${value}`)].join('\n')
    return engine.enqueue({ channel: 'session', threadKey: threadKey(`session:${mainId}`), ticketId: ticketId(id), kind: 'notice', body: String(redact(body)), idempotencyKey: `superagent-result:v1:${assignmentId}` })
  }
  async function deliverReport(id: string, assignmentId: string, report: FinalReport) {
    enqueueReport(id, assignmentId, report)
    await engine.drainOutbox()
    const row = store.db.prepare('SELECT state FROM outbound WHERE idempotency_key = ?').get(`superagent-result:v1:${assignmentId}`)
    if (row?.state === 'sent' && !store.repos.audit.all().some(row => row.action === 'report_delivery_completed' && (row.detail as any)?.assignmentId === assignmentId)) audit('report_delivery_completed', { assignmentId }, id)
  }
  function reviewedReport(id: string, review: TicketReview): FinalReport | undefined {
    const assignment = store.repos.assignment.get(review.assignmentId)
    if (assignment?.ticket_id !== id || assignment.state !== 'ended' || !isFinalReportState(assignment.ended_reason) || reportRevision(assignment) !== review.reportRevision) return undefined
    const report = assignment.report_json
    return validateReport(report, ticketFor(id).brief_json as TicketBrief) && isFinalReportState(report.state) && report.state === assignment.ended_reason ? { ...report, state: report.state } : undefined
  }
  function ticketReview(input: TicketReviewInput) {
    const { ticketId: id, action } = input
    if (typeof id !== 'string' || !id.trim() || !['status', 'accept', 'return', 'supplement'].includes(action)) throw new WorkspaceError('invalid_input', 400)
    const read = () => {
      const ticket = store.repos.ticket.get(id)
      if (!ticket || !hasSubscription(ticket)) throw new WorkspaceError('ticket_review_not_found', 404)
      const review = readReview(id)
      if (!review) return { ticket, review, report: undefined, canAccept: false }
      const report = reviewedReport(id, review)
      const canAccept = ticket.state === 'waiting_human' && !ticket.current_assignment && !ticket.stopped_by_human && review.state === 'pending'
        && !!report && isAcceptableReport(report) && approvalsReady(id)
      return { ticket, review, report, canAccept }
    }
    const view = ({ ticket, review, report, canAccept }: ReturnType<typeof read>) => ({
      ticketId: id, ticketState: ticket.state, outcome: ticket.outcome, review: review ?? null, report: report ?? null, canAccept,
    })
    if (action === 'status') return view(read())
    if (typeof input.assignmentId !== 'string' || typeof input.reportRevision !== 'string' || !/^[a-f0-9]{64}$/.test(input.reportRevision)
      || (input.reason !== undefined && (typeof input.reason !== 'string' || !input.reason.trim() || input.reason.length > 2000))) throw new WorkspaceError('invalid_input', 400)
    return store.transaction(() => {
      const { ticket, review, report, canAccept } = read()
      if (ticket.state !== 'waiting_human' || ticket.current_assignment || ticket.stopped_by_human || review?.state !== 'pending'
        || review.assignmentId !== input.assignmentId || review.reportRevision !== input.reportRevision || !report) throw new WorkspaceError('ticket_review_stale', 409)
      if (action === 'accept' && !canAccept) throw new WorkspaceError('ticket_report_not_acceptable', 409)
      const at = Date.now()
      const next = transitionTicket(ticketSnapshot(ticket, review), { type: 'report_reviewed', action, trust: 'human', assignmentId: review.assignmentId, reportRevision: review.reportRevision, at, reason: input.reason?.trim() })
      if (!store.repos.ticket.updateByState(id, 'waiting_human', next.state, { updated_at: at, attention_json: next.attention ?? null,
        ...(next.ended ? { ended_at: next.ended.at, ended_by: next.ended.by, outcome: next.ended.outcome } : {}) })) throw new WorkspaceError('ticket_review_stale', 409)
      store.repos.audit.insert({ at, actor: 'panel-owner', action: 'ticket.review_decided', ticket_id: id, thread_key: ticket.thread_key, detail: next.review })
      return view(read())
    })
  }
  async function stopTicket(id: string, reason: string, by: 'human' | 'watchdog' = 'human') {
    const ticket = ticketFor(id)
    if (ticket.state === 'ended') return false
    store.transaction(() => {
      store.repos.ticket.updateByState(id, String(ticket.state), 'ended', { stopped_by_human: by === 'human', ended_at: Date.now(), ended_by: by, outcome: 'stopped', current_assignment: null, updated_at: Date.now() })
      if (ticket.current_assignment) store.repos.assignment.updateByState(ticket.current_assignment, 'running', 'ended', { ended_at: Date.now(), ended_reason: reason })
      audit('ticket_stop', { reason, by }, id)
    })
    if (ticket.current_assignment) {
      const assignment = store.repos.assignment.get(ticket.current_assignment)
      if (assignment) await ctx.subagents.interrupt?.(String(assignment.session_id), { kind: 'user' })
      await workers.get(String(ticket.current_assignment))?.dispose()
      workers.delete(String(ticket.current_assignment))
      workerCompletions.delete(String(ticket.current_assignment))
      // Kill any confined process group the stopped Worker left running, and keep the
      // working copy (products stay inspectable; the user's source tree is untouched).
      isolated.killTicket(id)
      if (readCopyReceipt(id)) audit('worker_copy_retained', { ticketId: id, ...ticketCopyRetention() }, id)
    }
    return true
  }
  /** Await one Worker handle's structured report and settle Ticket/Assignment state. */
  async function awaitWorkerResult(id: string, assignment: { readonly id: string; readonly ticketId: string; readonly sessionId: string }, worker: WorkerHandle): Promise<void> {
    try {
      const result = await worker.result
      const ticket = ticketFor(id), claim = store.repos.assignment.get(assignment.id)
      if (disposed || ticket.current_assignment !== assignment.id || !['running', 'waiting_human'].includes(String(ticket.state))
        || claim?.state !== 'running' || claim.ticket_id !== id || claim.session_id !== assignment.sessionId || worker.sessionId !== assignment.sessionId) return
      const checked = inspectReport(result.structured, ticket.brief_json as TicketBrief)
      const submitted = result.structured as FinalReport | undefined
      if (!checked.valid || !submitted || !isFinalReportState(submitted.state)) {
        const at = Date.now()
        store.transaction(() => {
          audit('report_rejected', { assignmentId: assignment.id, errors: checked.valid ? ['a progress report is not a final result'] : checked.errors }, id)
          store.repos.assignment.updateByState(assignment.id, 'running', 'ended', { ended_at: at, ended_reason: 'invalid-report' })
          store.repos.ticket.updateByState(id, String(ticket.state), 'ended', { ended_at: at, ended_by: 'executor', outcome: 'failed', attention_json: null, current_assignment: null, updated_at: at })
        })
        return
      }
      const report = { ...generateReport(submitted, ticket.brief_json as TicketBrief), state: submitted.state } satisfies FinalReport
      const at = Date.now()
      store.transaction(() => {
        if (!store.repos.assignment.updateByState(assignment.id, 'running', 'ended', { ended_at: at, ended_reason: report.state, report_json: report })) throw new Error('assignment report conflict')
        const revision = reportRevision(store.repos.assignment.get(assignment.id)!)
        const next = transitionTicket(ticketSnapshot(ticket, readReview(id)), { type: 'report_submitted', assignmentId: assignmentId(assignment.id), reportRevision: revision, at })
        if (!store.repos.ticket.updateByState(id, String(ticket.state), next.state, { current_assignment: null, attention_json: next.attention, updated_at: at })) throw new Error('ticket report conflict')
        audit('ticket.review_requested', next.review, id)
        // Optional proof must never alter report settlement or authorize execution.
        const reservation = store.repos.kv.get(outputKey(assignment.id))?.v as { fence?: OutputFence } | undefined
        if (reservation?.fence?.assignment === assignment.id) {
          try {
            const dir = authorizedCopy(id)
            if (dir) {
              const entries = registerOutputs(dir, reservation.fence, report.changedPaths)
              store.db.prepare('UPDATE kv SET v = ? WHERE k = ?').run(encodeJson({ fence: reservation.fence, revision, entries }, false), outputKey(assignment.id))
              audit('ticket.outputs_registered', { assignmentId: assignment.id, count: entries.length }, id)
            }
          } catch { audit('ticket.outputs_unavailable', { assignmentId: assignment.id }, id) }
        }
      })
      await deliverReport(id, assignment.id, report)
    } catch {
      store.transaction(() => {
        const current = ticketFor(id)
        store.repos.assignment.updateByState(assignment.id, 'running', 'ended', { ended_at: Date.now(), ended_reason: 'result-failed' })
        if (current.current_assignment === assignment.id) store.repos.ticket.updateByState(id, String(current.state), 'ended', { ended_at: Date.now(), ended_by: 'executor', outcome: 'failed', current_assignment: null, updated_at: Date.now() })
        audit('worker_result_failed', { assignmentId: assignment.id }, id)
      })
    } finally {
      await worker.dispose()
      workers.delete(assignment.id)
      workerCompletions.delete(assignment.id)
    }
  }

  // The Router and the pump share this claim; neither prepares the same L2 copy twice.
  const assignmentStarts = new Map<string, Promise<unknown>>()
  async function startAssignment(id: string): Promise<{ ok: boolean; code: string; reason?: string; assignmentId?: string }> {
    if (disposed || config.paused || engine.paused()) return { ok: false, code: 'SA_PAUSED' }
    if (!testAdapter && !boundary.allowed) return { ok: false, code: 'SA_EXECUTION_BOUNDARY_UNVERIFIED', reason: boundary.reason }
    if (assignmentStarts.has(id)) return { ok: true, code: 'SA_QUEUED' }
    const task = Promise.resolve().then(() => startAssignmentOnce(id))
    assignmentStarts.set(id, task)
    try { return await task } finally { assignmentStarts.delete(id) }
  }
  function assignmentBlock(ticket: Row, id: string) {
    if (disposed || config.paused || engine.paused()) return { ok: false, code: 'SA_PAUSED' }
    if (ticket.state !== 'open') return { ok: false, code: 'SA_TICKET_NOT_OPEN' }
    // A claim survives an ended, failed, or orphaned Worker. An open Ticket is not permission to mint another Agent.
    if (ticket.current_assignment || store.db.prepare('SELECT 1 FROM assignment WHERE ticket_id = ? LIMIT 1').get(id)) return { ok: false, code: 'SA_EXECUTOR_ALREADY_CLAIMED' }
    if (!mandateValid(ticket) || !hasSubscription(ticket) || !approvalsReady(id)) return { ok: false, code: 'SA_TICKET_NOT_ELIGIBLE' }
    if (store.repos.assignment.all().filter(row => row.state === 'running').length >= config.maxWorkers) {
      if (!store.repos.audit.all().some(row => row.action === 'assignment_queued' && row.ticket_id === id)) audit('assignment_queued', { reason: 'capacity' }, id)
      return { ok: true, code: 'SA_QUEUED' }
    }
  }
  async function startAssignmentOnce(id: string) {
    if (disposed || config.paused || engine.paused()) return { ok: false, code: 'SA_PAUSED' }
    const production = !testAdapter
    const ticket = ticketFor(id)
    const blocked = assignmentBlock(ticket, id)
    if (blocked) return blocked
    // L2: the per-Ticket working copy exists before the Assignment is visible. Any
    // preparation failure leaves the Ticket open (nothing was started).
    let ticketDir = String(ticket.workdir)
    if (production) {
      try { ticketDir = (await ensureTicketWorkCopy(ticket)).ticketDir }
      catch (error) {
        const reason = errorCodeOf(error, 'SA_WORKDIR_PREPARE_FAILED')
        audit('worker_copy_failed', { code: reason }, id)
        return { ok: false, code: 'SA_WORKDIR_PREPARE_FAILED', reason }
      }
    }
    const claim = store.transaction(() => {
      // Copy preparation yields. Recheck the durable claim and eligibility in the same transaction as insert.
      const current = ticketFor(id), changed = assignmentBlock(current, id)
      if (changed) return { blocked: changed }
      const assignment = { id: assignmentId(randomUUID()), ticketId: ticketId(id), sessionId: randomUUID() }
      const at = Date.now(), next = transitionTicket(ticketSnapshot(current), { type: 'assignment_start', assignmentId: assignment.id, at, hasCapacity: true })
      store.repos.assignment.insert({ id: assignment.id, ticket_id: id, session_id: assignment.sessionId, state: 'running', created_at: at, started_at: at, last_progress_at: at, steps: 0, tokens: 0, retries: 0, repeated_calls: 0 })
      if (!store.repos.ticket.updateByState(id, 'open', next.state, { current_assignment: next.currentAssignment, updated_at: at })) throw new Error('ticket start conflict')
      return { assignment }
    })
    if (claim.blocked) return claim.blocked
    const { assignment } = claim
    let createdWorker: WorkerHandle | undefined
    try {
      // The reserved directory is optional and must never widen the confirmed write scope.
      if (production && id.startsWith('ticket:admission:') && outputPathAllowed(ticket.brief_json as TicketBrief)) {
        const fence = prepareOutputs(ticketDir, assignment.id)
        if (fence) store.repos.kv.insertOrIgnore({ k: outputKey(assignment.id), v: { fence } })
      }
      // A cold Router may have a pending selection but no request/header yet.
      const parent = ctx.agents.get(mainId!)
      const selection = parent?.model?.current?.()
      const workerInput = {
        ...(selection ? { agentOptions: { ...selection, reasoningEffort: selection.reasoningEffort } } : {}),
        ticket: { id: ticketId(id), title: String(ticket.title), brief: ticket.brief_json as TicketBrief, workdir: ticketDir },
        assignment, brief: ticket.brief_json as TicketBrief, workdir: ticketDir, preset: 'dsh-superagent-worker',
        ...(production ? {} : { parent }),
        signal: controller.signal,
      }
      const assertCurrent = (beforePrompt = false) => {
        const current = ticketFor(id)
        if (disposed || current.current_assignment !== assignment.id || store.repos.assignment.get(assignment.id)?.state !== 'running'
          || (beforePrompt ? current.state !== 'running' || config.paused || engine.paused() : !['running', 'waiting_human'].includes(String(current.state)))) {
          throw Object.assign(new Error('Worker start revoked'), { code: 'SA_WORKER_START_REVOKED' })
        }
      }
      const worker: WorkerHandle = production
        ? await startAgentWorker({ ...workerInput, boundaryAllowed: boundary.allowed, assertCurrent: () => assertCurrent(true) }, agentHost)
        : await startWorker(workerInput, spawner)
      createdWorker = worker
      assertCurrent()
      if (worker.sessionId !== assignment.sessionId) throw Object.assign(new Error('Worker Session does not match its claim'), { code: 'SA_WORKER_BOUNDARY_UNBOUND' })
      workers.set(assignment.id, worker)
      if (production) {
        const agentWorker = worker as AgentWorkerHandle
        workerCompletions.set(assignment.id, report => agentWorker.settle({ structured: report }))
        audit('worker_started', { assignmentId: assignment.id, mode: 'l1-agent', preset: 'dsh-superagent-worker', boundary: 'verified-dir' }, id)
      }
      await deliverPending(id)
      track(awaitWorkerResult(id, assignment, worker))
      return { ok: true, code: 'SA_STARTED', assignmentId: assignment.id }
    } catch (error) {
      workers.delete(assignment.id)
      workerCompletions.delete(assignment.id)
      // A Worker created before a later start-step failure must not stay live untracked.
      try { await createdWorker?.dispose() } catch { /* rollback failure keeps the primary reason */ }
      store.transaction(() => {
        const at = Date.now(), current = ticketFor(id)
        const ended = store.repos.assignment.updateByState(assignment.id, 'running', 'ended', { ended_at: at, ended_reason: production ? 'start-failed' : 'spawn-failed' })
        if (ended && current.current_assignment === assignment.id) store.repos.ticket.updateByState(id, String(current.state), 'ended', { ended_at: at, ended_by: 'executor', outcome: 'failed', current_assignment: null, updated_at: at })
      })
      if (production) audit('worker_start_failed', { code: errorCodeOf(error) }, id)
      throw error
    }
  }
  const deliveries = new Map<string, Promise<void>>()
  async function deliverPending(id: string): Promise<void> {
    const previous = deliveries.get(id) ?? Promise.resolve()
    const task = previous.catch(() => {}).then(() => deliverOrdered(id))
    deliveries.set(id, task)
    try { await task } finally { if (deliveries.get(id) === task) deliveries.delete(id) }
  }
  async function deliverOrdered(id: string) {
    const ticket = ticketFor(id)
    if (!ticket.current_assignment || ticket.state === 'waiting_human') return
    const assignment = store.repos.assignment.get(ticket.current_assignment)
    const agent = assignment?.state === 'running' ? ctx.agents.get(String(assignment.session_id)) : undefined
    if (!agent) return
    const pending = store.repos.thread_trigger.all().filter(row => row.thread_key === ticket.thread_key && row.state === 'pending').sort((a, b) => Number(a.seq) - Number(b.seq))
    for (const item of pending) {
      const current = ticketFor(id)
      if (current.state !== 'running' || current.current_assignment !== assignment!.id) return
      const trigger = store.repos.trigger.get(item.trigger_id)
      if (!trigger) continue
      store.db.prepare('UPDATE trigger_disposition SET ticket_id = ? WHERE trigger_id = ? AND ticket_id IS NULL').run(id, String(trigger.id))
      const disposition = store.repos.trigger_disposition.get(trigger.id)
      if (disposition?.ticket_id !== id || disposition.delivered_to) continue
      const snapshot = await ctx.sessionQuery.readSession(String(assignment!.session_id))
      const seen = snapshot.events?.some((event: any) => event.data?.id === trigger.id || event.data?.inserted?.some((entry: any) => entry.id === trigger.id))
      if (!seen) await agent.steer({ ...message(String(trigger.text)), id: String(trigger.id) })
      if (!ctx.sessions || await ctx.sessions.flush(agent.session) !== true) throw Object.assign(new Error('Worker delivery durability unavailable'), { code: 'UNKNOWN_DELIVERY' })
      engine.ackDelivery(trigger.id as any, assignment!.id as any)
    }
  }
  async function releaseApproval(id: string, approvalId: string, approved: boolean) {
    if (disposed || !approved) return
    const ticket = ticketFor(id)
    if (!mandateValid(ticket) || !hasSubscription(ticket) || !approvalsReady(id) || ticket.state === 'ended') return
    const approvals = store.repos.approval.all().filter(row => row.ticket_id === id)
    if (!approvals.some(row => row.id === approvalId && row.state === 'approved')) return
    const review = readReview(id)
    if (review) {
      // A legacy approval route may have reopened a waiting Ticket before calling this port.
      if (ticket.state === 'open' && !ticket.current_assignment && review.state !== 'accepted') {
        const question = review.state === 'pending' ? 'Awaiting owner review of the executor report.' : 'Further execution requires a new confirmation.'
        store.repos.ticket.updateByState(id, 'open', 'waiting_human', { attention_json: { id: review.reportRevision, at: review.at, question }, updated_at: Date.now() })
      }
      audit('approval_delivery_completed', { approvalId }, id)
      return
    }
    const assignment = ticket.current_assignment ? store.repos.assignment.get(ticket.current_assignment) : undefined
    const active = assignment?.state === 'running' && ctx.agents.get(String(assignment.session_id))
    if (ticket.state === 'waiting_human') store.repos.ticket.updateByState(id, 'waiting_human', active ? 'running' : 'open', { attention_json: null, current_assignment: active ? assignment!.id : null, updated_at: Date.now() })
    if (active) {
      const key = `superagent-approval:${approvalId}`
      const snapshot = await ctx.sessionQuery.readSession(String(assignment!.session_id))
      if (!snapshot.events?.some((event: any) => event.data?.id === key || event.data?.inserted?.some((item: any) => item.id === key))) await active.steer({ ...message('All linked approvals were approved by the human owner. Continue within the existing Ticket scope.'), id: key })
      await deliverPending(id)
    }
    audit('approval_delivery_completed', { approvalId }, id)
  }
  let pumping = false, pumpRequested = false
  let pumpWake: ReturnType<typeof setImmediate> | undefined
  // Called after a durable admission. Coalesce signals, but don't lose one that
  // arrives during a busy pass, and never make approval wait for Host I/O.
  function requestPump() {
    if (disposed) return
    pumpRequested = true
    if (pumping || pumpWake !== undefined) return
    pumpWake = setImmediate(() => {
      pumpWake = undefined
      if (!disposed && pumpRequested) track(pump())
    })
  }
  async function pump() {
    if (disposed || pumping) return
    pumping = true; pumpRequested = false
    try {
      await workspace?.recover()
      if (config.paused || engine.paused()) { await engine.drainOutbox(); return }
      for (const approval of store.repos.approval.all().filter(row => row.state === 'approved' && row.ticket_id && !store.repos.audit.all().some(audit => audit.action === 'approval_delivery_completed' && (audit.detail as any)?.approvalId === row.id))) await releaseApproval(String(approval.ticket_id), String(approval.id), true)
      for (const ticket of store.repos.ticket.all().filter(row => row.state === 'open').sort((a, b) => Number(a.created_at) - Number(b.created_at))) {
        if (store.repos.assignment.all().filter(row => row.state === 'running').length >= config.maxWorkers) break
        await startAssignment(String(ticket.id))
      }
      for (const ticket of store.repos.ticket.all().filter(row => row.state === 'running')) await deliverPending(String(ticket.id))
      for (const row of store.repos.assignment.all().filter(row => row.state === 'ended' && isFinalReportState(row.ended_reason) && row.report_json && !store.repos.audit.all().some(audit => audit.action === 'report_delivery_completed' && (audit.detail as any)?.assignmentId === row.id))) {
        const review = readReview(String(row.ticket_id))
        const report = review && review.assignmentId === row.id ? reviewedReport(String(row.ticket_id), review) : undefined
        if (report) await deliverReport(String(row.ticket_id), String(row.id), report)
      }
      await engine.drainOutbox()
      await watchdog.tick()
      heartbeat = Date.now()
    } finally {
      pumping = false
      if (pumpRequested) requestPump()
    }
  }
  const watchdog = createWatchdog({
    sessionQuery: ctx.sessionQuery,
    async assignments() {
      return store.repos.assignment.all().filter(row => {
        const ticket = store.repos.ticket.get(row.ticket_id)
        const latest = (store.repos.audit.all().filter(audit => audit.action === 'watchdog' && (audit.detail as any)?.assignmentId === row.id && (audit.detail as any)?.outcome === 'completed').at(-1)?.detail as any)?.state
        return row.state === 'running' || latest?.budgetStage === 2 || latest?.stallStage === 2 || ticket?.state === 'waiting_human' && store.repos.assignment.all().filter(item => item.ticket_id === row.ticket_id).at(-1)?.id === row.id
      }).map(row => {
        const ticket = store.repos.ticket.get(row.ticket_id)
        return { assignmentId: String(row.id), ticketId: String(row.ticket_id), sessionId: String(row.session_id), state: row.state, startedAt: Number(row.started_at ?? row.created_at), lastProgressAt: Number(row.last_progress_at), steps: Number(row.steps), tokens: Number(row.tokens), briefGoal: (ticket?.brief_json as any)?.goal ?? '', ...(ticket?.state === 'waiting_human' ? { waitingSince: Number((ticket.attention_json as any)?.at ?? ticket.updated_at) } : {}) } as WatchdogAssignment
      })
    },
    state(id) { return (store.repos.audit.all().filter(row => row.action === 'watchdog' && (row.detail as any)?.assignmentId === id && (row.detail as any)?.outcome === 'completed').at(-1)?.detail as any)?.state },
    async deviation(assignment, metrics) {
      if (disposed) return
      const ticket = ticketFor(assignment.ticketId)
      audit('watchdog.sample_requested', { assignmentId: assignment.assignmentId, metrics }, assignment.ticketId)
      try {
        const correction = await sampleDeviation({ goal: String(redact(assignment.briefGoal)), summary: safeDetail({ report: store.repos.assignment.get(assignment.assignmentId)?.report_json, metrics }), cwd: String(ticket.workdir), parent: ctx.agents.get(mainId!), signal: controller.signal, timeoutMs: Math.min(config.evalTimeoutMs, 60000) }, ctx.subagents)
        audit('watchdog.sample_completed', { assignmentId: assignment.assignmentId, metrics, deviated: Boolean(correction) }, assignment.ticketId)
        return correction ? String(redact(correction)) : undefined
      } catch { audit('watchdog.sample_failed', { assignmentId: assignment.assignmentId, metrics }, assignment.ticketId); return undefined }
    },
    async nudge(id, text) { const agent = ctx.agents.get(id); if (!agent) throw new Error('Worker not live'); await agent.steer(message(text)) }, async steer(id, text) { const agent = ctx.agents.get(id); if (!agent) throw new Error('Worker not live'); await agent.steer(message(text)) },
    async cancel(assignment, reason) { await stopTicket(assignment.ticketId, reason, 'watchdog') },
    async escalate(assignment, text) {
      engine.enqueue({ channel: 'session', threadKey: threadKey(`session:${mainId}`), ticketId: ticketId(assignment.ticketId), kind: 'notice', body: `${assignment.ticketId}: ${text}`, idempotencyKey: `watchdog:${assignment.assignmentId}:${text}` })
      await engine.drainOutbox()
    },
    audit(record) { audit('watchdog', record, record.ticketId); heartbeat = record.metrics.at },
  }, { stallMs: config.stallMs, repeatCallThreshold: config.repeatCallThreshold, waitingHumanMs: config.waitingHumanMs, maxSteps: config.maxStepsPerTicket, maxTokens: config.maxTokensPerTicket, maxDurationMs: config.maxDurationMsPerTicket, deviationIntervalMs: config.watchdogIntervalMs * 10 })

  /**
   * Recovery: resume a persisted Worker Session ONLY when its managed-copy
   * provenance and persisted cwd prove the L1 boundary. Any mismatch leaves the
   * Ticket stopped rather than silently continuing an unverified process tree.
   */
  async function recoverWorker(assignment: Row, ticket: Row): Promise<void> {
    const id = String(ticket.id), sessionId = String(assignment.session_id)
    if (ctx.agents.get(sessionId)) throw Object.assign(new Error('live Worker Session is not owned by this runtime'), { code: 'SA_WORKER_SESSION_LIVE_UNOWNED' })
    const receipt = readCopyReceipt(id)
    if (!receipt || receipt.schemaVersion !== COPY_RECEIPT_SCHEMA || receipt.ticketId !== id) throw Object.assign(new Error('Ticket working copy has no managed receipt'), { code: 'SA_WORKDIR_UNMANAGED' })
    if (receipt.sourceDigest !== sourceDigest((ticket.brief_json as TicketBrief).scope.repo)) throw Object.assign(new Error('Ticket working copy provenance is not the authorized source'), { code: 'SA_WORKDIR_UNMANAGED' })
    const persisted = await ctx.sessionQuery.readSession(sessionId)
    const header = persisted?.session
    if (!header || header.id !== sessionId || typeof header.cwd !== 'string') throw Object.assign(new Error('persisted Worker Session is not readable'), { code: 'SA_WORKER_SESSION_UNREADABLE' })
    if (!samePath(header.cwd, String(ticket.workdir))) throw Object.assign(new Error('persisted Worker cwd is not the Ticket copy'), { code: 'SA_WORKER_WORKDIR_UNBOUND' })
    if (header.agentPreset !== 'dsh-superagent-worker') throw Object.assign(new Error('persisted Worker preset is not the Worker preset'), { code: 'SA_WORKER_PRESET_MISMATCH' })
    const configured = String(ticket.workdir)
    if (!existsSync(configured) || !lstatSync(configured).isDirectory() || lstatSync(configured).isSymbolicLink()) throw Object.assign(new Error('Ticket working copy is missing or not a real directory'), { code: 'SA_WORKDIR_UNMANAGED' })
    const ticketDir = realpathSync(configured)
    const brief = ticket.brief_json as TicketBrief
    const worker = await resumeAgentWorker({
      ticket: { id: ticketId(id), title: String(ticket.title), brief, workdir: ticketDir },
      assignment: { id: assignmentId(String(assignment.id)), ticketId: ticketId(id), sessionId },
      brief, workdir: ticketDir, preset: 'dsh-superagent-worker', signal: controller.signal, boundaryAllowed: true,
    }, agentHost)
    workers.set(String(assignment.id), worker)
    workerCompletions.set(String(assignment.id), report => (worker as AgentWorkerHandle).settle({ structured: report }))
    await deliverPending(id)
    track(awaitWorkerResult(id, { id: String(assignment.id), ticketId: id, sessionId }, worker))
    audit('worker_recovered', { assignmentId: String(assignment.id), mode: 'resume' }, id)
  }

  const ready = Promise.resolve().then(async () => {
    mkdirSync(config.workRoot, { recursive: true })
    const saved = store.repos.kv.get('mainSessionId')?.v
    const candidate = config.mainSessionId ?? (typeof saved === 'string' ? saved : undefined)
    const existing = candidate ? ctx.agents.get(candidate) : undefined
    if (existing) {
      if (ctx.agentPresets.composedPreset(existing.ctx) !== 'dsh-superagent-router') throw new Error('Configured Router has a different preset')
      mainId = candidate
    }
    else {
      const setup = async (scope: any): Promise<void> => { await ctx.agentPresets.mount(scope, 'dsh-superagent-router') }
      let handle: any
      const defaults = ctx.get ? ctx.get('agentDefaultModel') : ctx.agentDefaultModel
      const defaultSelection = defaults?.currentSelection?.()
      const agentOptions = defaultSelection ? { agentOptions: defaultSelection } : {}
      if (candidate && ctx.agents.resume) {
        let persisted: any
        let missing = false
        try {
          persisted = await ctx.sessionQuery.readSession(candidate)
        } catch (error) {
          const code = (error as { code?: unknown })?.code
          if (config.mainSessionId || code !== 'SESSION_QUERY_SESSION_NOT_FOUND') throw error
          // A stale persisted binding is recoverable only when the query proves exact absence.
          missing = true
        }
        if (!missing) {
          if (!persisted || typeof persisted !== 'object' || !persisted.session || !Array.isArray(persisted.events)) throw new Error('Persisted Router snapshot is invalid')
          if (persisted.session?.agentPreset !== 'dsh-superagent-router') throw new Error('Persisted Router has a different preset')
          handle = await ctx.agents.resume({ resumeSessionId: candidate, setup, ...agentOptions })
        } else {
          handle = await ctx.agents.create({ sessionId: randomUUID(), meta: { cwd: config.workRoot, agentPreset: 'dsh-superagent-router' }, setup, ...agentOptions })
          audit('main_session_recreated', { previousSessionId: candidate, newSessionId: handle.agent.id })
        }
      } else handle = await ctx.agents.create({ sessionId: candidate ?? randomUUID(), meta: { cwd: config.workRoot, agentPreset: 'dsh-superagent-router' }, setup, ...agentOptions })
      ownedHandles.push(handle); mainId = handle.agent.id
    }
    store.repos.kv.insertOrIgnore({ k: 'mainSessionId', v: mainId })
    store.db.prepare('UPDATE kv SET v=? WHERE k=?').run(encodeJson(mainId, false), 'mainSessionId')
    if (disposed) return
    const source = new SessionSource(mainId!, {
      on: (name, callback) => ctx.on(name, callback),
      async reply(body, idemKey) {
        const agent = ctx.agents.get(mainId!)
        if (!agent) throw new Error('Router unavailable')
        const snapshot = await ctx.sessionQuery.readSession(mainId!)
        // The plugin-owned Chat Definition renders this durable splice immediately,
        // without waking a model. Sent means published to Chat, never human-read.
        const seen = snapshot.events.some((event: any) => event.type === 'user/message' && event.data?.id === idemKey || event.type === 'agent/inbox/spliced' && event.data?.inserted?.some((item: any) => item.id === idemKey && item.source?.kind === 'superagent-channel'))
        if (!seen) agent.inject({ ...message(String(redact(body))), id: idemKey, source: { kind: 'superagent-channel', form: 'notice', summary: 'Superagent notification' } })
        if (!ctx.sessions || await ctx.sessions.flush(agent.session) !== true) throw Object.assign(new Error('Session durability unavailable'), { code: 'UNKNOWN_DELIVERY' })
      },
      onError() { audit('source_error', { code: 'SA_SOURCE_FAILURE' }) },
    }, async trigger => {
      if (workspace && !testAdapter?.legacyInput) { await workspace.onHuman(trigger); return }
      const result = engine.ingest(trigger)
      if (result.ticketId) {
        const ticket = ticketFor(String(result.ticketId))
        // Only this verified human event may release a question, never unresolved approvals.
        if (ticket.state === 'waiting_human' && !readReview(String(ticket.id)) && approvalsReady(String(ticket.id)) && mandateValid(ticket)) {
          const assignment = ticket.current_assignment ? store.repos.assignment.get(ticket.current_assignment) : undefined
          store.repos.ticket.updateByState(ticket.id, 'waiting_human', assignment?.state === 'running' ? 'running' : 'open', { attention_json: null, updated_at: Date.now() })
          audit('human_reply_received', { triggerId: trigger.id }, String(ticket.id))
        }
        await deliverPending(String(result.ticketId))
      }
    })
    sources.register(source)
    // Configured external instances must not accidentally exclude this exact owned human channel.
    // Resolve once before admission/recovery starts; never admit arbitrary browser Session ids.
    const ownedBindings = store.repos.kv.get('workspace-bindings-v1')?.v as { current?: { sessionId?: string }; archives?: Array<{ sessionId?: string }> } | undefined
    const ownedSessions = [mainId!, ...(ownedBindings?.current?.sessionId ? [ownedBindings.current.sessionId] : []), ...(ownedBindings?.archives ?? []).flatMap(row => typeof row.sessionId === 'string' && row.sessionId ? [row.sessionId] : [])]
    if (policy.acceptedSources.length) policy = createPolicy({ ...policy, acceptedSources: [...new Set([...policy.acceptedSources, ...ownedSessions.map(id => `session:${id}` as typeof source.id)])] })
    store.repos.thread.insertOrIgnore({ key: `session:${mainId}`, source: source.id, ref_json: { source: source.id, kind: 'session', id: mainId, address: {} }, created_at: Date.now(), last_at: Date.now(), seq: 0, paused: false, evaluating: null })
    const scopePreferences = createScopePreferences(store)
    sessionWork = new SessionWorkSource({
      signal: controller.signal,
      listProjects() {
        const projects: RuntimeContext['workspaceRegistry'] = ctx.get ? ctx.get('workspaceRegistry') : ctx.workspaceRegistry
        const access = remoteAccess()
        if (typeof projects?.list !== 'function' || typeof access?.allows !== 'function') throw new Error('session_work_projects_unavailable')
        return projects.list().map(project => ({ id: String(project.id), title: project.title, sessionIds: [...project.sessionIds], accessible: access.allows({ kind: 'workspace', id: String(project.id) }) === true }))
      },
      async listSessions(signal) {
        if (typeof remoteAccess()?.allows !== 'function') throw new SessionHostError('session_host_access_unavailable')
        if (!sessionHost.canProject()) throw new SessionHostError('session_host_projection_unavailable')
        return sessionHost.list(signal)
      },
      async read(id, signal) {
        if (!canAccessSession(id)) throw new Error('session_work_access_unavailable')
        return sessionHost.project(id, ['title', 'goal', 'todos', 'agentTeam', 'userQuestions'], cut => {
          if (!canAccessSession(id)) throw new Error('session_work_access_unavailable')
          const { title, goal, todos, agentTeam, userQuestions } = cut.values
          // Historical answers never enter the work-source adapter, even transiently.
          const active = userQuestions && typeof userQuestions === 'object' ? (userQuestions as { active?: unknown }).active : undefined
          return structuredClone({ asOfSeq: cut.asOfSeq, values: { title, goal, todos, agentTeam, ...(active === undefined ? {} : { userQuestions: { active } }) } })
        }, signal)
      },
      agent: id => ctx.agents.get(id),
      canAccess: canAccessSession,
      ownedSessionIds: () => [mainId!, ...ownedSessions, ...store.repos.assignment.all().map(row => String(row.session_id))],
      ...scopePreferences,
    })
    sources.register(sessionWork)
    await sessionWork.start()
    // The facade is created before workspace binding; services are resolved lazily after ready.
    // Source kinds never share an authority merely because their opaque hashes happen to match.
    if (!testAdapter?.legacyInput) workspace = createWorkspaceRuntime(store, config, policy, { ctx, mainId: mainId!, source, engine, deliverTicket: deliverPending, approvalsReady, mandateValid: row => !readReview(idOf(row)) && mandateValid(row), workItems, executionBoundaryVerified: testAdapter ? undefined : boundary.allowed, sessionWork: () => sessionWork!.summary() })
    sessionActions = createSessionActions(store, {
      requireEpoch(epoch) {
        if (disposed || !workspace) throw Object.assign(new Error('session_action_unavailable'), { code: 'session_action_unavailable', status: 503 })
        workspace.requireEpoch(epoch)
      },
      target: input => sessionWork!.actionTarget(input),
      // No production dispatch/evidence adapter or config bypass, including the legacy Worker test seam.
      gate: async () => ({ allowed: false, code: 'SA_EXECUTION_BOUNDARY_UNVERIFIED' }),
    })
    images = createWorkspaceImages(store, config.stateDir, {
      requireEpoch(epoch) {
        if (disposed || !workspace) throw Object.assign(new Error('image_unavailable'), { code: 'image_unavailable', status: 503 })
        workspace.requireEpoch(epoch)
      },
      scope: () => sessionWork!.imageScope(), target: input => sessionWork!.actionTarget(input),
      // Original-image interpretation/delivery needs a verified Host model+permission adapter.
    })
    // Human-confirmed dispatch to a managed target. Scope/epoch/binding are re-verified by the
    // service before each fence. A live target takes one exact control call; a cold text target is
    // first woken once from its persisted Session, while a cold stop remains an explicit block.
    /** Read-only Host liveness of the exact target; never wakes or persists anything. */
    const deliveryTargetState = (sessionId: string): DeliveryTargetState => ctx.agents.get(sessionId) ? 'live' : 'cold'
    const wakeBlocked = (record: Readonly<DeliveryDispatchRecord>, wakeId: string, code: string, error?: unknown): DeliveryWakeDecision => {
      audit('delivery_wake', { sessionId: record.target.sessionId, wakeId, confirmationId: record.confirmationId, outcome: 'blocked', code,
        ...(error === undefined ? {} : { errorName: String((error as any)?.name ?? 'Error').slice(0, 80) }) })
      return { state: 'blocked', code }
    }
    /** Compare the preserved route; absent reasoning effort is its own value. */
    const sameWakeSelection = (current: any, expected: DeliveryModelSelection) => Boolean(current && typeof current === 'object'
      && current.provider === expected.provider && current.model === expected.model
      && (current.reasoningEffort ?? undefined) === (expected.reasoningEffort ?? undefined))
    /** Read the original composition; an unregistered projection is not proof of no selection. */
    async function readWakeComposition(sessionId: string): Promise<{ agentPreset: string | null; selection: DeliveryModelSelection | null }> {
      if (!canAccessSession(sessionId)) throw new SessionHostError('session_host_projection_unavailable')
      return sessionHost.project(sessionId, ['agentPreset', 'modelSelection'], ({ values }) => {
        if (!canAccessSession(sessionId)) throw new SessionHostError('session_host_projection_unavailable')
        const agentPreset = values.agentPreset, raw = values.modelSelection as { lastUsed?: any; next?: any } | undefined
        if (agentPreset !== null && (typeof agentPreset !== 'string' || !agentPreset) || !raw || typeof raw !== 'object') throw new SessionHostError('session_host_projection_inexact')
        const current = raw.next ?? raw.lastUsed
        if (current === null) return { agentPreset, selection: null }
        if (!current || typeof current.provider !== 'string' || !current.provider || typeof current.model !== 'string' || !current.model) throw new SessionHostError('session_host_projection_inexact')
        const selection = { provider: current.provider, model: current.model, ...(typeof current.reasoningEffort === 'string' && current.reasoningEffort ? { reasoningEffort: current.reasoningEffort as string } : {}) }
        return { agentPreset, selection }
      }, controller.signal)
    }
    /** Fixed failure codes for a wake attempt; no path ever falls back to a new Session. */
    function wakeErrorCode(error: unknown): string {
      const name = (error as { name?: unknown } | undefined)?.name
      const text = String((error as { message?: unknown } | undefined)?.message ?? '')
      if (name === 'SessionAlreadyOwnedError' || /already owned|is already registered|already live/i.test(text)) return 'delivery_wake_conflict'
      if (/persistence is not configured|no agent factory registered/i.test(text)) return 'delivery_wake_unavailable'
      return 'delivery_wake_failed'
    }
    /**
     * One cold wake: read the persisted header/projections, resume with the original preset mounted
     * inside `setup`, then verify the exact live identity, mounted preset and preserved model route.
     * It never passes an explicit route (only the Host-style live default getters as a fallback) and
     * never selects a model or changes permissions. A failed verification releases the handle again.
     */
    async function wakeColdTarget(record: Readonly<DeliveryDispatchRecord>, wakeId: string, requireCurrent: () => void): Promise<DeliveryWakeDecision> {
      const sessionId = record.target.sessionId
      if (disposed) return { state: 'blocked', code: 'delivery_unavailable' }
      if (ctx.agents.get(sessionId)) { audit('delivery_wake', { sessionId, wakeId, confirmationId: record.confirmationId, outcome: 'already-live' }); return { state: 'live' } }
      const agents = ctx.agents
      if (typeof agents.resume !== 'function') return wakeBlocked(record, wakeId, 'delivery_wake_unavailable')
      if (ctx.get && ctx.get('sessionPersistence') === undefined) return wakeBlocked(record, wakeId, 'delivery_wake_unavailable')
      let composition: Awaited<ReturnType<typeof readWakeComposition>>
      try { composition = await readWakeComposition(sessionId) } catch (error) { return wakeBlocked(record, wakeId, error instanceof SessionHostError ? 'delivery_wake_unavailable' : 'delivery_wake_failed', error) }
      const preset = composition.agentPreset
      const setup = preset === null ? undefined : async (agentCtx: any): Promise<void> => { await ctx.agentPresets.mount(agentCtx, preset) }
      const defaults = ctx.get ? ctx.get('agentDefaultModel') : ctx.agentDefaultModel
      const currentDefault = () => { try { return defaults?.currentSelection?.() } catch { return undefined } }
      // Dynamic getters, not a pinned snapshot: a Session that records no selection keeps following
      // the Host default, while a recorded route always wins inside the Agent model.
      const agentOptions = defaults ? {
        get provider() { return currentDefault()?.provider }, get model() { return currentDefault()?.model }, get reasoningEffort() { return currentDefault()?.reasoningEffort },
      } : undefined
      let handle: any
      // Keep the Cordis service receiver: AgentRegistry.resume reads its traced context.
      try { requireCurrent() } catch { return wakeBlocked(record, wakeId, 'delivery_target_changed') }
      try { handle = await agents.resume({ resumeSessionId: sessionId, ...(agentOptions === undefined ? {} : { agentOptions }), ...(setup === undefined ? {} : { setup }) }) }
      catch (error) { return wakeBlocked(record, wakeId, wakeErrorCode(error), error) }
      const agent = handle?.agent
      const live = ctx.agents.get(sessionId)
      const rollback = async () => { try { await handle?.dispose?.() } catch { /* Session history stays persisted; only this live handle is released */ } }
      if (!agent || agent.id !== sessionId || live !== agent || typeof handle?.dispose !== 'function') { await rollback(); return wakeBlocked(record, wakeId, 'delivery_wake_failed') }
      if (disposed) { await rollback(); return wakeBlocked(record, wakeId, 'delivery_unavailable') }
      // The mounted composition must equal the persisted preset: never a default or another preset.
      if (preset !== null) {
        let composed: string | undefined
        try { composed = ctx.agentPresets.composedPreset(agent.ctx) } catch { composed = undefined }
        if (composed !== preset) { await rollback(); return wakeBlocked(record, wakeId, 'delivery_wake_failed') }
      }
      // The live route must still be the persisted selection; nothing in this path sets a model.
      if (composition.selection) {
        let current: any
        try { current = agent.model?.current?.() } catch { current = undefined }
        if (!sameWakeSelection(current, composition.selection)) { await rollback(); return wakeBlocked(record, wakeId, 'delivery_wake_failed') }
      }
      wokeHandles.push(handle)
      audit('delivery_wake', { sessionId, wakeId, confirmationId: record.confirmationId, outcome: 'awake', agentPreset: preset,
        ...(composition.selection === null ? {} : { provider: composition.selection.provider, model: composition.selection.model,
          ...(composition.selection.reasoningEffort === undefined ? {} : { reasoningEffort: composition.selection.reasoningEffort }) }) })
      return { state: 'awake', agentPreset: preset, model: composition.selection }
    }
    /**
     * Read-only exact current model route of the target: a live Agent's own selection, otherwise the
     * persisted Session projection. It never selects, changes or falls back to another model.
     */
    async function targetModelRoute(sessionId: string): Promise<DeliveryModelSelection | undefined> {
      const agent = ctx.agents.get(sessionId)
      if (agent) {
        try {
          const selection = agent.model?.current?.()
          return selection && typeof selection === 'object' && typeof selection.provider === 'string' && selection.provider
            && typeof selection.model === 'string' && selection.model
            ? { provider: selection.provider, model: selection.model, ...(typeof selection.reasoningEffort === 'string' && selection.reasoningEffort ? { reasoningEffort: selection.reasoningEffort } : {}) }
            : undefined
        } catch { return undefined }
      }
      try { return (await readWakeComposition(sessionId)).selection ?? undefined } catch { return undefined }
    }
    /** Exact visual capability of the current route. Missing info, an exception or a non-array is unknown. */
    async function targetImageCapability(selection: DeliveryModelSelection | undefined): Promise<DeliveryImageCapability> {

      if (!selection) return 'unknown'
      const hostLlm = ctx.llm ?? (ctx.get ? ctx.get('llm') : undefined)
      if (!hostLlm || typeof hostLlm.resolveModelInfo !== 'function') return 'unknown'
      let info: any
      try { info = await hostLlm.resolveModelInfo(selection.provider, selection.model) } catch { return 'unknown' }
      const modalities = info?.inputModalities
      if (!Array.isArray(modalities)) return 'unknown'
      return modalities.includes('image') ? 'supported' : 'unsupported'
    }
    deliveryConfirmations = createDeliveries(store, {
      workItems,
      requireEpoch(epoch) { if (disposed || !workspace) throw new WorkspaceError('delivery_unavailable', 503); workspace.requireEpoch(epoch) },
      target: input => sessionWork!.actionTarget(input),
      images: input => images!.verify(input),
      imageCapability: async input => targetImageCapability(await targetModelRoute(input.target.sessionId)),
      liveness: deliveryTargetState,
      wake: wakeColdTarget,
      async dispatch(record, text, imageRefs, requireCurrent) {
        if (disposed) return { state: 'blocked', code: 'delivery_unavailable' }
        // Text targets are woken by the service before this call; a still-cold target is a lost race.
        const agent = ctx.agents.get(record.target.sessionId)
        if (!agent) {
          if (record.operation === 'stop') auditStop(record, text, { outcome: 'cold', code: 'delivery_target_cold' })
          return { state: 'blocked', code: 'delivery_target_cold' }
        }
        let verifiedImageRoute: DeliveryModelSelection | undefined
        const stillCurrent = () => {
          try {
            requireCurrent()
            return !disposed && ctx.agents.get(record.target.sessionId) === agent && agent.id === record.target.sessionId && agent.session?.id === record.target.sessionId
              && (!verifiedImageRoute || sameWakeSelection(agent.model?.current?.(), verifiedImageRoute))
          } catch { return false }
        }
        if (!stillCurrent()) return { state: 'blocked', code: 'delivery_target_changed' }
        if (record.operation === 'stop') {
          // A stop sends no message and wakes nothing. One Host cancel call, then real evidence.
          if (typeof agent.cancel !== 'function') { auditStop(record, text, { outcome: 'blocked', code: 'delivery_stop_unavailable' }); return { state: 'blocked', code: 'delivery_stop_unavailable' } }
          let before: any
          try { before = await ctx.sessionQuery.readSession(record.target.sessionId) } catch { before = undefined }
          if (!stopSnapshot(before, record.target.sessionId) || !stillCurrent()) {
            auditStop(record, text, { outcome: 'blocked', code: 'delivery_target_changed' })
            return { state: 'blocked', code: 'delivery_target_changed' }
          }
          try { await agent.cancel({ kind: 'user' }) } catch {
            auditStop(record, text, { outcome: 'unknown', code: 'delivery_dispatch_unknown' })
            return { state: 'dispatch_unknown', code: 'delivery_dispatch_unknown' }
          }
          try {
            // A stop's evidence is the Host cancellation plus the target's turn state, not a message
            // durability barrier: the delivery flush contract belongs to the three text operations.
            const after = await ctx.sessionQuery.readSession(record.target.sessionId)
            if (!stopSnapshot(after, record.target.sessionId)) {
              auditStop(record, text, { outcome: 'unknown', code: 'delivery_dispatch_unknown' })
              return { state: 'dispatch_unknown', code: 'delivery_dispatch_unknown' }
            }
            // An observed aborted turn is the strongest evidence. Otherwise a Host-confirmed cancel
            // counts only if no turn remains open; a still-running turn stays honestly unknown.
            const abort = stopAbortEvidence(after, record.at)
            if (abort) { auditStop(record, text, { outcome: 'interrupted', evidence: abort }); return { state: 'interrupted', stopEvidence: abort } }
            if (hasOpenTurn(after)) {
              auditStop(record, text, { outcome: 'unknown', code: 'delivery_stop_turn_still_open' })
              return { state: 'dispatch_unknown', code: 'delivery_stop_turn_still_open' }
            }
            auditStop(record, text, { outcome: 'interrupted', evidence: 'cancel-accepted', activeBefore: Boolean(before && (hasOpenTurn(before) || agent.status === 'running')) })
            return { state: 'interrupted', stopEvidence: 'cancel-accepted' }
          } catch {
            auditStop(record, text, { outcome: 'unknown', code: 'delivery_dispatch_unknown' })
            return { state: 'dispatch_unknown', code: 'delivery_dispatch_unknown' }
          }
        }
        // Exact DSH operation semantics: continue wakes, supplement rides the next step, steer corrects.
        // A confirmed image delivery materializes only exact digest-checked originals, then commits one
        // Host attachment per image and sends them as image content blocks. A blocked capability or an
        // uncertain upload/message outcome never degrades to a text-only resend.
        let content: any[] = [{ type: 'text', text }]
        if (imageRefs.length) {
          if (!Array.isArray(imageRefs) || !imageRefs.every((image: DeliveryImageReference) => image && typeof image.imageId === 'string' && typeof image.digest === 'string' && /^[a-f0-9]{64}$/.test(image.digest))) return { state: 'blocked', code: 'delivery_image_original_changed' }
          verifiedImageRoute = await targetModelRoute(record.target.sessionId)
          if (!verifiedImageRoute || !stillCurrent()) return { state: 'blocked', code: 'delivery_image_model_unsupported' }
          const capability = await targetImageCapability(verifiedImageRoute)
          if (capability !== 'supported') return { state: 'blocked', code: 'delivery_image_model_unsupported' }
          const attachments = ctx.get ? ctx.get('attachments') : ctx.attachments
          if (!attachments || typeof attachments.saveImage !== 'function') return { state: 'blocked', code: 'delivery_image_attachment_unavailable' }
          let material: Awaited<ReturnType<NonNullable<typeof images>['materialize']>>
          try {
            material = await images!.materialize({ epoch: record.epoch, references: imageRefs, target: { sessionId: record.target.sessionId, scopeRevision: record.target.scopeRevision, factRevision: record.target.factRevision } })
          } catch (error) {
            // A raced release/rebind is a changed binding; any other read failure is a byte-integrity block.
            return { state: 'blocked', code: error instanceof WorkspaceError && error.code === 'image_reference_changed' ? 'delivery_image_changed' : 'delivery_image_original_changed' }
          }
          try {
            for (let index = 0; index < imageRefs.length; index++) {
              const reference = imageRefs[index]!, original = material.originals[index]
              if (!original || original.imageId !== reference.imageId || original.digest !== reference.digest || original.seq !== reference.seq
                || original.mediaType !== 'image/png' || !(original.bytes instanceof Uint8Array) || createHash('sha256').update(original.bytes).digest('hex') !== reference.digest) return { state: 'blocked', code: 'delivery_image_original_changed' }
            }
            // Durable Host attachment creation happens only after the dispatch fence exists; the
            // service calls this adapter exactly once per confirmed dispatch.
            const created: any[] = []
            for (const original of material.originals) {
              if (!stillCurrent()) return { state: 'blocked', code: 'delivery_target_changed' }
              created.push(await attachments.saveImage({ data: original.bytes, mediaType: 'image/png', name: `${original.digest}.png` }))
            }
            const blocks = created.map(ref => ({ type: 'image' as const, attachment: ref }))
            // The Host owns the stored encoding (normalization may re-encode); the submitted bytes were
            // already digest-checked above. Only the durable reference shape is required here.
            if (blocks.some(block => !block.attachment || typeof block.attachment !== 'object' || typeof block.attachment.attachmentId !== 'string'
              || !block.attachment.attachmentId || typeof block.attachment.mediaType !== 'string' || !/^image\//.test(block.attachment.mediaType)
              || !Number.isSafeInteger(block.attachment.bytes) || !Number.isSafeInteger(block.attachment.width) || !Number.isSafeInteger(block.attachment.height))) {
              return { state: 'dispatch_unknown', code: 'delivery_image_upload_unknown' }
            }
            content = [{ type: 'text', text }, ...blocks]
          } catch { return { state: 'dispatch_unknown', code: 'delivery_image_upload_unknown' } }
        }
        if (!stillCurrent()) return { state: 'blocked', code: 'delivery_target_changed' }
        const value = { ...message(text), content, id: record.messageId, source: { kind: 'superagent', form: 'notice', summary: 'Superagent delivery' } }
        try {
          if (record.operation === 'continue') await agent.followup(value)
          else if (record.operation === 'supplement') await agent.inject(value)
          else await agent.steer(value)
        } catch { return { state: 'dispatch_unknown', code: 'delivery_dispatch_unknown' } }
        // The Host call returning is not acceptance: require target-committed evidence.
        try {
          if (!ctx.sessions || await ctx.sessions.flush(agent.session) !== true) return { state: 'dispatch_unknown', code: 'delivery_dispatch_unknown' }
          const snapshot = await ctx.sessionQuery.readSession(record.target.sessionId)
          if (!deliverySeen(snapshot, record.target.sessionId, record.messageId!)) return { state: 'dispatch_unknown', code: 'delivery_dispatch_unknown' }
          return { state: 'accepted' }
        } catch { return { state: 'dispatch_unknown', code: 'delivery_dispatch_unknown' } }
      },
      async evidence(record) {
        try {
          const snapshot = await ctx.sessionQuery.readSession(record.target.sessionId)
          if (record.operation === 'stop') {
            if (!stopSnapshot(snapshot, record.target.sessionId)) return undefined
            const abort = stopAbortEvidence(snapshot, record.at)
            if (!abort) {
              // Without an abort event a crash-left stop stays unknown: a call that may never have
              // reached the Host is never promoted to "interrupted" from local metadata alone.
              return undefined
            }
            return { dispatchId: record.dispatchId, confirmationId: record.confirmationId, sessionId: record.target.sessionId,
              digest: record.digest, durable: true, interrupted: true, stopEvidence: abort }
          }
          if (!deliverySeen(snapshot, record.target.sessionId, record.messageId!)) return undefined
          return { dispatchId: record.dispatchId, confirmationId: record.confirmationId, sessionId: record.target.sessionId,
            digest: record.digest, messageId: record.messageId!, durable: true, accepted: true }
        } catch { return undefined }
      },
    })
    // Exact business answers to the installed rc.5 continued-question surface: one fenced Host
    // `userQuestions.answer` call for an exact live ordinary root, reconciled only against the exact
    // settled projection. Cold targets are never woken, open calls stay in the original waterfall, and
    // the Host boolean means admission of the reply — never completion, approval or durable settlement.
    /** Installed Host answer service, read lazily so an older installation degrades to explicit block. */
    const hostUserQuestions = (): RuntimeContext['userQuestions'] => ctx.get ? ctx.get('userQuestions') : ctx.userQuestions
    /** Read the bounded timed-question projection; only `active` leaves this callback. */
    const questionKeys = ['userQuestions'] as const
    const questionSnapshot = async (sessionId: string, binding: Readonly<SessionTargetBinding>) => {
      if (!canAccessSession(sessionId)) throw new WorkspaceError('session_decision_projection_unavailable', 503)
      const agent = ctx.agents.get(sessionId)
      const project = (cut: SessionProjectionCut) => {
        const value = cut.values.userQuestions as any, active = value?.active
        // Permission and plan-review intents must remain in their original Host approval surface.
        const complete = Array.isArray(active) && active.length <= 64 && active.every((call: any) => Array.isArray(call?.questions) && call.questions.length > 0 && call.questions.every((question: any) => question && typeof question === 'object' && question.intent === undefined))
        const projection: SessionDecisionProjection = { availability: agent ? 'live' : 'cold', complete, asOfSeq: cut.asOfSeq, active: complete ? structuredClone(active) : [] }
        return { ...projection, snapshotRevision: sessionDecisionSnapshotDigest(binding as SessionTargetBinding, projection) }
      }
      try {
        const cut = await sessionHost.project(sessionId, questionKeys, project, controller.signal)
        return { ...cut, fence() {
          const changed = () => new WorkspaceError('session_decision_question_changed', 409)
          if (disposed || controller.signal.aborted || !canAccessSession(sessionId) || ctx.agents.get(sessionId) !== agent) throw changed()
          if (agent) {
            let current: SessionProjectionCut
            try { current = sessionHost.liveProjection(agent.session, questionKeys) } catch { throw changed() }
            if (project(current).snapshotRevision !== cut.snapshotRevision) throw changed()
          }
        } }
      } catch (error) {
        if (error instanceof SessionHostError) throw new WorkspaceError('session_decision_projection_unavailable', 503)
        throw error
      }
    }
    /** Fixed, non-echoing reason for one Host answer-contract refusal. */
    const answerRefusal = (error: unknown): SessionDecisionDispatchDecision => {
      const code = String((error as { code?: unknown } | undefined)?.code ?? '')
      if (code === 'BAD_ANSWER') return { state: 'blocked', code: 'session_decision_answer_mismatch' }
      if (code === 'REPLY_QUEUED') return { state: 'blocked', code: 'session_decision_answer_already_queued' }
      if (code === 'CALLER_NOT_LIVE') return { state: 'blocked', code: 'session_decision_target_not_live' }
      if (code === 'DELEGATED_CALLER') return { state: 'blocked', code: 'session_decision_delegated_caller' }
      if (code === 'ASK_ABORTED' || code === 'ASK_TIMED_OUT') return { state: 'blocked', code: 'session_decision_not_continued' }
      return { state: 'dispatch_unknown', code: 'session_decision_answer_unknown' }
    }
    sessionDecisions = createSessionDecisions(store, {
      requireEpoch(epoch) { if (disposed || !workspace) throw new WorkspaceError('session_decision_unavailable', 503); workspace.requireEpoch(epoch) },
      target: input => sessionWork!.actionTarget(input).catch(sessionHostFailure),
      questions: binding => questionSnapshot(binding.sessionId, binding),
      /**
       * Answer authority: exact live ordinary root, exact current bounded projection equal to the
       * requested snapshot, continued call, and the exact original question set. The two revisions are
       * derived control/answer binding digests, not Host-issued permission revisions.
       */
      async gate(input, binding) {
        if (disposed || controller.signal.aborted) return { allowed: false, code: 'session_decision_unavailable' }
        const userQuestions = hostUserQuestions()
        if (!userQuestions || typeof userQuestions.answer !== 'function') return { allowed: false, code: 'session_decision_adapter_unavailable' }
        const agent = ctx.agents.get(binding.sessionId)
        if (!agent || agent.id !== binding.sessionId) return { allowed: false, code: 'session_decision_target_not_live' }
        if (agent.session?.header?.origin === 'subagent') return { allowed: false, code: 'session_decision_delegated_caller' }
        const cut = await questionSnapshot(binding.sessionId, binding)
        cut.fence()
        if (cut.snapshotRevision !== input.snapshot.revision || cut.asOfSeq !== input.snapshot.asOfSeq) return { allowed: false, code: 'session_decision_question_changed' }
        if (!cut.complete) return { allowed: false, code: 'session_decision_projection_incomplete' }
        if (cut.availability !== 'live') return { allowed: false, code: 'session_decision_target_not_live' }
        const call = cut.active.find(item => item.callId === input.callId)
        if (!call || call.state !== 'continued') return { allowed: false, code: 'session_decision_not_continued' }
        if (call.questions.length !== input.answers.length || !call.questions.every(question => input.answers.some(answer => answer.id === question.id))) return { allowed: false, code: 'session_decision_answer_mismatch' }
        for (const question of call.questions) {
          const answer = input.answers.find(item => item.id === question.id)!
          if (question.multiSelect !== true && answer.selected.length > 1 || !answer.selected.every(label => question.options?.some(option => option.label === label))) return { allowed: false, code: 'session_decision_answer_mismatch' }
        }
        // The exact answer batch and the exact verified control facts, not a Host approval.
        const grantRevision = sessionDecisionDigest(input)
        const controlRevision = createHash('sha256').update(JSON.stringify(['session-decision-control-v1', binding.sessionId, binding.project.kind, binding.project.key,
          binding.scopeRevision, binding.factRevision, input.callId, input.snapshot.revision])).digest('hex')
        const exactAgent = agent
        return { allowed: true, controlRevision, grantRevision, fence() {
          if (disposed || controller.signal.aborted || ctx.agents.get(binding.sessionId) !== exactAgent) throw new WorkspaceError('session_decision_target_changed', 409)
          if (!workspace) throw new WorkspaceError('session_decision_unavailable', 503)
          workspace.requireEpoch(input.epoch)
        } }
      },
      async authorized(record) {
        if (disposed || controller.signal.aborted || !workspace || !sessionWork) return false
        workspace.requireEpoch(record.epoch)
        if (!canAccessSession(record.target.sessionId)) return false
        return (await sessionWork.authorize(record.target.sessionId)) === true
      },
      /** Exactly one Host answer call for a fenced action; no retry, wake or alternate identity. */
      ...(hostUserQuestions()?.answer ? { async dispatch(record: Readonly<SessionDecisionRecord>, answer: Readonly<{ answers: readonly { id: string; selected: readonly string[]; custom?: string }[] }>): Promise<SessionDecisionDispatchDecision> {
        if (disposed || controller.signal.aborted) return { state: 'blocked', code: 'session_decision_unavailable' }
        const userQuestions = hostUserQuestions()
        if (!userQuestions || typeof userQuestions.answer !== 'function') return { state: 'blocked', code: 'session_decision_adapter_unavailable' }
        const agent = ctx.agents.get(record.target.sessionId)
        if (!agent || agent.id !== record.target.sessionId) return { state: 'blocked', code: 'session_decision_target_not_live' }
        // Only the protocol batch reaches the Host: `skip` was already stripped by the service.
        const batch = { answers: answer.answers.map(item => ({ id: item.id, selected: [...item.selected], ...(item.custom === undefined ? {} : { custom: item.custom }) })) }
        let accepted: unknown
        try { accepted = userQuestions.answer(agent, record.callId, batch) } catch (error) { return answerRefusal(error) }
        return accepted === true ? { state: 'accepted' } : { state: 'blocked', code: 'session_decision_not_continued' }
      } } : {}),
      /**
       * Durable settlement evidence only: the exact call left `active` and entered `settled` for this
       * Session. The settled answer body never leaves the projection callback and is never persisted.
       * It cannot distinguish another authorized answer for the same call; the Host allows one reply.
       */
      async evidence(record: SessionDecisionRecord) {
        const sessionId = record.target.sessionId
        if (!canAccessSession(sessionId)) return undefined
        try {
          const seen = await sessionHost.project(sessionId, questionKeys, ({ values }) => {
            const value = values.userQuestions as { active?: unknown; settled?: unknown } | undefined
            return Array.isArray(value?.active) && Array.isArray(value?.settled)
              && !value.active.some((call: any) => call?.callId === record.callId) && value.settled.some((call: any) => call?.callId === record.callId)
          }, controller.signal)
          if (!seen || !canAccessSession(sessionId)) return undefined
          return { actionId: record.actionId, sessionId: record.target.sessionId, callId: record.callId, snapshotRevision: record.snapshot.revision, digest: record.digest, durable: true as const, accepted: true as const }
        } catch { return undefined }
      },
    })
    const requireGoEpoch = (epoch: string) => {
      if (disposed || !workspace) throw new WorkspaceError('workspace_unavailable', 503)
      workspace.requireEpoch(epoch)
    }
    configMutations = createConfigMutations(store, { requireEpoch: requireGoEpoch })
    // OAuth credentials and remote image/version authority are not configured by this slice.
    const llm = ctx.llm ?? (ctx.get ? ctx.get('llm') : undefined)
    if (llm?.listProviders && llm?.listModels && llm?.resolveModelInfo) stageCatalog = {
      listProviders: () => llm.listProviders(), listModels: provider => llm.listModels(provider), resolveModelInfo: (provider, model, signal) => llm.resolveModelInfo(provider, model, signal),
    }
    // Stage calls require the exact installed surface (resolveModelInfo/prepareCall/stream).
    // A partial Host surface keeps the service configuration-only and visibly blocked.
    const stageLlm = llm && typeof llm.prepareCall === 'function' && typeof llm.stream === 'function' && stageCatalog ? llm as StageLlmHost : undefined
    if (stageLlm && stageCatalog && workspace) {
      stageCallHost = createStageCallHost({
        store, llm: stageLlm, catalog: stageCatalog,
        requireEpoch: epoch => workspace!.requireEpoch(epoch),
        signal: controller.signal,
        paused: () => disposed || config.paused || engine.paused(),
      })
    }
    stageModels = createStageModels(store, { ...(stageCatalog ? { catalog: stageCatalog } : {}), ...(stageCallHost?.ports ?? {}) })
    if (stageCallHost) stageLocate = createStageLocateService({
      host: stageCallHost, stageModels,
      locate: input => sessionWork!.locate(input),
      signal: controller.signal,
      paused: () => disposed || config.paused || engine.paused(),
      projects: async () => {
        const projects: { key: string; name: string }[] = []
        let cursor: string | undefined
        for (let page = 0; page < 5; page++) {
          const listing = await sessionWork!.listScopeProjects({ limit: 20, ...(cursor === undefined ? {} : { cursor }) })
          for (const item of listing.items) if (item.kind === 'project' && typeof item.name === 'string' && item.name) projects.push({ key: item.key, name: item.name })
          if (!listing.hasMore || listing.next === undefined) break
          cursor = listing.next
        }
        return projects
      },
    })
    if (!testAdapter) {
      // Recovery consults the same one boundary decision as start and the guard.
      for (const assignment of store.repos.assignment.all().filter(row => row.state === 'running')) {
        const ticket = store.repos.ticket.get(String(assignment.ticket_id))
        const sessionId = String(assignment.session_id)
        if (!boundary.allowed) {
          // Upgrades/reloads cannot keep an old, unverified Worker executable.
          await stopTicket(String(assignment.ticket_id), 'execution-boundary-unverified', 'watchdog')
          store.repos.assignment.updateByState(String(assignment.id), 'running', 'ended', { ended_at: Date.now(), ended_reason: 'execution-boundary-unverified' })
          await ctx.subagents.interrupt?.(sessionId, { kind: 'user' })
          ctx.agents.get(sessionId)?.cancel?.({ kind: 'user' })
          continue
        }
        try {
          if (!ticket) throw Object.assign(new Error('Assignment Ticket is missing'), { code: 'SA_WORKER_TICKET_MISSING' })
          await recoverWorker(assignment, ticket)
        } catch (error) {
          // Never resume around the boundary: mismatch/live-unowned/unreadable stops the Ticket.
          audit('worker_recovery_failed', { assignmentId: String(assignment.id), code: errorCodeOf(error) }, String(assignment.ticket_id))
          await stopTicket(String(assignment.ticket_id), 'execution-recovery-failed', 'watchdog')
          store.repos.assignment.updateByState(String(assignment.id), 'running', 'ended', { ended_at: Date.now(), ended_reason: 'execution-recovery-failed' })
          await ctx.subagents.interrupt?.(sessionId, { kind: 'user' })
          ctx.agents.get(sessionId)?.cancel?.({ kind: 'user' })
        }
      }
    }
    await source.start()
    await engine.recover()
    await workspace?.recover()
    // Reconcile uncertain dispatches against target evidence only. Never resend, never wake cold targets.
    await deliveryConfirmations?.reconcile().catch(() => {})
    if (!disposed) await pump()
    if (disposed) return
    timer = setInterval(() => {
      if (disposed) return
      track(pump())
    }, config.watchdogIntervalMs)
    timer.unref?.()
    // Runtime owns the timer; Host disposal awaits this runtime before closing SQLite.
    initialization = 'ready'
  }).catch(error => { initialization = 'failed'; throw error })

  return {
    ready, engine, sources, startAssignment, stopTicket,
    /** Same maintenance path as the timer, with no model wake or synthetic metrics. */
    async tick() { await ready; await pump() },
    diagnostics() {
      return {
        mainSessionId: mainId,
        triggers: store.repos.trigger.all().map(row => ({ id: String(row.id), externalId: String(row.external_id), threadKey: String(row.thread_key) })),
        tickets: store.repos.ticket.all().map(row => ({ id: String(row.id), state: String(row.state), outcome: row.outcome })),
        assignments: store.repos.assignment.all().map(row => ({ id: String(row.id), ticketId: String(row.ticket_id), sessionId: String(row.session_id), state: String(row.state), report: safeDetail(row.report_json) })),
        audit: store.repos.audit.all().map(row => ({ at: row.at, action: row.action, detail: safeDetail(row.detail) })),
        liveAgents: [mainId, ...store.repos.assignment.all().map(row => String(row.session_id))].filter(id => id && ctx.agents.get(id)).length,
      }
    },
    async invoke(name: string, args: any, exec: any) {
      await ready
      if (disposed) return { ok: false, code: 'SA_RUNTIME_STOPPED' }
      const sessionId = exec?.agent?.id
      const worker = sessionId ? assignmentFor(sessionId) : undefined
      if (name === 'ticket_review') return { ok: false, code: 'SA_REVIEW_REQUIRES_OWNER' }
      const routerCommands = ['ticket_list', 'ticket_status', 'ticket_cancel', 'assignment_start', 'assignment_stop', 'ticket_resume', 'ticket_create', 'channel_reply', 'human_ask', 'session_work', 'session_read']
      if (routerCommands.includes(name) && (sessionId !== mainId || ctx.agents.get(mainId!) !== exec.agent)) return { ok: false, code: 'SA_ROUTER_IDENTITY_REQUIRED' }
      if (name === 'session_work') {
        if (!sessionWork) return { ok: false, code: 'SA_SESSION_WORK_UNAVAILABLE' }
        const query = typeof args?.query === 'string' ? args.query.trim() : ''
        const projectKey = typeof args?.projectKey === 'string' ? args.projectKey : undefined
        const targetId = typeof args?.sessionId === 'string' ? args.sessionId : undefined
        const limit = args?.limit === undefined ? 20 : args.limit
        if (args?.query !== undefined && (!query || query.length > 200) || projectKey !== undefined && !validProjectKeyForTool(projectKey) || targetId !== undefined && !validSessionIdForTool(targetId) || !Number.isSafeInteger(limit) || limit < 1 || limit > 20) return { ok: false, code: 'SA_SESSION_WORK_INVALID_INPUT' }
        try {
          if (!query && !targetId) {
            const page = await sessionWork.list({ view: 'included', ...(projectKey ? { projectKey } : {}), limit })
            const items = Array.isArray(page.items) ? page.items.map(safeSessionWorkItem) : []
            return { ok: true, code: 'SA_OK', status: page.state === 'partial' ? 'blocked' : page.state === 'unavailable' ? 'blocked' : items.length ? 'located' : 'no_match', ...(!['ready'].includes(page.state) ? { error: page.error ?? 'session_work_unavailable' } : {}), items, total: page.total, hasMore: page.hasMore, ...(page.next ? { next: page.next } : {}) }
          }
          const locate = await sessionWork.locate({ text: query, ...(targetId ? { sessionId: targetId } : {}), ...(projectKey ? { projectKey } : {}) })
          if (query || targetId) {
            const candidates = Array.isArray(locate.candidates) ? locate.candidates.map(safeSessionCandidate) : []
            const locateCode = 'code' in locate ? locate.code : undefined
            if (locate.status === 'no_match' && query && !targetId && !projectKey) {
              const directory = await sessionWork.search({ query, limit })
              if (directory.state === 'partial') return { ok: true, code: 'SA_OK', status: 'blocked', error: 'locate_coverage_partial', candidates: [] }
              const projectRefs: Array<{ key: string }> = (Array.isArray(directory.items) ? directory.items : []).filter((item: any) => item?.kind === 'project' && typeof item.key === 'string').map((item: any) => ({ key: item.key }))
              const projectItems: any[] = []
              for (const project of projectRefs.slice(0, limit)) {
                const page = await sessionWork.list({ view: 'included', projectKey: `project:${String(project.key)}`, limit })
                if (page.state === 'partial') return { ok: true, code: 'SA_OK', status: 'blocked', error: 'locate_coverage_partial', candidates: [] }
                projectItems.push(...(Array.isArray(page.items) ? page.items : []))
              }
              const projectCandidates = [...new Map(projectItems.map(item => [item.sessionId, item])).values()].slice(0, limit).map(safeSessionCandidate)
              if (!projectCandidates.length) return { ok: true, code: 'SA_OK', status: 'no_match', candidates }
              return { ok: true, code: 'SA_OK', status: 'clarify', error: projectCandidates.length > 1 ? 'target_ambiguous' : 'title_only_match', candidates: projectCandidates }
            }
            if (locate.status !== 'located' || !locate.target) return { ok: true, code: 'SA_OK', status: locate.status, ...(locateCode ? { error: locateCode } : {}), candidates }
            const key = projectKey ?? sessionProjectKeyForTool(locate.target.project)
            if (!key) return { ok: true, code: 'SA_OK', status: 'blocked', error: 'membership_unknown', candidates }
            const page = await sessionWork.list({ view: 'included', projectKey: key, focusSession: locate.target.sessionId, limit: 1 })
            const items = Array.isArray(page.items) ? page.items.map(safeSessionWorkItem) : []
            return { ok: true, code: 'SA_OK', status: 'located', target: items[0] ?? safeSessionCandidate(locate.target), candidates, items }
          }
          const page = await sessionWork.list({ view: 'included', ...(projectKey ? { projectKey } : {}), limit })
          const items = Array.isArray(page.items) ? page.items.map(safeSessionWorkItem) : []
          return { ok: true, code: 'SA_OK', status: page.state === 'partial' ? 'blocked' : page.state === 'unavailable' ? 'blocked' : items.length ? 'located' : 'no_match', ...(!['ready'].includes(page.state) ? { error: page.error ?? 'session_work_unavailable' } : {}), items, total: page.total, hasMore: page.hasMore, ...(page.next ? { next: page.next } : {}) }
        } catch (error) {
          return { ok: false, code: error instanceof WorkspaceError ? `SA_${String(error.code).toUpperCase()}` : 'SA_SESSION_WORK_FAILED' }
        }
      }
      if (name === 'session_read') {
        if (!sessionWork) return { ok: false, code: 'SA_SESSION_WORK_UNAVAILABLE' }
        const targetId = typeof args?.sessionId === 'string' ? args.sessionId : ''
        const limit = args?.limit === undefined ? SESSION_READ_DEFAULT_MESSAGES : args.limit
        if (!validSessionIdForTool(targetId) || !Number.isSafeInteger(limit) || limit < 1 || limit > SESSION_READ_MAX_MESSAGES) return { ok: false, code: 'SA_SESSION_READ_INVALID_INPUT' }
        try {
          if (!await sessionWork.authorize(targetId)) {
            audit('session_read', { sessionId: targetId, limit, outcome: 'denied' })
            return { ok: false, code: 'SA_SESSION_SCOPE_DENIED' }
          }
          const snapshot = await ctx.sessionQuery.readSession(targetId)
          if (snapshot?.session?.id !== targetId || !Array.isArray(snapshot.events)) return { ok: false, code: 'SA_SESSION_READ_FAILED' }
          // The Host read can take a while: an exclusion, access loss or roster change in that
          // window must not leak text after the scope check passed. Recheck before folding.
          if (!await sessionWork.authorize(targetId)) {
            audit('session_read', { sessionId: targetId, limit, outcome: 'denied' })
            return { ok: false, code: 'SA_SESSION_SCOPE_DENIED' }
          }
          const visible = foldConversation(snapshot.events).filter(item => item.kind === 'user' || item.kind === 'assistant')
          const messages = visible.slice(-limit).map(item => ({ id: item.id, seq: item.seq, at: item.at, kind: item.kind, text: item.text.slice(0, SESSION_READ_MAX_CHARS), ...(item.text.length > SESSION_READ_MAX_CHARS ? { truncated: true } : {}) }))
          const hasMore = visible.length > limit
          // Audit metadata only: bounded counts and the target id, never message text or a digest.
          audit('session_read', { sessionId: targetId, limit, outcome: 'ok', returned: messages.length, truncated: messages.filter(message => 'truncated' in message).length, hasMore })
          return { ok: true, code: 'SA_OK', sessionId: targetId, limit, maxMessages: SESSION_READ_MAX_MESSAGES, maxChars: SESSION_READ_MAX_CHARS, hasMore, messages }
        } catch { return { ok: false, code: 'SA_SESSION_READ_FAILED' } }
      }
      if (name === 'ticket_list') return { ok: true, code: 'SA_OK', items: store.repos.ticket.all().map(row => ({ id: row.id, state: row.state, title: row.title })) }
      if (name === 'ticket_status') { const row = ticketFor(args.ticketId); return { ok: true, code: 'SA_OK', ticket: { id: row.id, title: row.title, state: row.state } } }
      if (name === 'ticket_cancel') return { ok: await stopTicket(args.ticketId, args.reason), code: 'SA_STOPPED' }
      if (name === 'assignment_start') return startAssignment(args.ticketId)
      if (name === 'assignment_stop') { const row = store.repos.assignment.get(args.assignmentId); if (!row) return { ok: false, code: 'SA_NOT_FOUND' }; return { ok: await stopTicket(String(row.ticket_id), args.reason), code: 'SA_STOPPED' } }
      if (name === 'ticket_resume') return { ok: false, code: 'SA_RESUME_REQUIRES_HUMAN_INPUT' }
      if (name === 'ticket_create') {
        if (workspace) {
          try { const plan = await workspace.propose(args.brief); return { ok: true, code: 'SA_CONFIRMATION_REQUIRED', plan } }
          catch (error) { return { ok: false, code: typeof (error as any)?.code === 'string' ? (error as any).code : 'SA_ADMISSION_FAILED' } }
        }
        if (config.acceptMode !== 'auto' || config.confirm === 'always') return { ok: false, code: 'SA_CONFIRMATION_REQUIRED' }
        if (!validateTicketBrief(args.brief)) return { ok: false, code: 'SA_BRIEF_INVALID' }
        const evaluation = startEval(store, threadKey(`session:${sessionId}`), policy)
        if (!evaluation) return { ok: false, code: 'SA_NO_PENDING_INPUT' }
        const id = ticketId(randomUUID())
        const mandate = grantMandate({ decision: { kind: 'accept', strength: 'explicit', policyVersion: policy.version }, grantedBy: { id: 'human', source: `session:${sessionId}` as any, bot: false }, at: Date.now(), scope: args.brief.scope.repo, via: 'addressed', rules: [] }, policy)
        settleEval(store, evaluation.id, { kind: 'accept', reason: 'Router ticket_create', strength: 'explicit', ticket: { id, title: args.brief.goal, brief: args.brief, mandate, workdir: join(config.workRoot, id) } }, policy)
        return { ok: true, code: 'SA_CREATED', ticketId: id }
      }
      if (name === 'channel_reply') {
        if (args.threadKey !== `session:${mainId}` || !store.repos.thread.get(args.threadKey)) return { ok: false, code: 'SA_CHANNEL_SCOPE_DENIED' }
        engine.enqueue({ channel: 'session', threadKey: args.threadKey, body: args.body, kind: 'reply', idempotencyKey: exec.callId ?? randomUUID() })
        await engine.drainOutbox()
        return { ok: true, code: 'SA_ENQUEUED' }
      }
      if (name === 'human_ask') {
        if (!store.repos.thread.get(`session:${mainId}`)) return { ok: false, code: 'SA_NO_HUMAN_THREAD' }
        engine.enqueue({ channel: 'session', threadKey: threadKey(`session:${mainId}`), body: args.question, kind: 'reply', idempotencyKey: exec.callId ?? randomUUID() })
        await engine.drainOutbox()
        return { ok: true, code: 'SA_QUESTION_ENQUEUED' }
      }
      if (!worker) return { ok: false, code: 'SA_ASSIGNMENT_UNBOUND' }
      const ticket = ticketFor(String(worker.ticket_id))
      if (ticket.state === 'ended' || worker.state === 'ended') return { ok: false, code: 'SA_ASSIGNMENT_ENDED' }
      if (ticket.current_assignment !== worker.id || worker.state !== 'running') return { ok: false, code: 'SA_ASSIGNMENT_STALE' }
      if (ticket.state === 'waiting_human' && !['report_progress', 'report_result', 'ask_router'].includes(name)) return { ok: false, code: 'SA_ASSIGNMENT_WAITING' }
      if (name === 'go_bash') {
        // Same boundary decision as start/recovery; a recovered pre-boundary Session
        // fails the cwd binding here even if its tools stayed visible.
        if (!boundary.allowed) return { ok: false, code: 'SA_EXECUTION_BOUNDARY_UNVERIFIED' }
        const validated = validateGoBashParams(args)
        if (!validated.ok) return { ok: false, code: 'SA_GO_BASH_INVALID', issues: validated.issues }
        const liveCwd = exec?.agent?.session?.header?.cwd
        if (typeof liveCwd !== 'string' || !samePath(liveCwd, String(ticket.workdir))) return { ok: false, code: 'SA_WORKER_WORKDIR_UNBOUND' }
        if (!readCopyReceipt(String(ticket.id))) return { ok: false, code: 'SA_WORKDIR_UNMANAGED' }
        const result = await executeGoBash({ command: validated.value.command, ticketDir: String(ticket.workdir), ticketKey: String(worker.ticket_id), shell: isolated, signal: controller.signal })
        audit('go_bash', { assignmentId: String(worker.id), code: result.code, exitCode: result.exitCode, denied: result.denied, durationMs: result.durationMs }, String(ticket.id))
        return result
      }
      if (name === 'report_progress') {
        const previous = worker.report_json as any
        if (isFinalReportState(previous?.state)) return { ok: false, code: 'SA_REPORT_DUPLICATE' }
        const progressed = Array.isArray(args.done) && args.done.some((entry: string) => typeof entry === 'string' && entry.trim() && !(previous?.done ?? []).includes(entry))
        store.repos.assignment.updateByState(worker.id, 'running', 'running', { report_json: args, ...(progressed ? { last_progress_at: Date.now() } : {}) })
        return { ok: true, code: 'SA_PROGRESS_RECORDED' }
      }
      if (name === 'report_result') {
        if (!testAdapter && ctx.agents.get(sessionId) !== exec.agent) return { ok: false, code: 'SA_ASSIGNMENT_UNBOUND' }
        const checked = inspectReport(args, ticket.brief_json as TicketBrief)
        if (!checked.valid) return { ok: false, code: 'SA_REPORT_INVALID', errors: checked.errors }
        if (isFinalReportState((worker.report_json as any)?.state)) return { ok: false, code: 'SA_REPORT_DUPLICATE' }
        store.repos.assignment.updateByState(worker.id, 'running', 'running', { report_json: args, last_progress_at: Date.now() })
        // The L1 Agent owns no Host activation result: its final structured report is
        // the completion signal for the same Ticket/Assignment state machine.
        if (args.state !== 'progress') {
          const settle = workerCompletions.get(String(worker.id))
          if (settle) { workerCompletions.delete(String(worker.id)); settle(args) }
        }
        return { ok: true, code: 'SA_REPORT_RECORDED' }
      }
      if (name === 'request_approval') {
        if (!approvalImpact(args.kind, args.payload).reviewable) return { ok: false, code: 'SA_APPROVAL_EXACT_ACTION_REQUIRED' }
        const id = randomUUID()
        store.transaction(() => {
          store.repos.approval.insert({ id, ticket_id: worker.ticket_id, kind: args.kind, summary: args.summary, payload_json: args.payload, requested_by: `worker:${worker.id}`, created_at: Date.now(), state: 'pending' })
          store.repos.ticket.updateByState(ticket.id, 'running', 'waiting_human', { attention_json: { question: args.summary, at: Date.now() }, updated_at: Date.now() })
        })
        engine.enqueue({ channel: 'session', threadKey: threadKey(`session:${mainId}`), ticketId: ticketId(String(worker.ticket_id)), kind: 'notice', body: `Approval requested: ${args.summary}`, idempotencyKey: `approval-request:v1:${id}` })
        await engine.drainOutbox()
        return { ok: true, code: 'SA_APPROVAL_PENDING', approvalId: id }
      }
      if (name === 'ask_router') { await sendRouter(args.question, true); return { ok: true, code: 'SA_ROUTER_NOTIFIED' } }
      return { ok: false, code: 'SA_TOOL_UNWIRED' }
    },
    panelPorts: {
      async workspace(input?: any) { await ready; if (!workspace) throw Object.assign(new Error('workspace_unavailable'), { code: 'workspace_unavailable', status: 503 }); return workspace.workspace(input) },
      async outputPreview(input: { epoch: string; id: string; ref: string }) {
        input = structuredClone(input)
        await ready
        if (!workspace || disposed) throw new WorkspaceError('workspace_unavailable', 503)
        workspace.requireEpoch(input.epoch)
        const result = ownerOutput(input)
        if (!result) throw new WorkspaceError('artifact_unavailable', 409)
        audit('ticket.output_preview', { itemId: input.id, ref: input.ref, size: result.size })
        return result
      },
      async workItemViews(input: TaskQuery) {
        input = structuredClone(input)
        await ready
        if (!workspace || disposed) throw new WorkspaceError('workspace_unavailable', 503)
        workspace.requireEpoch(input.epoch)
        const result = await queryOwnerTasks(store, workItems, workItemViews, ids => sessionWork?.taskMembership(ids) ?? Promise.resolve(new Map()), input)
        if (disposed) throw new WorkspaceError('workspace_unavailable', 503)
        workspace.requireEpoch(input.epoch)
        return result
      },
      async conversation(input: any) { await ready; if (!workspace) throw Object.assign(new Error('workspace_unavailable'), { code: 'workspace_unavailable', status: 503 }); return workspace.conversation(input) },
      async command(input: any) { await ready; if (!workspace) throw Object.assign(new Error('workspace_unavailable'), { code: 'workspace_unavailable', status: 503 }); return workspace.command(input) },
      async cancelCommand(input: any) { await ready; if (!workspace) throw Object.assign(new Error('workspace_unavailable'), { code: 'workspace_unavailable', status: 503 }); return workspace.cancelCommand(input) },
      async commandStatus(input: any) { await ready; if (!workspace) throw Object.assign(new Error('workspace_unavailable'), { code: 'workspace_unavailable', status: 503 }); return workspace.commandStatus(input) },
      async reviseAdmission(input: any) { await ready; if (!workspace) throw Object.assign(new Error('workspace_unavailable'), { code: 'workspace_unavailable', status: 503 }); return workspace.reviseAdmission(input) },
      async admission(input: any) {
        await ready
        if (!workspace) throw Object.assign(new Error('workspace_unavailable'), { code: 'workspace_unavailable', status: 503 })
        const receipt = await workspace.decideAdmission(input)
        if (boundary.allowed && receipt.state === 'consumed' && receipt.ticketId) requestPump()
        return receipt
      },
      /** Trusted owner panel port only; never register this as a Router or Worker tool. */
      async ticketReview(input: TicketReviewInput) {
        input = structuredClone(input)
        await ready
        if (!workspace || disposed) throw new WorkspaceError('ticket_review_unavailable', 503)
        workspace.requireEpoch(input?.epoch)
        return ticketReview(input)
      },
      async sessionWork(input: { action: 'search' | 'list' | 'set-included' | 'projects' | 'set-project-included'; epoch: string; query?: string; focusProject?: string; focusSession?: string; view?: 'included' | 'excluded'; cursor?: string; limit?: number; projectKey?: string; projectId?: string; sessionId?: string; included?: boolean; revision?: string }) {
        await ready
        if (!workspace || !sessionWork || disposed) throw Object.assign(new Error('session_work_unavailable'), { code: 'session_work_unavailable', status: 503 })
        workspace.requireEpoch(input.epoch)
        if (input.action === 'list') return sessionWork.list({ ...(input.focusSession ? { focusSession: input.focusSession } : {}), ...(input.view === undefined ? {} : { view: input.view }), ...(input.cursor === undefined ? {} : { cursor: input.cursor }), ...(input.limit === undefined ? {} : { limit: input.limit }), ...(input.projectKey === undefined ? {} : { projectKey: input.projectKey }) } satisfies SessionWorkListInput)
        if (input.action === 'search' && typeof input.query === 'string') {
          const result = await sessionWork.search({ query: input.query, revision: input.revision, cursor: input.cursor, limit: input.limit }).catch(sessionHostFailure)
          if (disposed) throw new WorkspaceError('workspace_unavailable', 503)
          workspace.requireEpoch(input.epoch)
          return result
        }
        if (input.action === 'projects') return sessionWork.listScopeProjects({ cursor: input.cursor, limit: input.limit, focusProject: input.focusProject }).catch(sessionHostFailure)
        if (input.action === 'set-project-included' && typeof input.projectId === 'string' && typeof input.included === 'boolean' && typeof input.revision === 'string') return sessionWork.setProjectIncluded(input.projectId, input.included, { revision: input.revision }).catch(sessionHostFailure)
        if (input.action === 'set-included' && typeof input.sessionId === 'string' && typeof input.included === 'boolean' && typeof input.revision === 'string') return sessionWork.setIncluded(input.sessionId, input.included, { revision: input.revision }).catch(sessionHostFailure)
        throw Object.assign(new Error('invalid_input'), { code: 'invalid_input', status: 400 })
      },
      async sessionLocate(input: { epoch: string; text: string; sessionId?: string; revision?: string }) {
        await ready
        if (!workspace || !sessionWork || disposed) throw Object.assign(new Error('session_work_unavailable'), { code: 'session_work_unavailable', status: 503 })
        workspace.requireEpoch(input.epoch)
        const result = await sessionWork.locate(input).catch(sessionHostFailure)
        workspace.requireEpoch(input.epoch)
        return result
      },
      /** One model-backed locate stage call, then the existing bounded locate evidence chain. */
      async stageLocate(input: { epoch: string; text: string }) {
        await ready
        if (disposed || !workspace || !sessionWork) throw new WorkspaceError('stage_models_unavailable', 503)
        if (!stageLocate || !stageCallHost) throw new WorkspaceError('stage_models_call_unavailable', 503)
        workspace.requireEpoch(input.epoch)
        if (config.paused || engine.paused()) throw new WorkspaceError('stage_models_unavailable', 503)
        const result = await stageLocate.run({ epoch: input.epoch, text: input.text })
        workspace.requireEpoch(input.epoch)
        return result
      },
      async sessionAction(input: { action: 'prepare'; input: SessionActionInput } | { action: 'close'; input: SessionActionInput } | { action: 'status'; epoch: string; actionId: string }) {
        await ready
        if (disposed || !sessionActions) throw Object.assign(new Error('session_action_unavailable'), { code: 'session_action_unavailable', status: 503 })
        if (input.action === 'prepare') return sessionActions.prepare(input.input)
        if (input.action === 'close') return sessionActions.close(input.input)
        return sessionActions.status({ epoch: input.epoch, actionId: input.actionId })
      },
      async delivery(input: any) {
        input = structuredClone(input)
        await ready
        if (disposed || !deliveryConfirmations || !workspace) throw new WorkspaceError('delivery_unavailable', 503)
        workspace.requireEpoch(input?.epoch)
        const { action, ...payload } = input
        if (action === 'prepare') return deliveryConfirmations.prepare(payload)
        if (action === 'confirm') return deliveryConfirmations.confirm(payload)
        if (action === 'dispatch') return deliveryConfirmations.dispatch(payload)
        if (action === 'cancel') return deliveryConfirmations.cancel(payload)
        if (action === 'status') return deliveryConfirmations.status(payload)
        throw new WorkspaceError('invalid_input', 400)
      },
      async configMutation(input: any) {
        await ready
        if (disposed || !configMutations || !workspace) throw new WorkspaceError('config_mutation_unavailable', 503)
        workspace.requireEpoch(input?.epoch)
        const { action, ...payload } = input
        if (action === 'status') return configMutations.status(payload)
        if (action === 'close') return configMutations.close(payload)
        throw new WorkspaceError('invalid_input', 400)
      },
      async sessionDecision(input: any) {
        input = structuredClone(input)
        await ready
        if (disposed || !sessionDecisions || !workspace) throw new WorkspaceError('session_decision_unavailable', 503)
        workspace.requireEpoch(input?.epoch)
        const { action, ...payload } = input
        if (action === 'list') return sessionDecisions.list(payload)
        if (action === 'prepare') return sessionDecisions.prepare(payload)
        if (action === 'status') return sessionDecisions.status(payload)
        if (action === 'close') return sessionDecisions.close(payload)
        throw new WorkspaceError('invalid_input', 400)
      },
      async chatModels(input: import('./workspace/chat-model.js').ChatModelRequest) {
        await ready
        if (!workspace || disposed || !mainId) throw new WorkspaceError('workspace_unavailable', 503)
        const id = mainId, llm = ctx.llm ?? ctx.get?.('llm')
        if (!llm?.resolveCallConfig) throw new WorkspaceError('chat_model_unavailable', 503)
        return chatModels(input, {
          agent: () => ctx.agents.get(id), catalog: stageCatalog,
          requireEpoch(epoch) {
            if (!workspace || disposed || mainId !== id) throw new WorkspaceError('workspace_unavailable', 503)
            workspace.requireEpoch(epoch)
          },
          validate: selection => llm.resolveCallConfig(selection),

        })
      },
      async stageModels(input: any) {
        input = structuredClone(input)
        await ready
        if (disposed || !stageModels || !workspace) throw new WorkspaceError('stage_models_unavailable', 503)
        const epoch = input?.epoch
        const checkpoint = () => { if (disposed || !workspace) throw new WorkspaceError('stage_models_unavailable', 503); workspace.requireEpoch(epoch) }
        checkpoint()
        if (input.action === 'inspect') {
          if (!stageCatalog || typeof input.provider !== 'string' || typeof input.model !== 'string') throw new WorkspaceError('stage_models_catalog_unavailable', 503)
          const providers = stageCatalog.listProviders()
          if (!providers.some(provider => provider.id === input.provider)) throw new WorkspaceError('stage_models_provider_unavailable', 503)
          const models = await stageCatalog.listModels(input.provider); checkpoint()
          if (!models.some(model => model.provider === input.provider && model.id === input.model)) throw new WorkspaceError('stage_models_model_unavailable', 503)
          const info = await stageCatalog.resolveModelInfo(input.provider, input.model, controller.signal); checkpoint()
          if (info.provider !== input.provider || info.id !== input.model) throw new WorkspaceError('stage_models_model_unavailable', 503)
          return { provider: info.provider, model: info.id, reasoningEfforts: info.reasoning?.efforts.map(effort => ({ id: effort.id, name: effort.name })) ?? [], ...(info.reasoning?.defaultEffort ? { defaultEffort: info.reasoning.defaultEffort } : {}) }
        }
        if (input.action === 'save') {
          if (!configMutations) throw new WorkspaceError('config_mutation_unavailable', 503)
          return configMutations.run({ epoch, requestId: input.requestId, kind: 'stage-save', payload: { config: input.config } }, async (commit, mutationCheckpoint) => {
            try { return safeConfigJSON(await stageModels!.save(input.config, () => { checkpoint(); mutationCheckpoint() }, value => commit(safeConfigJSON(value)))) }
            catch (error) {
              const code = (error as any)?.code
              if (typeof code === 'string' && /^stage_models_[a-z_]+$/.test(code)) throw new WorkspaceError(code, code.includes('unavailable') ? 503 : 409)
              throw error
            }
          })
        }
        let settings: Awaited<ReturnType<NonNullable<typeof stageModels>['settings']>>
        try {
          if (input.action === 'settings') settings = await stageModels.settings()
          else throw new WorkspaceError('invalid_input', 400)
        } catch (error) {
          const code = (error as any)?.code
          if (typeof code === 'string' && /^stage_models_[a-z_]+$/.test(code)) throw new WorkspaceError(code, code.includes('unavailable') ? 503 : 409)
          throw error
        }
        checkpoint()
        const catalog = [] as { id: string; name: string; models: { id: string; name: string; reasoningEfforts?: readonly { id: string; name: string }[] }[] }[]
        for (const provider of stageCatalog?.listProviders().slice(0, 50) ?? []) {
          if (!provider || typeof provider.id !== 'string' || typeof provider.name !== 'string') continue
          let models = [] as { id: string; name: string; reasoningEfforts?: readonly { id: string; name: string }[] }[]
          try {
            const listed = await stageCatalog!.listModels(provider.id); checkpoint()
            for (const model of listed.slice(0, 200)) {
              if (model.provider !== provider.id || typeof model.id !== 'string' || typeof model.name !== 'string') continue
              // Catalog is metadata only. Efforts are resolved when a model is selected/saved.
              models.push({ id: model.id, name: model.name })
            }
          } catch { checkpoint(); models = [] }
          catalog.push({ id: provider.id, name: provider.name, models })
        }
        checkpoint(); return { ...settings, catalog }
      },
      async images(input: any) {
        input = structuredClone(input)
        await ready
        if (disposed || !images || !workspace) throw Object.assign(new Error('image_unavailable'), { code: 'image_unavailable', status: 503 })
        workspace.requireEpoch(input.epoch)
        const { action, ...payload } = input
        if (action === 'upload') return images.upload(payload)
        if (action === 'list') return images.list(payload)
        if (action === 'original') return images.original(payload)
        if (action === 'bind') return images.bind(payload)
        if (action === 'release') return images.release(payload)
        throw Object.assign(new Error('invalid_input'), { code: 'invalid_input', status: 400 })
      },
      async health() { return { host: healthHost(), ...ownerLedger(store), ok: initialization === 'ready' && !disposed, runtime: { state: disposed ? 'stopped' : initialization, ...(initialization === 'failed' ? { code: 'SA_RUNTIME_INITIALIZATION_FAILED' } : {}) },
        executionBoundary: { requested: boundary.requested, state: boundary.allowed ? 'verified-dir' : 'unverified', reason: boundary.reason, ...(boundary.receiptDigest === undefined ? {} : { receiptDigest: boundary.receiptDigest }) },
        isolation: { shell: 'seatbelt', platformSupported: isolated.availability().ok, activeProcessGroups: isolated.activeGroups(), networkPolicy: 'unrestricted' },
        db: { version: store.version }, watchdog: { lastAt: heartbeat }, sessionChannel: { delivery: 'durable-chat-notice', modelWakeup: false, visualVerification: 'pending-human' }, outbox: { pending: store.repos.outbound.all().filter(row => row.state === 'pending').length }, sources: await Promise.all(sources.all().map(async source => {
          const { ok, lastAt, paused } = await source.health() as any
          return { kind: source.kind, attended: source.attended === true, ok: ok === true, lastAt: Number.isSafeInteger(lastAt) ? lastAt : null, paused: paused === true }
        })) } },
      async sources() { return Promise.all(sources.all().map(async source => ({ id: source.id, kind: source.kind, attended: source.attended, paused: config.paused || engine.paused(), ...await source.health() }))) },
      ownsTicketTransitions: true,
      // Persist stop BEFORE interruption/disposal; late reports cannot win this window.
      async stopTicket(id: string, reason: string) { return stopTicket(id, reason, 'human') },
      async resumeTicket(_id: string) { return false }, // Execution safety must be verified before reopening work.
      async approvalDecided(id: string, approvalId: string, approved: boolean) { await releaseApproval(id, approvalId, approved); if (approved) await pump() },
      mandateValid(row: Row) { return revalidate(row.mandate_json as any, policy).valid },
    },
    async dispose() {
      disposed = true; clearInterval(timer); controller.abort()
      pumpRequested = false
      if (pumpWake !== undefined) clearImmediate(pumpWake)
      isolated.killAll()
      await ready.catch(() => {})
      await sources.stopAll()
      await Promise.allSettled(assignmentStarts.values())
      await Promise.allSettled([...workers.values()].map(worker => worker.dispose()))
      await Promise.allSettled([...tasks])
      // Wake handles are ours: releasing them closes the write handle and returns the Session to cold
      // without deleting its persisted history. The plugin's own context still owns any surviving agent.
      for (const handle of wokeHandles.splice(0).reverse()) await Promise.resolve(handle.dispose()).catch(() => {})
      for (const handle of ownedHandles.reverse()) await handle.dispose()
    },
  }
}
