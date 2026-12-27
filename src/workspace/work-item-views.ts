import { createHash } from 'node:crypto'
import type { OutputBundle } from './local-outputs.js'
import type { Store, Row } from '../store/index.js'
import type { Report } from '../engine/report.js'
import type { WorkExecution, WorkItem, WorkItemService } from './work-items.js'

/** Current workspace epoch is the only owner scope accepted by this read model. */
export type WorkItemViewOwner = string | { readonly epoch: string }

export interface WorkItemViewLineage {
  readonly planId: string
  readonly requestId: string
  readonly epoch: string
  readonly fingerprint: string
  readonly ticketId?: string
  readonly decisionId: string
  readonly threadKey: string
}
export interface WorkItemViewTarget { readonly kind: WorkItem['target']; readonly ref?: string }
export interface WorkItemViewSource {
  readonly kind: 'admission'
  readonly planId: string
  readonly requestId: string
  readonly epoch: string
  readonly ticketId?: string
}
export interface WorkItemViewAcceptance { readonly criteria: readonly string[]; readonly passed: number | null; readonly total: number | null }
export interface WorkItemViewExecution {
  readonly latest: WorkExecution | null
  readonly count: number
  readonly ticketState?: string
  readonly assignmentId?: string
  readonly assignmentState?: string
}
export interface WorkItemViewApprovals { readonly pending: number; readonly total: number; readonly states: readonly string[] }
export interface WorkItemViewOpen { readonly allowed: false; readonly reason: 'artifact_access_not_granted' }
export interface WorkItemViewArtifact {
  readonly id?: string; readonly kind?: string; readonly title?: string; readonly uri?: string; readonly path?: string
  readonly source?: unknown; readonly version?: string | number; readonly evidence?: unknown; readonly metadata?: unknown
  readonly origin: { readonly kind: 'work-item-evidence'; readonly workItemId: string }
}
export interface WorkItemViewRecord {
  readonly id: string; readonly title: string; readonly objective: string; readonly projectId?: string
  readonly state: WorkItem['state']; readonly blockedReason?: string; readonly target: WorkItemViewTarget
  readonly source: WorkItemViewSource; readonly lineage: WorkItemViewLineage; readonly acceptance: WorkItemViewAcceptance
  readonly execution: WorkItemViewExecution; readonly approvals: WorkItemViewApprovals
  readonly artifactCount: number; readonly decisionCount: number; readonly receiptCount: number; readonly open: WorkItemViewOpen
}
export interface WorkItemViewReport {
  readonly state?: Report['state']; readonly done?: readonly string[]; readonly todo?: readonly string[]; readonly acceptance?: readonly Report['acceptance'][number][]
  readonly changedPaths?: readonly string[]; readonly risks?: readonly string[]; readonly needHuman?: readonly string[]
  readonly source: { readonly kind: 'assignment-report'; readonly assignmentId: string; readonly ticketId: string; readonly sessionId?: string; readonly revision: string }
}
export interface WorkItemViewEvidence { readonly [key: string]: unknown; readonly source: { readonly kind: 'work-item-evidence'; readonly workItemId: string } }
export interface WorkItemViewDetail extends WorkItemViewRecord {
  readonly plan?: unknown; readonly executions: readonly WorkExecution[]; readonly decisions: readonly WorkItemViewEvidence[]
  readonly artifacts: readonly WorkItemViewArtifact[]; readonly receipts: readonly WorkItemViewEvidence[]; readonly report?: WorkItemViewReport; readonly review?: unknown
}
export interface WorkItemViewList { readonly schemaVersion: 1; readonly items: readonly WorkItemViewRecord[]; readonly total: number; readonly nextCursor?: string }
export interface WorkItemViewListInput { readonly owner?: WorkItemViewOwner; readonly epoch?: string; readonly cursor?: string; readonly limit?: number }
export interface WorkItemViewSearchInput extends WorkItemViewListInput { readonly q?: string }
export interface WorkItemViewService {
  matching(input?: WorkItemViewSearchInput): WorkItemViewRecord[]
  list(input?: WorkItemViewListInput): WorkItemViewList
  detail(id: string, owner: WorkItemViewOwner): WorkItemViewDetail | undefined
  detail(input: { readonly id: string; readonly owner?: WorkItemViewOwner; readonly epoch?: string }): WorkItemViewDetail | undefined
  search(input?: WorkItemViewSearchInput): WorkItemViewList
}

