import { createHash, randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'
import { decodeJson, encodeJson, type Store } from '../store/index.js'

export type WorkDraftState = 'draft' | 'clarifying' | 'planned' | 'awaiting-confirmation'
export type WorkIntent = 'query' | 'execute'
export type WorkSource = 'conversation' | 'new-task'
export type WorkExecutionTarget = 'existing-session' | 'agent-task' | 'mixed'
export type WorkItemState = 'registered' | 'blocked' | 'queued' | 'running' | 'waiting-human' | 'review' | 'succeeded' | 'failed' | 'stopped' | 'unknown'
export type WorkExecutionState = Exclude<WorkItemState, 'registered'>

export interface WorkTargetReference { readonly kind: WorkExecutionTarget; readonly id: string }
export type WorkTargetInput = string | WorkTargetReference | { readonly kind?: string; readonly id?: string; readonly sessionId?: string }

export interface WorkDraftInput {
  readonly objective: string
  readonly title?: string
  readonly projectId?: string
  readonly target?: WorkTargetInput
  /** Stable identity of the objective within the target; omit to use the objective text. */
  readonly targetKey?: string
  readonly plan?: unknown
  readonly acceptanceCriteria?: readonly string[]
  readonly intent?: WorkIntent
  readonly source?: WorkSource
  readonly state?: WorkDraftState
}

export interface WorkDraft {
  readonly id?: string
  readonly objective: string
  readonly title: string
  readonly projectId?: string
  readonly target?: WorkTargetReference
  readonly targetKey?: string
  readonly plan?: unknown
  readonly acceptanceCriteria: readonly string[]
  readonly intent: WorkIntent
  readonly source: WorkSource
  readonly state: WorkDraftState
}

export type WorkConfirmationAction = WorkIntent
export interface WorkConfirmation { readonly id?: string; readonly draft: WorkDraft; readonly action: WorkConfirmationAction; readonly confirmed: boolean; readonly shouldRegister: boolean }
export interface SavedWorkDraft extends WorkDraft { readonly id: string }
export interface SavedWorkConfirmation extends WorkConfirmation { readonly id: string; readonly draft: SavedWorkDraft }

export interface WorkExecution {
  readonly id: string
  readonly state: WorkExecutionState
  readonly code?: string
  readonly reason?: string
  readonly requestId?: string
}

export interface WorkItem {
  readonly id: string
  readonly projectId?: string
  readonly title: string
  readonly objective: string
  readonly acceptanceCriteria: readonly string[]
  readonly source: WorkSource
  readonly target: WorkExecutionTarget
  readonly targetRef?: string
  readonly targetKey?: string
  readonly plan?: unknown
  readonly state: WorkItemState
  readonly blockedReason?: string
  readonly executions: readonly WorkExecution[]
  readonly decisions: readonly unknown[]
  readonly artifacts: readonly unknown[]
  readonly receipts: readonly unknown[]
}

export type WorkItemEvidence = Partial<Pick<WorkItem, 'decisions' | 'artifacts' | 'receipts'>>

export interface WorkItemService {
  draft(input: WorkDraftInput): SavedWorkDraft
  createDraft(input: WorkDraftInput): SavedWorkDraft
  getDraft(id: string): SavedWorkDraft | undefined
  confirm(draft: WorkDraft, action?: WorkConfirmationAction | { readonly action?: WorkConfirmationAction; readonly confirmed?: boolean }): SavedWorkConfirmation
  getConfirmation(id: string): SavedWorkConfirmation | undefined
  register(confirmation: WorkConfirmation): WorkItem | undefined
  get(id: string): WorkItem | undefined
  list(): WorkItem[]
  execute(id: string, outcome: Omit<WorkExecution, 'id'>): WorkItem | undefined
  recordEvidence(id: string, evidence: WorkItemEvidence): WorkItem | undefined
  reconcile(id: string): WorkItem | undefined
}

const executionStates: readonly WorkExecutionState[] = ['blocked', 'queued', 'running', 'waiting-human', 'review', 'succeeded', 'failed', 'stopped', 'unknown']
const targetKinds: readonly WorkExecutionTarget[] = ['existing-session', 'agent-task', 'mixed']
const sources: readonly WorkSource[] = ['conversation', 'new-task']

const snapshot = <T>(value: T): T => decodeJson<T>(encodeJson(value, false))

function appendEvidence(current: readonly unknown[], incoming: readonly unknown[] | undefined): readonly unknown[] {
  if (incoming === undefined) return current
  if (!Array.isArray(incoming)) throw new TypeError('invalid_work_item_evidence')
  const next = [...current]
  for (const entry of snapshot(incoming)) {
    if (!next.some(prior => isDeepStrictEqual(prior, entry))) next.push(entry)
  }
  return next.length === current.length ? current : next
}

function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.trim().length === 0 || value.includes(String.fromCharCode(0))) throw new TypeError('invalid_' + field)
  return value
}

