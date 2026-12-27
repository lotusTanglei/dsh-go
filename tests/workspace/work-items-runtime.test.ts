import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createWorkspaceRuntime } from '../../src/workspace/runtime.js'
import { createWorkItemService } from '../../src/workspace/work-items.js'
import { defaults, resolveConfig } from '../../src/config.js'
import { createPolicy } from '../../src/domain/policy.js'
import { openStore, type Store } from '../../src/store/index.js'
import { installPanelRoutes } from '../../src/panel/routes.js'

const cleanups: Array<() => void> = []
afterEach(() => { for (const cleanup of cleanups.splice(0).reverse()) cleanup() })

function runtimeFixture(dir = mkdtempSync(join(tmpdir(), 'work-items-runtime-'))) {
  const config = resolveConfig({ ...defaults, stateDir: dir, dbPath: '', lockPath: '', workRoot: '', sources: [] })
  const store: Store = openStore({ dbPath: config.dbPath })
  cleanups.push(() => { store.close(); rmSync(dir, { recursive: true, force: true }) })
  const policy = createPolicy({ acceptedSources: [], acceptMode: 'auto', confirm: 'always', bots: 'deny', paused: false, evalTimeoutMs: 1000, budgets: { maxWorkers: 1, maxStepsPerTicket: 5, maxTokensPerTicket: 100, maxDurationMsPerTicket: 1000, maxRetries: 0, queueLimit: 10, watchdog: { intervalMs: 100, stallMs: 1000, repeatCallThreshold: 3 } } })
  const service = createWorkItemService(store)
  const runtime = createWorkspaceRuntime(store, config, policy, {
    ctx: { agents: { get: () => undefined } },
    mainId: 'workspace-main',
    source: {} as any,
    engine: { paused: () => false },
    deliverTicket: async () => {},
    approvalsReady: () => false,
    mandateValid: () => false,
    workItems: service,
  })
  return { runtime, service, store, dir }
}