interface AdmissionPlan {
  readonly version: 1; readonly planId: string; readonly fingerprint: string
  readonly command: { readonly requestId: string; readonly epoch: string; readonly intent: string; readonly threadKey: string }
  readonly brief: { readonly goal: string; readonly acceptance?: readonly unknown[] }
  readonly evaluationId: string; readonly decisionId: string; readonly ticketId: string
}
interface AdmissionLineage {
  readonly plan: AdmissionPlan; readonly sideEffect: Row; readonly ticket?: Row; readonly decision?: Row; readonly thread?: Row
  readonly lineage: WorkItemViewLineage; readonly blockedReason?: string
}
const ADMISSION_KIND = 'workspace-admission-v1'
const OPEN_DENIED: WorkItemViewOpen = Object.freeze({ allowed: false, reason: 'artifact_access_not_granted' })
const MAX_LIMIT = 100
const plain = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value))
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && !value.includes(String.fromCharCode(0))
const clone = <T>(value: T): T => value === undefined ? value : structuredClone(value)
const stringArray = (value: unknown): readonly string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.length > 0).slice(0, 100) : []

function ownerEpoch(input: WorkItemViewListInput | { readonly owner?: WorkItemViewOwner; readonly epoch?: string } | undefined): string | undefined {
  const value = input?.owner ?? input?.epoch
  if (typeof value === 'string') return value.length > 0 ? value : undefined
  return value && typeof value.epoch === 'string' && value.epoch.length > 0 ? value.epoch : undefined
}
function limitOf(value: number | undefined): number {
  const limit = value ?? MAX_LIMIT
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_LIMIT) throw new RangeError('work_item_view_limit_invalid')
  return limit
}
function safeValue(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || typeof value === 'number' || typeof value === 'boolean') return value
  if (typeof value === 'string') return value.slice(0, 2000)
  if (Array.isArray(value)) return value.slice(0, 50).map(item => safeValue(item, depth + 1))
  if (!plain(value)) return undefined
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value).slice(0, 50)) {
    if (/raw|secret|token|password|credential|authorization|payload|body/i.test(key)) continue
    const next = safeValue(item, depth + 1)
    if (next !== undefined) out[key] = next
  }
  return out
}
function projectEvidence(value: unknown, workItemId: string): WorkItemViewEvidence | undefined {
  if (!plain(value)) return undefined
  const projected = safeValue(value)
  return plain(projected) ? { ...projected, source: { kind: 'work-item-evidence', workItemId } } : undefined
}
function projectArtifact(value: unknown, workItemId: string): WorkItemViewArtifact | undefined {
  if (!plain(value)) return undefined
  const projected = safeValue(value)
  if (!plain(projected)) return undefined
  const allowed = ['id', 'kind', 'title', 'uri', 'path', 'source', 'version', 'evidence', 'metadata']
  const out: Record<string, unknown> = {}
  for (const key of allowed) if (key in projected) out[key] = projected[key]
  return { ...out, origin: { kind: 'work-item-evidence', workItemId } } as WorkItemViewArtifact
}
function reportRevision(assignment: Row): string {
  return createHash('sha256').update(JSON.stringify([assignment.ticket_id, assignment.id, assignment.session_id, assignment.ended_at, assignment.ended_reason, assignment.report_json])).digest('hex')
}

