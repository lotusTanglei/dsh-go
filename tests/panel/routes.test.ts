import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openStore, type Store } from '../../src/store/index.js'
import { installPanelRoutes, type PanelContext } from '../../src/panel/routes.js'
import { approvalFingerprint } from '../../src/panel/board.js'

const dirs: string[] = []
const stores: Store[] = []
afterEach(() => { while (stores.length) stores.pop()!.close(); while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }) })
function makeStore(): Store { const dir = mkdtempSync(join(tmpdir(), 'panel-routes-')); dirs.push(dir); const store = openStore({ dbPath: join(dir, 'state.sqlite') }); stores.push(store); return store }
function setup(store: Store, ports: Record<string, unknown> = {}) {
  const routes = new Map<string, (request: Request) => Promise<Response>>()
  const context: PanelContext = { connection: { fetch: { register(route) { routes.set(route.path, route.fetch); return () => { routes.delete(route.path) } } } } }
  const installation = installPanelRoutes(context, store, { panelPageSize: 20, approvalTimeoutMs: 24 * 60 * 60 * 1000 }, ports)
  return { routes, installation }
}
async function post(routes: Map<string, (request: Request) => Promise<Response>>, path: string, value: unknown, headers?: Record<string, string>) {
  const handler = routes.get(`/api/superagent${path}`)
  if (!handler) throw new Error(`missing route ${path}`)
  const response = await handler(new Request(`http://localhost/api/superagent${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(headers ?? {}) }, body: JSON.stringify(value) }))
  return { status: response.status, body: await response.json() as Record<string, unknown> }
}

describe('panel host routes', () => {
  it('limits chat model mutations to explicit epoch-bound Go choices', async () => {
    const seen: any[] = []
    const { routes } = setup(makeStore(), { chatModels: async (input: unknown) => { seen.push(input); return { current: null } } })
    const select = { epoch: 'go-1', action: 'select', provider: 'local', model: 'v2', revision: 'a'.repeat(64) }
    for (const bad of [{ ...select, sessionId: 'foreign' }, { ...select, revision: '' }, { ...select, model: null }, { ...select, action: 'list' }]) expect((await post(routes, '/chat-model', bad)).status).toBe(400)
    expect((await post(routes, '/chat-model', select, { origin: 'https://foreign.example' })).status).toBe(403)
    expect(seen).toEqual([])
    expect((await post(routes, '/chat-model', select)).status).toBe(200)
    expect(seen).toEqual([select])
  })
  it('keeps later providers selectable without exposing private fields in large model catalogs', async () => {
    const items = Array.from({ length: 101 }, (_, i) => ({ provider: i < 100 ? 'first' : 'second', model: 'm' + i, token: 'private' }))
    const { routes } = setup(makeStore(), { chatModels: async () => ({ current: null, items }) })
    const { body } = await post(routes, '/chat-model', { action: 'list', epoch: 'go-1' })
    expect((body.data as any).items[100]).toEqual({ provider: 'second', model: 'm100' })
  })
  it('never upgrades capability facts, leaks unknown status fields or exposes precise scope in owner diagnostics', async () => {
    const store = makeStore(), privateValue = '/Users/panel-owner/private/secret-token'
    const { routes } = setup(store, { health: async () => ({ ok: true, runtime: { state: 'ready', code: privateValue }, raw: privateValue,
      host: { version: privateValue, source: 'runtime', reason: 'runtime_metadata', compatibility: 'verified', capabilities: { sessionRead: true, sessionControl: true, agent: true, approval: true, key: privateValue } },
      permissions: { state: 'approved', approved: 66 }, audit: { events: [{ body: privateValue }] }, executionBoundary: { requested: 'verified-dir', state: 'verified-dir', reason: privateValue },
      isolation: { shell: privateValue, extra: privateValue }, sources: [{ id: privateValue, kind: privateValue, message: privateValue, lastAt: privateValue }] }) })
    store.repos.audit.insert({ at: 10, actor: privateValue, thread_key: privateValue, action: privateValue, detail: { name: privateValue, outcome: 'failed', code: 'NOT_A_REAL_CODE' } })
    store.repos.audit.insert({ at: 12, actor: privateValue, thread_key: privateValue, action: 'watchdog', detail: { action: privateValue, assignmentId: privateValue, rule: privateValue, outcome: privateValue, metrics: { at: 1, steps: privateValue, lastProgressAt: privateValue } } })
    expect((await post(routes, '/health', { admin: true })).status).toBe(400)
    expect((await post(routes, '/health', {}, { origin: 'https://foreign.example' })).status).toBe(403)
    const response = await post(routes, '/health', {}), health = response.body.data as any
    expect(response.status).toBe(200)
    expect(health).toMatchObject({ host: { version: null, source: 'unavailable', compatibility: 'unverified', capabilities: { sessionRead: true, approval: false } }, permissions: { state: 'unverified', approved: 0 }, executionBoundary: { state: 'unverified' }, audit: { events: [] } })
    expect(health.watchdog.decisions[0].metrics.steps).toBeNull()
    const board = await post(routes, '/overview', {})
    expect(board.status).toBe(200)
    const rows = (board.body.data as any).activities
    expect(rows).toHaveLength(2); expect(rows[0].threadKey).toMatch(/^[0-9a-f]{16}$/); expect(rows[0].threadKey).toBe(rows[1].threadKey)
    expect(JSON.stringify([response.body, board.body])).not.toContain(privateValue)
    expect(JSON.stringify([response.body, board.body])).not.toContain('NOT_A_REAL_CODE')
  })

  it('reconciles exact persisted confirmation, dispatch and approval without payloads or mutation', async () => {
    const store = makeStore(), { routes } = setup(store)
    const requestId = '11223344-3355-4444-aaaa-1234567890ab', confirmationId = '12223344-3355-4444-aaaa-1234567890ab', dispatchId = '13223344-3355-4444-aaaa-1234567890ab'
    const target = { sessionId: 'session-private-owner', title: 'SECRET_GOAL' }
    const confirmation = { version: 1, epoch: 'workspace', target, requestId, confirmationId, operation: 'continue', digest: '1'.repeat(64), seq: 2, at: 20, updatedAt: 30, state: 'confirmed' }
    const submit = { ...confirmation, dispatchId, updatedAt: 40, state: 'accepted', messageId: 'private-message' }
    for (const [kind, detail] of [['delivery-confirmation-v1', confirmation], ['delivery-dispatch-v1', submit]] as const) store.repos.side_effect.insert({ key: `${kind.replace('-v1', ':v1:')}${confirmationId}`, kind, ticket_id: null, at: detail.at, state: 'v1:2', detail })
    store.repos.approval.insert({ id: 'approval-private', ticket_id: null, kind: 'merge-pr', summary: 'SECRET_GOAL', payload_json: { note: '/Users/sensitive/personal' }, requested_by: 'worker', state: 'pending', created_at: 70 })
    const before = store.db.prepare('SELECT total_changes() AS n').get()
    const data = (await post(routes, '/health', {})).body.data as any
    expect(data.permissions).toMatchObject({ pending: 1, approved: 0, denied: 0, state: 'unverified' })
    const [approval, sent, approved] = data.audit.events
    expect(approval).toMatchObject({ action: 'approval', state: 'pending' })
    expect(sent).toMatchObject({ action: 'delivery', state: 'accepted', source: 'delivery_journal', target: 'session', executionRef: expect.stringMatching(/^[a-f0-9]{16}$/), receiptRef: expect.stringMatching(/^[a-f0-9]{16}$/) })
    expect(approved).toMatchObject({ state: 'confirmed', requestRef: sent.requestRef, confirmationRef: sent.confirmationRef, ref: sent.ref })
    expect(approved.executionRef).toBeUndefined()
    for (const raw of [requestId, confirmationId, dispatchId, target.sessionId, target.title, 'private-message', 'approval-private', '/Users/']) expect(JSON.stringify(data)).not.toContain(raw)
    expect(store.db.prepare('SELECT total_changes() AS n').get()).toEqual(before)
  })

  it('registers all twenty-six exact POST buffered routes and uses a stable envelope', async () => {
    const store = makeStore(); const { routes } = setup(store)
    expect([...routes.keys()].sort()).toEqual(['admission', 'admission-revise', 'approval', 'approvals', 'board', 'chat-model', 'command', 'command-cancel', 'command-status', 'config-mutation', 'conversation', 'delivery', 'health', 'images', 'overview', 'session-action', 'session-decision', 'session-locate', 'session-work', 'settings', 'stage-locate', 'stage-models', 'threads', 'ticket', 'ticket-action', 'tickets', 'workspace'].map(name => `/api/superagent/${name}`))
    const result = await post(routes, '/settings', {})
    expect(result.status).toBe(200); expect(result.body).toEqual({ ok: true, data: { effective: expect.arrayContaining([expect.objectContaining({ key: 'panelPageSize', value: 20, origin: expect.any(String) })]) } })
  })

  it('rejects hostile fields/origins and never returns raw persisted payloads', async () => {
    const store = makeStore()
    store.repos.ticket.insert({ id: 'ticket-1', thread_key: 'thread-1', decision_id: 'decision-1', title: 'safe title', state: 'open', mandate_json: {}, brief_json: {}, workdir: '/private/path', created_at: 1, updated_at: 1 })
    const { routes } = setup(store)
    expect((await post(routes, '/tickets', { state: "open'; DROP TABLE ticket; --" })).body).toEqual({ ok: true, data: { items: [] } })
    expect((await post(routes, '/ticket', { id: 'ticket-1', extra: 'forbidden' })).status).toBe(400)
    expect((await post(routes, '/settings', {}, { origin: 'https://evil.invalid' })).status).toBe(403)
    const listed = await post(routes, '/tickets', {})
    expect(listed.body).toEqual({ ok: true, data: { items: [expect.objectContaining({ id: 'ticket-1', title: 'safe title', allowed: { stop: false, resume: false } })] } })
    expect(JSON.stringify(listed.body)).not.toContain('/private/path')
  })

  it('performs approval transition with reason, CAS and audit, then rejects replay', async () => {
    const store = makeStore(); store.repos.approval.insert({ id: 'approval-1', ticket_id: null, kind: 'merge-pr', summary: 'Merge change', payload_json: { repository: 'fixture', ref: 'feature', base: 'main', commit: 'abcdef1' }, requested_by: 'agent', created_at: Date.now(), state: 'pending' })
    const { routes } = setup(store)
    const first = await post(routes, '/approval', { id: 'approval-1', fingerprint: approvalFingerprint(store.repos.approval.get('approval-1')!), decision: 'approve', reason: 'Reviewed by owner', actor: 'owner' })
    expect(first.status).toBe(200); expect((first.body.data as Record<string, unknown>).state).toBe('approved')
    expect(store.repos.approval.get('approval-1')?.state).toBe('approved')
    expect(store.repos.audit.all()).toHaveLength(1)
    const replay = await post(routes, '/approval', { id: 'approval-1', fingerprint: approvalFingerprint(store.repos.approval.get('approval-1')!), decision: 'deny', reason: 'replay', actor: 'owner' })
    expect(replay.status).toBe(409)
  })

  it('checks output identity only; rejects paths, unknown fields, bad media and request-shaped overrides', async () => {
    const ref = 'output:' + 'a'.repeat(32), input = { epoch: 'epoch', id: 'item-1', ref }
    const calls: unknown[] = []
    let reply: any = { ref, type: 'text/plain', size: 4, text: 'done', path: '/private', header: 'never' }
    const { routes } = setup(makeStore(), { outputPreview: async (args: any) => { calls.push(args); return reply } })
    for (const patch of [{ path: 'a.txt' }, { epoch: '' }, { ref: '../private' }, { id: 'https://other' }, { action: 'open' }]) expect((await post(routes, '/output-preview', { ...input, ...patch })).status).toBe(400)
    expect(calls).toEqual([])
    expect((await post(routes, '/output-preview', input)).body).toEqual({ ok: true, data: { ref, text: 'done', type: 'text/plain' } })
    const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64')
    const good = { ref, size: bytes.length, type: 'image/png', image: bytes.toString('base64') }
    reply = good; expect((await post(routes, '/output-preview', input)).body).toEqual({ ok:true, data:{ ref, type:good.type, image:good.image } })
    const invalid = Buffer.from(bytes); invalid[52] = invalid[52]! ^ 1
    for (const override of [{ size: bytes.length - 1 }, {image: invalid.toString('base64')}, { image: good.image + '=' }, {image:'iVBORw0KGgo=', size:8}]) {
      reply = { ...good, ...override }
      const denied = await post(routes, '/output-preview', input)
      expect(denied.status).toBe(409); expect(JSON.stringify(denied.body)).not.toContain('iVBORw')
    }
    for (const override of [{ ref: 'other' }, { type: 'text/html' }, { size: 131073 }, { type: 'image/png', image: '<svg>' }]) {
      reply = { ref, size: 4, type: 'text/plain', text: 'done', ...override }
      expect((await post(routes, '/output-preview', input)).status).toBe(409)
    }
  })

  it('keeps owner task projections read-only and accepts only bounded epoch-scoped views', async () => {
    const calls: any[] = []
    const { routes } = setup(makeStore(), { workspace: async () => ({ epoch: 'epoch', workItems: [{ objective: 'private-excluded' }] }),
      workItemViews: async (input: any) => { calls.push(input); return input.action === 'detail' ? undefined : { items: [], total: 0 } } })
    expect(JSON.stringify((await post(routes, '/workspace', {})).body)).not.toContain('private-excluded')
    for (const input of [{}, { action: 'search', q: ' ' }, { action: 'list', owner: 'spoof' }, { action: 'detail', id: 'item', limit: 5 }, { action: 'list', limit: 101 }, { action: 'register' }]) {
      expect((await post(routes, '/work-item-views', { epoch: 'epoch', ...input })).status).toBe(400)
    }
    expect(calls).toEqual([])
    const search = { epoch: 'epoch', action: 'search', q: '手机', limit: 10 }
    expect((await post(routes, '/work-item-views', search)).body).toEqual({ ok: true, data: { items: [], total: 0 } })
    expect(calls).toEqual([search])
    expect((await post(routes, '/work-item-views', { epoch: 'epoch', action: 'detail', id: 'hidden' })).status).toBe(404)
  })

  it('exposes an exact, read-only status and refuses incomplete report fences and forged callers', async () => {
    const calls: any[] = []
    const { routes } = setup(makeStore(), { ticketReview: async (input: any) => { calls.push(input); return { canAccept: true, review: { reportRevision: 'a'.repeat(64) }, report: { password: 'private-test', summary: 'ready' } } } })
    const input = { epoch: 'epoch', ticketId: 'ticket:admission:plan-1', action: 'status' }
    const status = await post(routes, '/ticket-review', input)
    expect(status.status).toBe(200)
    expect(JSON.stringify(status.body)).not.toContain('private-test')
    expect((status.body.data as any).review.reportRevision).toBe('a'.repeat(64))
    for (const extra of [{ reason: 'approve' }, { action: 'accept' }, { action: ['status'] }, { actor: 'owner' }, { action: 'accept', reportRevision: 'bad', assignmentId: 'a' }]) {
      expect((await post(routes, '/ticket-review', { ...input, ...extra })).status).toBe(400)
    }
    const exact = { ...input, action: 'accept', assignmentId: 'worker-1', reportRevision: 'a'.repeat(64) }
    expect((await post(routes, '/ticket-review', exact, { origin: 'https://other.invalid' })).status).toBe(403)
    expect((await post(routes, '/ticket-review', exact)).status).toBe(200)
    expect(calls).toEqual([input, exact])
  })

  it('advances a linked waiting-human ticket atomically with approval', async () => {
    const store = makeStore()
    store.repos.ticket.insert({ id: 'ticket-linked', thread_key: 'thread-linked', decision_id: 'decision-1', title: 'Waiting', state: 'waiting_human', mandate_json: {}, brief_json: {}, workdir: '/private/path', created_at: 1, updated_at: 1, attention_json: { id: 'approval-1', question: 'Approve?' } })
    store.repos.approval.insert({ id: 'approval-linked', ticket_id: 'ticket-linked', kind: 'permission', summary: 'Continue', payload_json: { scope: 'ticket', operation: 'run-tests', impact: 'synthetic only' }, requested_by: 'agent', created_at: Date.now(), state: 'pending' })
    const { routes } = setup(store)
    const result = await post(routes, '/approval', { id: 'approval-linked', fingerprint: approvalFingerprint(store.repos.approval.get('approval-linked')!), decision: 'approve', reason: 'Owner approved' })
    expect(result.status).toBe(200)
    expect(store.repos.ticket.get('ticket-linked')?.state).toBe('open')
    expect(store.repos.audit.all()).toHaveLength(2)
    expect(JSON.stringify(result.body)).not.toContain('hidden')
  })

  it('does not reopen an owner review when an unrelated approval clears', async () => {
    const store = makeStore()
    store.repos.ticket.insert({ id: 'ticket-linked', thread_key: 'thread-linked', decision_id: 'decision-1', title: 'Waiting', state: 'waiting_human', mandate_json: {}, brief_json: {}, workdir: '/private/path', created_at: 1, updated_at: 1, attention_json: { id: 'approval-1', question: 'Approve?' } })
    store.repos.approval.insert({ id: 'approval-linked', ticket_id: 'ticket-linked', kind: 'permission', summary: 'Continue', payload_json: { scope: 'ticket', operation: 'run-tests', impact: 'synthetic only' }, requested_by: 'agent', created_at: Date.now(), state: 'pending' })
    store.repos.audit.insert({ actor: 'runtime', action: 'ticket.review_requested', at: 5, ticket_id: 'ticket-linked', thread_key: 'thread-linked', detail: { state: 'pending' } })
    const { routes } = setup(store)
    const result = await post(routes, '/approval', { id: 'approval-linked', fingerprint: approvalFingerprint(store.repos.approval.get('approval-linked')!), decision: 'approve', reason: 'Owner approved' })
    expect(result.status).toBe(200)
    expect(store.repos.ticket.get('ticket-linked')?.state).toBe('waiting_human')
    expect(store.repos.approval.get('approval-linked')?.state).toBe('approved')
    expect(JSON.stringify(result.body)).not.toContain('hidden')
  })

  it('expires approvals fail closed and missing ticket action ports return 503', async () => {
    const store = makeStore(); store.repos.approval.insert({ id: 'approval-old', ticket_id: null, kind: 'payment', summary: 'Old', payload_json: {}, requested_by: 'agent', created_at: 1, state: 'pending' })
    store.repos.ticket.insert({ id: 'ticket-1', thread_key: 'thread-1', decision_id: 'decision-1', title: 'Ticket', state: 'open', mandate_json: {}, brief_json: {}, workdir: '/private/path', created_at: 1, updated_at: 1 })
    const { routes } = setup(store, { approvalTimeoutMs: 5 })
    const expired = await post(routes, '/approval', { id: 'approval-old', fingerprint: approvalFingerprint(store.repos.approval.get('approval-old')!), decision: 'approve', reason: 'too late' })
    expect(expired.status).toBe(409); expect((expired.body.error as Record<string, unknown>).code).toBe('expired'); expect(store.repos.approval.get('approval-old')?.state).toBe('expired')
    const unavailable = await post(routes, '/ticket-action', { id: 'ticket-1', action: 'stop', reason: 'stop now' })
    expect(unavailable.status).toBe(503)
  })

  it('returns safe approval impact and complete ticket details without payload or credentials', async () => {
    const store = makeStore()
    store.repos.ticket.insert({ id: 'detail-ticket', thread_key: 'detail-thread', decision_id: 'decision', title: 'Details', state: 'open', mandate_json: {}, brief_json: {}, workdir: '/private/hidden', created_at: 1, updated_at: 1 })
    store.repos.approval.insert({ id: 'detail-approval', ticket_id: 'detail-ticket', kind: 'merge-pr', summary: 'Merge reviewed ref', payload_json: { branch: 'feature', token: 'hidden-secret', nested: { password: 'never-show' } }, requested_by: 'worker', created_at: Date.now(), state: 'pending' })
    const { routes } = setup(store)
    const approvals = await post(routes, '/approvals', {})
    expect((approvals.body.data as any).items[0].impact.targets).toEqual(['branch: feature'])
    expect(JSON.stringify(approvals.body)).not.toMatch(/hidden-secret|never-show|payload_json/)
    const detail = await post(routes, '/ticket', { id: 'detail-ticket' })
    expect(detail.body.data).toMatchObject({ ticket: { id: 'detail-ticket' }, assignments: [], approvals: [{ id: 'detail-approval' }], timeline: [] })
    expect(JSON.stringify(detail.body)).not.toContain('/private/hidden')
  })

  it('keeps a ticket waiting until all approvals are allowed and ignores spoofed audit actors', async () => {
    const store = makeStore()
    store.repos.ticket.insert({ id: 'multi-ticket', thread_key: 'multi-thread', decision_id: 'decision', title: 'Wait', state: 'waiting_human', mandate_json: {}, brief_json: {}, workdir: '/tmp/test', created_at: 1, updated_at: 1 })
    for (const id of ['first', 'second']) store.repos.approval.insert({ id, ticket_id: 'multi-ticket', kind: 'permission', summary: 'Check', payload_json: { scope: 'ticket', operation: 'run-tests', impact: 'synthetic only' }, requested_by: 'worker', created_at: Date.now(), state: 'pending' })
    const { routes } = setup(store)
    expect((await post(routes, '/approval', { id: 'first', fingerprint: approvalFingerprint(store.repos.approval.get('first')!), decision: 'approve', reason: 'reviewed', actor: 'impersonated-admin' })).status).toBe(200)
    expect(store.repos.ticket.get('multi-ticket')?.state).toBe('waiting_human')
    expect((await post(routes, '/approval', { id: 'second', fingerprint: approvalFingerprint(store.repos.approval.get('second')!), decision: 'deny', reason: 'not safe' })).status).toBe(200)
    expect(store.repos.ticket.get('multi-ticket')?.state).toBe('waiting_human')
    expect(store.repos.audit.all().every(row => row.actor === 'panel-owner')).toBe(true)
  })

  it('persists approval decisions across a store restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'panel-restart-')); dirs.push(dir)
    let store = openStore({ dbPath: join(dir, 'state.sqlite') }); stores.push(store)
    store.repos.approval.insert({ id: 'approval-restart', ticket_id: null, kind: 'permission', summary: 'Persist', payload_json: {}, requested_by: 'agent', created_at: Date.now(), state: 'pending' })
    const first = setup(store); await post(first.routes, '/approval', { id: 'approval-restart', fingerprint: approvalFingerprint(store.repos.approval.get('approval-restart')!), decision: 'deny', reason: 'No', actor: 'owner' }); store.close(); stores.splice(stores.indexOf(store), 1)
    store = openStore({ dbPath: join(dir, 'state.sqlite') }); stores.push(store)
    const second = setup(store); const listed = await post(second.routes, '/approvals', {})
    expect((listed.body.data as { items: Array<Record<string, unknown>> }).items[0]?.state).toBe('denied')
  })
})