function parseTarget(value: WorkTargetInput | undefined): WorkTargetReference | undefined {
  if (value === undefined) return undefined
  if (typeof value === 'string') return { kind: 'existing-session', id: text(value, 'target') }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('invalid_target')
  const candidate = value as { readonly kind?: string; readonly id?: string; readonly sessionId?: string }
  const rawKind = typeof candidate.kind === 'string' ? candidate.kind : candidate.sessionId === undefined ? undefined : 'existing-session'
  const kind = rawKind === 'session' ? 'existing-session' : rawKind
  const id = candidate.id === undefined ? candidate.sessionId : candidate.id
  if (!targetKinds.includes(kind as WorkExecutionTarget) || typeof id !== 'string') throw new TypeError('invalid_target')
  return { kind: kind as WorkExecutionTarget, id: text(id, 'target') }
}

function sourceFor(target: WorkTargetReference | undefined): WorkSource {
  if (!target) return 'new-task'
  if (target.kind === 'existing-session') return 'conversation'
  if (target.kind === 'agent-task') return 'new-task'
  return 'new-task'
}

function parseSource(value: WorkSource | undefined, target: WorkTargetReference | undefined): WorkSource {
  if (value === undefined) return sourceFor(target)
  if (!sources.includes(value)) throw new TypeError('invalid_source')
  return value
}

function parseCriteria(value: readonly string[] | undefined): readonly string[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string' || item.includes(String.fromCharCode(0)))) throw new TypeError('invalid_acceptance_criteria')
  return value.map(item => item)
}

function parseDraftState(value: WorkDraftState | undefined): WorkDraftState {
  if (value === undefined) return 'draft'
  if (!['draft', 'clarifying', 'planned', 'awaiting-confirmation'].includes(value)) throw new TypeError('invalid_draft_state')
  return value
}

function parseExecutionState(value: unknown): WorkExecutionState {
  if (typeof value !== 'string' || !executionStates.includes(value as WorkExecutionState)) throw new TypeError('invalid_execution_state')
  return value as WorkExecutionState
}

function normalizeDraft(input: WorkDraftInput): WorkDraft {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('invalid_work_draft')
  const target = parseTarget(input.target)
  const objective = text(input.objective, 'objective')
  const title = input.title === undefined ? objective : text(input.title, 'title')
  const intent = input.intent === undefined ? 'execute' : input.intent
  if (!['query', 'execute'].includes(intent)) throw new TypeError('invalid_intent')
  const projectId = input.projectId === undefined ? undefined : text(input.projectId, 'project_id')
  const targetKey = input.targetKey === undefined ? undefined : text(input.targetKey, 'target_key')
  return { objective, title, ...(projectId === undefined ? {} : { projectId }), ...(target === undefined ? {} : { target }), ...(targetKey === undefined ? {} : { targetKey }), ...(input.plan === undefined ? {} : { plan: snapshot(input.plan) }), acceptanceCriteria: parseCriteria(input.acceptanceCriteria), intent, source: parseSource(input.source, target), state: parseDraftState(input.state) }
}