function projectReport(assignment: Row, ticketId: string): WorkItemViewReport | undefined {
  if (!plain(assignment.report_json)) return undefined
  const report = assignment.report_json as Record<string, unknown>
  const state = report.state
  if (state !== 'progress' && state !== 'ready' && state !== 'blocked' && state !== 'failed') return undefined
  const arrays = ['done', 'todo', 'changedPaths', 'risks', 'needHuman'] as const
  if (arrays.some(key => !Array.isArray(report[key]) || report[key].some(value => typeof value !== 'string'))) return undefined
  if (!Array.isArray(report.acceptance)) return undefined
  const acceptance: Array<Report['acceptance'][number]> = []
  for (const value of report.acceptance) {
    if (!plain(value) || typeof value.id !== 'string' || !['passed', 'failed', 'not-run'].includes(String(value.result)) || typeof value.evidence !== 'string') return undefined
    acceptance.push({ id: value.id, result: value.result as Report['acceptance'][number]['result'], evidence: value.evidence })
  }
  const source = { kind: 'assignment-report' as const, assignmentId: String(assignment.id), ticketId, ...(nonEmpty(assignment.session_id) ? { sessionId: String(assignment.session_id) } : {}), revision: reportRevision(assignment) }
  return { state, done: report.done as string[], todo: report.todo as string[], changedPaths: report.changedPaths as string[], acceptance, risks: report.risks as string[], needHuman: report.needHuman as string[], source }
}

function validPlan(value: unknown, planId: string): value is AdmissionPlan {
  if (!plain(value) || value.version !== 1 || value.planId !== planId || !nonEmpty(value.fingerprint)) return false
  if (!plain(value.command) || !nonEmpty(value.command.requestId) || !nonEmpty(value.command.epoch) || value.command.intent !== 'new-task' || !nonEmpty(value.command.threadKey)) return false
  if (!plain(value.brief) || !nonEmpty(value.brief.goal)) return false
  return nonEmpty(value.evaluationId) && nonEmpty(value.decisionId) && nonEmpty(value.ticketId)
}

function blockedReason(sideEffect: Row): string {
  const detail = sideEffect.detail
  return plain(detail) && typeof detail.blockedReason === 'string' && detail.blockedReason.length > 0 ? detail.blockedReason : 'admission_not_consumed'
}

/** Validate only durable admission facts. No cwd/title/project matching is used. */
function admissionLineage(store: Store, item: WorkItem, owner: string): AdmissionLineage | undefined {
  if (item.target !== 'agent-task' || !nonEmpty(item.targetRef)) return undefined
  const planId = item.targetRef
  const planValue = store.repos.kv.get(`admission-plan:v1:${planId}`)?.v
  if (!validPlan(planValue, planId) || planValue.command.epoch !== owner || item.objective !== planValue.brief.goal) return undefined
  const sideEffect = store.repos.side_effect.get(`admission:${planId}`)
  if (!sideEffect || sideEffect.kind !== ADMISSION_KIND || !['approved', 'consumed'].includes(String(sideEffect.state))) return undefined
  const ticketId = nonEmpty(sideEffect.ticket_id) ? String(sideEffect.ticket_id) : undefined
  if (ticketId && ticketId !== planValue.ticketId) return undefined
  const candidateTicket = store.repos.ticket.get(planValue.ticketId)
  const candidateDecision = store.repos.decision.get(planValue.decisionId)
  const candidateThread = store.repos.thread.get(planValue.command.threadKey)
  const ticket = ticketId ? candidateTicket : undefined
  const decision = ticket ? candidateDecision : undefined
  const thread = ticket ? candidateThread : undefined
  if (String(sideEffect.state) === 'consumed') {
    if (!ticket || !decision || !thread || !ticketId) return undefined
    if (String(ticket.id) !== planValue.ticketId || String(ticket.thread_key) !== planValue.command.threadKey || String(ticket.decision_id) !== planValue.decisionId) return undefined
    if (String(decision.id) !== planValue.decisionId || String(decision.ticket_id) !== planValue.ticketId || String(decision.thread_key) !== planValue.command.threadKey || String(decision.eval_id) !== planValue.evaluationId) return undefined
  } else if (ticket || decision || thread || ticketId || candidateTicket || candidateDecision || candidateThread) {
    // Approved-but-unconsumed is visible only when no partial Ticket graph exists.
    if (!ticket || !decision || !thread || ticketId !== planValue.ticketId) return undefined
    if (String(ticket.thread_key) !== planValue.command.threadKey || String(ticket.decision_id) !== planValue.decisionId) return undefined
  }
  const lineage: WorkItemViewLineage = { planId, requestId: planValue.command.requestId, epoch: planValue.command.epoch, fingerprint: planValue.fingerprint, ...(ticket ? { ticketId: planValue.ticketId } : {}), decisionId: planValue.decisionId, threadKey: planValue.command.threadKey }
  return { plan: planValue, sideEffect, ...(ticket ? { ticket } : {}), ...(decision ? { decision } : {}), ...(thread ? { thread } : {}), lineage, ...(String(sideEffect.state) === 'approved' && !ticket ? { blockedReason: blockedReason(sideEffect) } : {}) }
}

