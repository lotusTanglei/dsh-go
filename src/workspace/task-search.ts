import type { Store } from '../store/index.js'
import { decodeJson } from '../store/index.js'
import type { SessionWorkProject } from '../sources/session-work.js'
import { deliveryWorkReceipt } from './deliveries.js'
import type { WorkItemService } from './work-items.js'
import type { WorkItemViewService } from './work-item-views.js'

export interface TaskQuery { epoch: string; action: 'list' | 'detail' | 'search'; id?: string; q?: string; cursor?: string; projectKey?: string; limit?: number }
type Membership = (ids: readonly string[]) => Promise<Map<string, SessionWorkProject>>
type Receipt = NonNullable<ReturnType<typeof deliveryWorkReceipt>>

// Never index a caller draft: both the confirmed receipt and the current Host membership must match.
export function deliveryTasks(store: Store, work: WorkItemService, epoch: string, allowed: ReadonlyMap<string, SessionWorkProject>, selected?: string) {
  const links = new Map<string, Receipt[]>()
  const stmt = store.db.prepare("SELECT v FROM kv WHERE k >= 'delivery-work:v1:' AND k < 'delivery-work:v1;' ORDER BY rowid")
  for (const { v } of stmt.iterate()) {
    const link = decodeJson<{ itemId: string }>(String(v))
    if (selected && link?.itemId !== selected || !link?.itemId) continue
    const item = work.get(link.itemId), id = item?.targetRef
    if (!item || item.target !== 'existing-session' || !id) continue
    const scope = allowed.get(id)
    if (!scope || scope.kind === 'unknown') continue
    const receipt = deliveryWorkReceipt(store, epoch, id, link)
    if (!receipt || receipt.project.kind !== scope.kind || receipt.project.key !== scope.key) continue
    const history = links.get(item.id) ?? []
    history.push(receipt); links.set(item.id, history)
  }
  return [...links.entries()].map(([id, history]) => {
    const item = work.get(id)!
    const { project, state, code } = history.at(-1)!
    const executionState = state === 'dispatch_unknown' ? 'unknown' : state === 'blocked' ? 'blocked' : 'registered'
    const receipts = history.map(({ project: _project, ...receipt }) => receipt)
    return { id, title: item.title, objective: item.objective, state: executionState, deliveryState: state,
      target: { kind: item.target, ref: item.targetRef }, source: { kind: 'delivery' },
      projectId: project.kind === 'project' ? `project:${project.key}` : project.kind,
      acceptance: { criteria: item.acceptanceCriteria }, execution: { count: item.executions.length, latest: { code, state: executionState } },
      artifactCount: 0, receiptCount: history.length, decisionCount: history.length,
      ...(selected ? { receipts, decisions: receipts.map(r => ({ kind: 'dispatch-confirmed', requestId: r.requestId })), artifacts: [], open: { allowed: false } } : {}) }
  })
}

/** Agent results and authorized delivery history use one stable keyset, never Host body search. */
export async function queryOwnerTasks(store: Store, work: WorkItemService, agents: WorkItemViewService, membership: Membership, input: TaskQuery) {
  const { epoch, id, q = '', action, cursor, limit = 12 } = input
  const refs = work.list().flatMap(row => row.target === 'existing-session' && row.targetRef && (!id || id === row.id) ? [row.targetRef] : [])
  const allowed = refs.length ? await membership([...new Set(refs)]) : new Map<string, SessionWorkProject>()
  if (action === 'detail' && id) return agents.detail(id, epoch) ?? deliveryTasks(store, work, epoch, allowed, id)[0]
  const needle = q.trim().toLocaleLowerCase()
  const matches = deliveryTasks(store, work, epoch, allowed).filter(row => (!input.projectKey || row.projectId === input.projectKey)
    && (!needle || [row.id, row.title, row.target.ref, row.projectId, row.deliveryState].some(field => field?.toLocaleLowerCase().includes(needle))))
  // Project ownership is evidenced only by confirmed, currently authorized deliveries.
  // The local execution directory is not a project identity.
  const joined = [...matches, ...(input.projectKey ? [] : agents.matching({ epoch, q }))]
  joined.sort((a,b) => a.id.localeCompare(b.id))
  const start = cursor ? joined.findIndex(row => row.id === cursor) + 1 : 0
  if (cursor && !start) return { schemaVersion: 1, items: [], total: 0 }
  const items = joined.slice(start, start + limit)
  return { schemaVersion: 1, total: joined.length, items, ...(start + items.length < joined.length ? { nextCursor: items.at(-1)?.id } : {}) }
}