function targetIdentity({ target, targetKey, objective, projectId }: WorkDraft): string | undefined {
  // Independent unbound proposals have no target to deduplicate unless given an explicit key.
  if (!target && targetKey === undefined) return undefined
  const scope = target ? [target.kind, target.id] : ['unbound', projectId ?? null]
  const goal = targetKey === undefined ? ['objective', objective] : ['key', targetKey]
  return createHash('sha256').update(JSON.stringify([scope, goal])).digest('hex')
}

function normalizeOutcome(outcome: Omit<WorkExecution, 'id'>): Omit<WorkExecution, 'id'> {
  const state = parseExecutionState(outcome.state)
  return { state, ...(outcome.code === undefined ? {} : { code: text(outcome.code, 'execution_code') }), ...(outcome.reason === undefined ? {} : { reason: text(outcome.reason, 'execution_reason') }), ...(outcome.requestId === undefined ? {} : { requestId: text(outcome.requestId, 'request_id') }) }
}

const PREFIX = 'workspace:work-items:v1:'
const ITEM_PREFIX = PREFIX + 'item:'
const nextId = (prefix: string) => `${prefix}-${randomUUID()}`

/** Local work lifecycle only; opening or reconciling does not dispatch anything. */
export function createWorkItemService(store?: Store): WorkItemService {
  // The no-argument API is isolated and transient; the host passes its durable Store.
  const db = store?.db ?? new DatabaseSync(':memory:')
  if (!store) db.exec('CREATE TABLE kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)')
  const readRecord = db.prepare('SELECT v FROM kv WHERE k = ?')
  const insertRecord = db.prepare('INSERT INTO kv(k, v) VALUES (?, ?)')
  const updateRecord = db.prepare('UPDATE kv SET v = ? WHERE k = ?')
  const listItems = db.prepare('SELECT v FROM kv WHERE k >= ? AND k < ? ORDER BY rowid')

  function transaction<T>(work: () => T): T {
    if (store) return store.transaction(work)
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = work()
      db.exec('COMMIT')
      return result
    } catch (error) {
      try { db.exec('ROLLBACK') } catch { /* preserve original error */ }
      throw error
    }
  }

  function getRecord<T>(key: string): T | undefined {
    const row = readRecord.get(PREFIX + key)
    return row ? decodeJson<T>(row.v as string) : undefined
  }

  function insert(key: string, value: unknown): void {
    insertRecord.run(PREFIX + key, encodeJson(value, false))
  }

  function getDraft(id: string) { return getRecord<SavedWorkDraft>(`draft:${id}`) }
  function getConfirmation(id: string) { return getRecord<SavedWorkConfirmation>(`confirmation:${id}`) }
  function get(id: string) { return getRecord<WorkItem>(`item:${id}`) }
  function list(): WorkItem[] {
    return listItems.all(ITEM_PREFIX, PREFIX + 'item;').map(row => decodeJson<WorkItem>(row.v as string))
  }

  function saveDraft(checked: WorkDraft): SavedWorkDraft {
    const saved = { ...checked, id: nextId('work-draft') }
    insert(`draft:${saved.id}`, saved)
    return saved
  }

  function draft(input: WorkDraftInput): SavedWorkDraft { return saveDraft(normalizeDraft(input)) }

  function confirm(draftInput: WorkDraft, action?: WorkConfirmationAction | { readonly action?: WorkConfirmationAction; readonly confirmed?: boolean }): SavedWorkConfirmation {
    const checked = normalizeDraft(draftInput)
    const requested = typeof action === 'object' && action !== null ? action.action : action
    const nextAction: WorkConfirmationAction = requested === undefined ? checked.intent : requested
    if (nextAction !== 'query' && nextAction !== 'execute') throw new TypeError('invalid_confirmation_action')
    const confirmed = typeof action === 'object' && action !== null && action.confirmed === false ? false : true
    return transaction(() => {
      const prior = draftInput.id === undefined ? undefined : getDraft(draftInput.id)
      // A revised draft keeps its own snapshot; don't overwrite a previously confirmed revision.
      const draft = prior && isDeepStrictEqual(prior, { ...checked, id: prior.id }) ? prior : saveDraft(checked)
      const confirmation: SavedWorkConfirmation = {
        id: nextId('work-confirmation'), draft, action: nextAction, confirmed, shouldRegister: confirmed && nextAction === 'execute',
      }
      insert(`confirmation:${confirmation.id}`, confirmation)
      return confirmation
    })
  }

  function register(confirmation: WorkConfirmation): WorkItem | undefined {
    const id = confirmation?.id
    if (typeof id !== 'string') return undefined
    return transaction(() => {
      const saved = getConfirmation(id)
      // Never let client-supplied flags or changed content replace the confirmed snapshot.
      if (!saved?.shouldRegister || !isDeepStrictEqual(saved, confirmation)) return undefined
      const { projectId, objective, title, target, targetKey, plan, acceptanceCriteria, source } = saved.draft
      const identity = targetIdentity(saved.draft)
      const registration = `registration:${saved.id}`
      const registeredId = getRecord<string>(registration)
      if (registeredId !== undefined) return get(registeredId)
      const matchingId = identity === undefined ? undefined : getRecord<string>(`identity:${identity}`)
      if (matchingId !== undefined) {
        const matching = get(matchingId)
        if (!matching) throw new Error('work_item_identity_invalid')
        insert(registration, matchingId)
        return matching
      }
      const item: WorkItem = {
        id: nextId('work-item'), objective, title, acceptanceCriteria, source, target: target?.kind ?? 'agent-task',
        ...(target === undefined ? {} : { targetRef: target.id }), ...(targetKey === undefined ? {} : { targetKey }),
        ...(projectId === undefined ? {} : { projectId }), ...(plan === undefined ? {} : { plan }),
        state: 'registered', executions: [], decisions: [], artifacts: [], receipts: [],
      }
      insert(`item:${item.id}`, item)
      if (identity !== undefined) insert(`identity:${identity}`, item.id)
      insert(registration, item.id)
      return item
    })
  }

  function updateItem(id: string, transition: (current: WorkItem) => WorkItem): WorkItem | undefined {
    return transaction(() => {
      const current = get(id)
      if (!current) return undefined
      const next = transition(current)
      if (next !== current) updateRecord.run(encodeJson(next, false), ITEM_PREFIX + id)
      return next
    })
  }

  function execute(id: string, rawOutcome: Omit<WorkExecution, 'id'>): WorkItem | undefined {
    return updateItem(id, current => {
      if (current.state === 'unknown' || current.state === 'blocked') return current
      const outcome = normalizeOutcome(rawOutcome)
      const execution: WorkExecution = { id: nextId('work-execution'), ...outcome }
      return {
        ...current, state: outcome.state, ...(outcome.state === 'blocked' ? { blockedReason: outcome.code || outcome.reason || 'blocked' } : {}),
        executions: [...current.executions, execution],
      }
    })
  }

  // Evidence is supplied by trusted callers and never interpreted as a new execution.
  function recordEvidence(id: string, evidence: WorkItemEvidence): WorkItem | undefined {
    return updateItem(id, current => {
      const decisions = appendEvidence(current.decisions, evidence.decisions)
      const artifacts = appendEvidence(current.artifacts, evidence.artifacts)
      const receipts = appendEvidence(current.receipts, evidence.receipts)
      if (decisions === current.decisions && artifacts === current.artifacts && receipts === current.receipts) return current
      return { ...current, decisions, artifacts, receipts }
    })
  }

  return { draft, createDraft: draft, getDraft, confirm, getConfirmation, register, get, list, execute, recordEvidence, reconcile: get }
}