function latestAssignment(store: Store, ticketId: string): Row | undefined {
  return store.repos.assignment.all().filter(row => String(row.ticket_id) === ticketId).sort((a, b) => Number(b.ended_at ?? b.started_at ?? b.created_at ?? 0) - Number(a.ended_at ?? a.started_at ?? a.created_at ?? 0) || String(b.id).localeCompare(String(a.id)))[0]
}

function acceptance(item: WorkItem, assignment?: Row): WorkItemViewAcceptance {
  const criteria = [...item.acceptanceCriteria]
  const report = assignment?.report_json
  const reportAcceptance = plain(report) && Array.isArray(report.acceptance) ? report.acceptance : undefined
  if (!reportAcceptance) return { criteria, passed: null, total: criteria.length }
  const passed = reportAcceptance.filter(row => plain(row) && row.result === 'passed').length
  return { criteria, passed, total: reportAcceptance.length }
}

function approvals(store: Store, ticketId?: string): WorkItemViewApprovals {
  if (!ticketId) return { pending: 0, total: 0, states: [] }
  const rows = store.repos.approval.all().filter(row => String(row.ticket_id) === ticketId)
  return { pending: rows.filter(row => String(row.state) === 'pending').length, total: rows.length, states: rows.map(row => String(row.state)).sort() }
}

function reviewPending(store: Store, ticketId: string): boolean {
  const rows = store.repos.audit.all().filter(row => String(row.ticket_id) === ticketId && ['ticket.review_requested', 'ticket.review_decided'].includes(String(row.action))).sort((a, b) => Number(a.at ?? 0) - Number(b.at ?? 0))
  const detail = rows.at(-1)?.detail
  return String(rows.at(-1)?.action) === 'ticket.review_requested' && plain(detail) && detail.state === 'pending'
}

function effectiveState(store: Store, item: WorkItem, lineage: AdmissionLineage, assignment?: Row): WorkItem['state'] {
  // A trusted WorkItem execution fence wins over a later Ticket snapshot; an
  // open Ticket never turns a recorded blocked outcome into queued work.
  if (item.state === 'blocked' || lineage.blockedReason) return 'blocked'
  const ticket = lineage.ticket
  if (!ticket) return item.state
  if (assignment?.state === 'running' || ticket.state === 'running') return 'running'
  if (ticket.state === 'waiting_human') return reviewPending(store, String(ticket.id)) ? 'review' : 'waiting-human'
  if (ticket.state === 'open') return 'queued'
  if (ticket.state === 'ended') {
    if (ticket.outcome === 'completed') return 'succeeded'
    if (ticket.outcome === 'failed') return 'failed'
    if (ticket.outcome === 'stopped') return 'stopped'
  }
  return item.state
}

