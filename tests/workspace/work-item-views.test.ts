import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore, type Store } from '../../src/store/index.js'
import { createWorkItemService, type WorkItemService } from '../../src/workspace/work-items.js'
import { createWorkItemViews } from '../../src/workspace/work-item-views.js'

const cleanups: Array<() => void> = []
afterEach(() => { for (const cleanup of cleanups.splice(0).reverse()) cleanup() })

type PlanInput = { planId: string; epoch?: string; goal?: string; requestId?: string; state?: 'approved' | 'consumed'; ticketId?: string; blockedReason?: string }
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'work-item-views-'))
  const store: Store = openStore({ dbPath: join(dir, 'state.sqlite') })
  cleanups.push(() => { store.close(); rmSync(dir, { recursive: true, force: true }) })
  const workItems = createWorkItemService(store)
  const views = createWorkItemViews(store, workItems)
  return { store, workItems, views }
}
function plan(input: PlanInput) {
  const epoch = input.epoch ?? 'epoch-current'
  const goal = input.goal ?? `Goal ${input.planId}`
  const ticketId = input.ticketId ?? `ticket:admission:${input.planId}`
  return { version: 1 as const, planId: input.planId, fingerprint: `fingerprint-${input.planId}`, command: { requestId: input.requestId ?? `request-${input.planId}`, epoch, intent: 'new-task', threadKey: `thread:${input.planId}` }, brief: { goal, acceptance: [{ id: 'A1', check: 'check', kind: 'assertion' }] }, policy: {}, createdAt: 1, expiresAt: 2, evaluationId: `eval:admission:${input.planId}`, decisionId: `decision:admission:${input.planId}`, ticketId, workdir: `/tmp/admission-${input.planId}` }
}
function register(workItems: WorkItemService, planId: string, goal: string) {
  const draft = workItems.draft({ objective: goal, title: goal, target: { kind: 'agent-task', id: planId }, plan: { steps: ['inspect'] }, acceptanceCriteria: ['check'] })
  return workItems.register(workItems.confirm(draft, 'execute'))!
}
function seedAdmission(store: Store, input: PlanInput) {
  const value = plan(input)
  const state = input.state ?? 'consumed'
  store.repos.kv.insert({ k: `admission-plan:v1:${value.planId}`, v: value })
  store.repos.side_effect.insert({ key: `admission:${value.planId}`, kind: 'workspace-admission-v1', ticket_id: state === 'consumed' ? value.ticketId : null, at: 1, state, detail: input.blockedReason ? { blockedReason: input.blockedReason } : { planId: value.planId } })
  if (state !== 'consumed') return value
  store.repos.thread.insert({ key: value.command.threadKey, source: 'session:workspace-main', ref_json: {}, created_at: 1, last_at: 1, seq: 0, paused: false, evaluating: null })
  store.repos.decision.insert({ id: value.decisionId, eval_id: value.evaluationId, thread_key: value.command.threadKey, policy_version: 'policy-v1', kind: 'accept', reason: 'approved', strength: 'explicit', ticket_id: value.ticketId, trigger_ids: [], at: 1 })
  store.repos.ticket.insert({ id: value.ticketId, thread_key: value.command.threadKey, decision_id: value.decisionId, title: value.brief.goal, state: 'ended', mandate_json: { via: 'admission' }, brief_json: value.brief, workdir: value.workdir, stopped_by_human: false, attention_json: null, current_assignment: null, created_at: 1, updated_at: 2, ended_at: 2, ended_by: 'human', outcome: 'completed' })
  return value
}