describe('workspace runtime WorkItem seam', () => {
  it('keeps query drafts out of the runtime registry', () => {
    const { runtime } = runtimeFixture()
    const draft = runtime.workItems.draft({ objective: '查询进度', intent: 'query', target: 'session-a' })
    expect(runtime.workItems.confirm(draft)).toMatchObject({ action: 'query', shouldRegister: false })
    expect(runtime.workItems.list()).toEqual([])
  })

  it('registers only after explicit confirmation through the runtime seam', () => {
    const { runtime } = runtimeFixture()
    const draft = runtime.workItems.draft({ objective: '修复标题', target: 'session-a' })
    expect(runtime.workItems.list()).toEqual([])
    const confirmation = runtime.workItems.confirm(draft, 'execute')
    const item = runtime.workItems.register(confirmation)
    expect(item).toMatchObject({ objective: '修复标题', state: 'registered' })
    expect(runtime.workItems.list()).toHaveLength(1)
  })

  it('recovers a blocked item and its original execution after close and reopen', () => {
    const { runtime, store, dir } = runtimeFixture()
    const item = runtime.workItems.register(runtime.workItems.confirm(runtime.workItems.draft({ objective: '受控执行', target: 'agent-a' }), 'execute'))!
    const blocked = runtime.workItems.execute(item.id, { state: 'blocked', code: 'capability_unavailable', requestId: 'request-blocked' })
    store.close()

    const reopened = runtimeFixture(dir).runtime.workItems
    expect(reopened.list()).toEqual([blocked])
    expect(reopened.get(item.id)).toMatchObject({
      state: 'blocked', blockedReason: 'capability_unavailable',
      executions: [expect.objectContaining({ state: 'blocked', requestId: 'request-blocked' })],
    })
    const followUp = reopened.draft({ objective: '受控执行', target: 'agent-a' })
    expect(reopened.register(reopened.confirm(followUp))).toEqual(blocked)
  })

  it('recovers an unknown item by its original request without appending another execution', () => {
    const { runtime, store, dir } = runtimeFixture()
    const item = runtime.workItems.register(runtime.workItems.confirm(runtime.workItems.draft({ objective: '不确定执行', target: 'session-a' }), 'execute'))!
    const unknown = runtime.workItems.execute(item.id, { state: 'unknown', requestId: 'request-a' })
    store.close()

    const reopened = runtimeFixture(dir).runtime.workItems
    expect(reopened.reconcile(item.id)).toEqual(unknown)
    expect(reopened.execute(item.id, { state: 'queued', requestId: 'request-b' })).toEqual(unknown)
    expect(reopened.get(item.id)?.executions).toEqual([
      expect.objectContaining({ state: 'unknown', requestId: 'request-a' }),
    ])
  })

  it('recovers recorded decisions, artifacts, and receipts without fabricating an execution', () => {
    const { runtime, store, dir } = runtimeFixture()
    const draft = runtime.workItems.draft({ objective: '检查新排版', target: 'session-a' })
    const item = runtime.workItems.register(runtime.workItems.confirm(draft))!
    const evidence = {
      decisions: [{ kind: 'review', choice: 'accept' }],
      artifacts: [{ path: '/local/report.md', source: 'session-a' }],
      receipts: [{ requestId: 'request-a', state: 'accepted' }],
    }
    runtime.workItems.recordEvidence(item.id, evidence)
    runtime.workItems.recordEvidence(item.id, { receipts: [{ requestId: 'request-b', state: 'accepted' }] })
    evidence.artifacts[0]!.path = '/local/changed.md'
    store.close()

    const reopened = runtimeFixture(dir).runtime.workItems
    reopened.recordEvidence(item.id, { receipts: [{ state: 'accepted', requestId: 'request-a' }] })
    expect(reopened.get(item.id)).toMatchObject({
      state: 'registered', executions: [],
      decisions: [{ kind: 'review', choice: 'accept' }],
      artifacts: [{ path: '/local/report.md', source: 'session-a' }],
      receipts: [{ requestId: 'request-a', state: 'accepted' }, { requestId: 'request-b', state: 'accepted' }],
    })
  })

  it('recovers pending drafts and confirmed snapshots independently of registration', () => {
    const { runtime, store, dir } = runtimeFixture()
    const pending = runtime.workItems.draft({ objective: '检查附件', state: 'awaiting-confirmation' })
    const confirmed = runtime.workItems.confirm(runtime.workItems.draft({ objective: '生成报告', plan: { steps: ['生成'] } }))
    const declined = runtime.workItems.confirm(pending, { confirmed: false })
    store.close()

    const reopened = runtimeFixture(dir).runtime.workItems
    expect(reopened.getDraft(pending.id)).toEqual(pending)
    expect(reopened.list()).toEqual([])
    expect(reopened.getConfirmation(declined.id)).toEqual(declined)
    expect(reopened.register(declined)).toBeUndefined()
    const recovered = reopened.getConfirmation(confirmed.id)!
    expect(recovered).toEqual(confirmed)
    expect(reopened.register({ ...recovered, draft: { ...recovered.draft, objective: '替换已确认目标' } })).toBeUndefined()
    const item = reopened.register(recovered)
    expect(item).toMatchObject({ objective: '生成报告', state: 'registered' })
    expect(reopened.register(recovered)).toEqual(item)
    expect(reopened.list()).toEqual([item])
  })

  it('creates one WorkItem service for the runtime lifecycle', () => {
    const { runtime, service } = runtimeFixture()
    expect(runtime.workItems).toBe(service)
  })

  it('exposes the same durable service through the optional Panel work-items seam', async () => {
    const { runtime, store } = runtimeFixture()
    const routes = new Map<string, (request: Request) => Promise<Response>>()
    const installation = installPanelRoutes({ connection: { fetch: { register(route) { routes.set(route.path, route.fetch); return () => { routes.delete(route.path) } } } } }, store, {}, {
      workItems: async (input: any = {}) => {
        if (input.action === undefined || input.action === 'list') return { items: runtime.workItems.list() }
        if (input.action === 'draft') return runtime.workItems.draft(input.draft)
        if (input.action === 'confirm') return runtime.workItems.confirm(input.draft, input.confirmationAction === undefined && input.confirmed === undefined ? undefined : { action: input.confirmationAction, confirmed: input.confirmed })
        return runtime.workItems.register(input.confirmation)
      },
    })
    const post = async (value: unknown) => {
      const handler = routes.get('/api/superagent/work-items')!
      const response = await handler(new Request('http://localhost/api/superagent/work-items', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) }))
      return { status: response.status, body: await response.json() as any }
    }
    try {
      const queryDraft = (await post({ action: 'draft', draft: { objective: '查询进度', intent: 'query', target: 'session-a' } })).body.data
      const queryConfirmation = (await post({ action: 'confirm', draft: queryDraft })).body.data
      expect(queryConfirmation).toMatchObject({ shouldRegister: false })
      expect((await post({ action: 'list' })).body.data.items).toEqual([])

      const executeDraft = (await post({ action: 'draft', draft: { objective: '修复标题', target: 'session-a' } })).body.data
      const executeConfirmation = (await post({ action: 'confirm', draft: executeDraft, confirmationAction: 'execute' })).body.data
      expect((await post({ action: 'register', confirmation: executeConfirmation })).body.data).toMatchObject({ objective: '修复标题', state: 'registered' })
      expect((await post({ action: 'list' })).body.data.items).toHaveLength(1)
    } finally {
      await installation.dispose()
    }
  })
})