function recordFor(store: Store, item: WorkItem, lineage: AdmissionLineage): WorkItemViewRecord {
  const ticketId = lineage.ticket ? lineage.plan.ticketId : undefined
  const assignment = ticketId ? latestAssignment(store, ticketId) : undefined
  const executions = item.executions
  const state = effectiveState(store, item, lineage, assignment)
  const reason = item.blockedReason ?? lineage.blockedReason
  return { id: item.id, title: item.title, objective: item.objective, ...(item.projectId === undefined ? {} : { projectId: item.projectId }), state, ...(reason ? { blockedReason: reason } : {}), target: { kind: item.target, ...(item.targetRef === undefined ? {} : { ref: item.targetRef }) }, source: { kind: 'admission', planId: lineage.lineage.planId, requestId: lineage.lineage.requestId, epoch: lineage.lineage.epoch, ...(ticketId ? { ticketId } : {}) }, lineage: lineage.lineage, acceptance: acceptance(item, assignment), execution: { latest: executions.at(-1) ? clone(executions.at(-1)!) : null, count: executions.length, ...(lineage.ticket ? { ticketState: String(lineage.ticket.state) } : {}), ...(assignment?.id === undefined ? {} : { assignmentId: String(assignment.id) }), ...(assignment?.state === undefined ? {} : { assignmentState: String(assignment.state) }) }, approvals: approvals(store, ticketId), artifactCount: item.artifacts.length + registeredOutputs(store, assignment, ticketId, item.id).length + assignmentEvidence(assignment, ticketId, item.id).length, decisionCount: item.decisions.length + (lineage.decision ? 1 : 0), receiptCount: item.receipts.length, open: OPEN_DENIED }
}

/** Project only final reports bound to an actual assignment. A claimed path is never a file grant. */
function registeredOutputs(store: Store, row: Row | undefined, ticketId: string | undefined, workItemId: string): WorkItemViewArtifact[] {
  if (!row || !ticketId || row.ticket_id !== ticketId || row.state !== 'ended' || !nonEmpty(row.id)) return []
  const stored = store.repos.kv.get(`go-output:v1:${row.id}`)?.v as OutputBundle | undefined
  if (!stored || stored.fence?.assignment !== row.id || !Array.isArray(stored.entries) || !stored.entries.length || stored.revision !== reportRevision(row)) return []
  const report = projectReport(row, ticketId)
  if (!report || row.ended_reason !== report.state || report.state === 'progress') return []
  return stored.entries.slice(0, 12).map(entry => ({
    kind: 'managed-output', id: entry.ref, title: entry.name, version: entry.digest.slice(0, 12),
    source: report.source, origin: { kind: 'work-item-evidence', workItemId }, metadata: { size: entry.size, media: entry.type },
  }))
}

function assignmentEvidence(row: Row | undefined, ticketId: string | undefined, itemId: string) {
  if (!row || !ticketId || row.ticket_id !== ticketId || row.state !== 'ended' || !nonEmpty(row.id)) return []
  const report = projectReport(row, ticketId)
  if (!report || report.state === 'progress' || row.ended_reason !== report.state) return []
  const origin = { kind: 'work-item-evidence' as const, workItemId: itemId }
  const { source } = report
  const artifacts: WorkItemViewArtifact[] = [{ id: `report:${source.assignmentId}`, kind: 'assignment-report', source, version: source.revision, origin }]
  for (const criterion of report.acceptance ?? []) {
    if (!criterion.evidence.trim()) continue
    artifacts.push({ id: `acceptance:${source.assignmentId}:${criterion.id}`, title: criterion.id, kind: 'acceptance-evidence',
      source, version: source.revision, evidence: { result: criterion.result, evidence: criterion.evidence }, origin })
  }
  return artifacts
}