describe('WorkItem true read model', () => {
  it('lists only exact owner-scoped consumed admission lineage and derives terminal state from Ticket', () => {
    const { store, workItems, views } = fixture()
    const value = seedAdmission(store, { planId: 'plan-a', goal: 'Build report' })
    const item = register(workItems, value.planId, value.brief.goal)
    workItems.recordEvidence(item.id, { artifacts: [{ kind: 'report', title: 'Report', source: { kind: 'worker', assignmentId: 'a1' } }], receipts: [{ requestId: value.command.requestId, state: 'accepted' }] })
    const result = views.list({ owner: { epoch: 'epoch-current' }, limit: 1 })
    expect(result).toMatchObject({ schemaVersion: 1, total: 1 })
    expect(result.items[0]).toMatchObject({ id: item.id, state: 'succeeded', target: { kind: 'agent-task', ref: value.planId }, source: { kind: 'admission', planId: value.planId, requestId: value.command.requestId, epoch: 'epoch-current', ticketId: value.ticketId }, lineage: { ticketId: value.ticketId, decisionId: value.decisionId, threadKey: value.command.threadKey }, artifactCount: 1, receiptCount: 1, open: { allowed: false, reason: 'artifact_access_not_granted' } })
    expect(result.items[0]?.execution.ticketState).toBe('ended')
    expect(views.detail(item.id, { epoch: 'epoch-current' })?.artifacts[0]).toMatchObject({ kind: 'report', origin: { kind: 'work-item-evidence', workItemId: item.id } })
  })

  it('surfaces approved admission with no Ticket as blocked without fabricating ticket identity', () => {
    const { store, workItems, views } = fixture()
    const value = seedAdmission(store, { planId: 'plan-blocked', goal: 'Blocked work', state: 'approved', blockedReason: 'admission_paused' })
    const item = register(workItems, value.planId, value.brief.goal)
    const result = views.list({ epoch: 'epoch-current' })
    expect(result.items).toHaveLength(1)
    expect(result.items[0]).toMatchObject({ id: item.id, state: 'blocked', blockedReason: 'admission_paused', source: { kind: 'admission', planId: value.planId }, target: { kind: 'agent-task', ref: value.planId } })
    expect(result.items[0]?.source).not.toHaveProperty('ticketId')
    expect(result.items[0]?.lineage).not.toHaveProperty('ticketId')
    expect(result.items[0]?.execution).not.toHaveProperty('ticketState')
  })

  it('keeps a trusted blocked WorkItem blocked while its Ticket remains open', () => {
    const { store, workItems, views } = fixture()
    const value = seedAdmission(store, { planId: 'plan-open-blocked', goal: 'Blocked open work' })
    const item = register(workItems, value.planId, value.brief.goal)
    expect(store.repos.ticket.updateByState(value.ticketId, 'ended', 'open', { ended_at: null, ended_by: null, outcome: null })).toBe(true)
    const blocked = workItems.execute(item.id, { state: 'blocked', code: 'admission_paused', reason: 'Admission paused' })!
    expect(blocked.blockedReason).toBe('admission_paused')
    const row = views.list({ epoch: 'epoch-current' }).items.find(entry => entry.id === item.id)
    expect(row).toMatchObject({ state: 'blocked', blockedReason: 'admission_paused', execution: { ticketState: 'open' } })
  })

  it('rejects missing, cross-epoch, partial and fake lineage rather than guessing a project', () => {
    const { store, workItems, views } = fixture()
    const own = seedAdmission(store, { planId: 'plan-own', goal: 'Own goal' })
    const foreign = seedAdmission(store, { planId: 'plan-foreign', goal: 'Foreign goal', epoch: 'epoch-other' })
    const ownItem = register(workItems, own.planId, own.brief.goal)
    register(workItems, foreign.planId, foreign.brief.goal)
    const fake = register(workItems, 'plan-missing', 'Fake goal')
    expect(views.list({ owner: { epoch: 'epoch-current' } }).items.map(row => row.id)).toEqual([ownItem.id])
    expect(views.list({ owner: 'epoch-other' }).items).toHaveLength(1)
    expect(views.detail(fake.id, 'epoch-current')).toBeUndefined()
    expect(views.list().items).toEqual([])
  })

  it('searches only persisted identity fields and paginates deterministically', () => {
    const { store, workItems, views } = fixture()
    const first = seedAdmission(store, { planId: 'plan-search-a', goal: 'Alpha report' })
    const second = seedAdmission(store, { planId: 'plan-search-b', goal: 'Beta report' })
    const firstItem = register(workItems, first.planId, first.brief.goal)
    const secondItem = register(workItems, second.planId, second.brief.goal)
    const all = views.list({ epoch: 'epoch-current', limit: 1 })
    expect(all.items).toHaveLength(1)
    expect(all.nextCursor).toBeDefined()
    const secondPage = views.list({ epoch: 'epoch-current', cursor: all.nextCursor })
    expect(secondPage.items).toHaveLength(1)
    expect(new Set([all.items[0]!.id, secondPage.items[0]!.id])).toEqual(new Set([firstItem.id, secondItem.id]))
    expect(views.search({ epoch: 'epoch-current', q: 'beta' }).items.map(row => row.id)).toEqual([secondItem.id])
    expect(views.search({ epoch: 'epoch-current', q: 'alpha' }).items.map(row => row.id)).toEqual([firstItem.id])
  })
})