function detailFor(store: Store, item: WorkItem, lineage: AdmissionLineage): WorkItemViewDetail {
  const record = recordFor(store, item, lineage)
  const ticketId = lineage.ticket ? lineage.plan.ticketId : undefined
  const assignments = ticketId ? store.repos.assignment.all().filter(row => String(row.ticket_id) === ticketId).sort((a, b) => Number(a.created_at ?? 0) - Number(b.created_at ?? 0)) : []
  const reportAssignment = [...assignments].reverse().find(row => plain(row.report_json))
  const audits = ticketId ? store.repos.audit.all().filter(row => String(row.ticket_id) === ticketId && ['ticket.review_requested', 'ticket.review_decided'].includes(String(row.action))).sort((a, b) => Number(a.at ?? 0) - Number(b.at ?? 0)) : []
  const admissionDecision = lineage.decision ? projectEvidence({ kind: String(lineage.decision.kind ?? 'unknown'), reason: lineage.decision.reason, strength: lineage.decision.strength, at: lineage.decision.at }, item.id) : undefined
  return { ...record, ...(item.plan === undefined ? {} : { plan: clone(item.plan) }), executions: clone(item.executions), decisions: [ ...(admissionDecision ? [admissionDecision] : []), ...item.decisions.map(value => projectEvidence(value, item.id)).filter((value): value is WorkItemViewEvidence => Boolean(value)) ], artifacts: [...registeredOutputs(store, reportAssignment, ticketId, item.id), ...assignmentEvidence(reportAssignment, ticketId, item.id), ...item.artifacts.map(value => projectArtifact(value, item.id)).filter((value): value is WorkItemViewArtifact => Boolean(value))], receipts: item.receipts.map(value => projectEvidence(value, item.id)).filter((value): value is WorkItemViewEvidence => Boolean(value)), ...(reportAssignment && ticketId ? { report: projectReport(reportAssignment, ticketId) } : {}), ...(audits.at(-1)?.detail === undefined ? {} : { review: safeValue(audits.at(-1)!.detail) }) }
}

function page(rows: readonly WorkItemViewRecord[], limit: number, cursor?: string): WorkItemViewList {
  const start = cursor === undefined ? 0 : rows.findIndex(row => row.id === cursor) + 1
  if (cursor !== undefined && start === 0) return { schemaVersion: 1, items: [], total: rows.length }
  const items = rows.slice(start, start + limit)
  return { schemaVersion: 1, items, total: rows.length, ...(start + items.length < rows.length && items.at(-1) ? { nextCursor: items.at(-1)!.id } : {}) }
}

/** Pure read model over durable WorkItems and exact admission lineage. */
export function createWorkItemViews(store: Store, workItems: WorkItemService): WorkItemViewService {
  function rows(owner: string | undefined): WorkItemViewRecord[] {
    if (!owner) return []
    return workItems.list().map(item => { const lineage = admissionLineage(store, item, owner); return lineage ? recordFor(store, item, lineage) : undefined }).filter((row): row is WorkItemViewRecord => Boolean(row)).sort((a, b) => a.id.localeCompare(b.id))
  }
  function list(input: WorkItemViewListInput = {}): WorkItemViewList { return page(rows(ownerEpoch(input)), limitOf(input.limit), input.cursor) }
  function detail(inputOrId: string | { readonly id: string; readonly owner?: WorkItemViewOwner; readonly epoch?: string }, owner?: WorkItemViewOwner): WorkItemViewDetail | undefined {
    const input = typeof inputOrId === 'string' ? { id: inputOrId, owner } : inputOrId
    const epoch = ownerEpoch(input)
    if (!epoch || !nonEmpty(input.id)) return undefined
    const item = workItems.get(input.id)
    if (!item) return undefined
    const lineage = admissionLineage(store, item, epoch)
    return lineage ? detailFor(store, item, lineage) : undefined
  }
  function matching(input: WorkItemViewSearchInput = {}): WorkItemViewRecord[] {
    const q = typeof input.q === 'string' ? input.q.trim().toLocaleLowerCase() : ''
    return rows(ownerEpoch(input)).filter(row => !q || [row.id, row.title, row.objective, row.lineage.planId, row.lineage.ticketId ?? ''].some(value => value.toLocaleLowerCase().includes(q)))
  }
  function search(input: WorkItemViewSearchInput = {}): WorkItemViewList {
    return page(matching(input), limitOf(input.limit), input.cursor)
  }
  return { list, detail, search, matching }
}
