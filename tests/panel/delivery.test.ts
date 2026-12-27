import { afterEach, describe, expect, it, vi } from 'vitest'
import { lstatSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { openStore, type Store } from '../../src/store/index.js'
import { installPanelRoutes } from '../../src/panel/routes.js'
import { bindWorkspace, WorkspaceError } from '../../src/workspace/commands.js'
import { createDeliveries, deliveryDigest, type DeliveryDispatchEvidence, type DeliveryInput } from '../../src/workspace/deliveries.js'
import type { SessionTargetBinding } from '../../src/workspace/session-actions.js'

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const cleanups: Array<() => void> = []
afterEach(() => { for (const cleanup of cleanups.splice(0).reverse()) cleanup() })
function storeFixture() {
  const parent = realpathSync(tmpdir()), root = mkdtempSync(join(parent, 'go-delivery-route-')), identity = lstatSync(root)
  cleanups.push(() => {
    const stat = lstatSync(root)
    if (dirname(root) !== parent || !basename(root).startsWith('go-delivery-route-') || realpathSync(root) !== root || !stat.isDirectory() || stat.isSymbolicLink() || stat.ino !== identity.ino || stat.dev !== identity.dev) throw new Error('unsafe delivery route cleanup')
    rmSync(root, { recursive: true })
  })
  const store = openStore({ dbPath: join(root, 'fixture.sqlite') })
  cleanups.push(() => store.close())
  return store
}
function routesFixture(ports: any) {
  const routes = new Map<string, (request: Request) => Promise<Response>>()
  installPanelRoutes({ connection: { fetch: { register(route) { routes.set(route.path, route.fetch); return () => { routes.delete(route.path) } } } } }, storeFixture(), {}, ports)
  return async (path: string, body: any, origin?: string) => {
    const response = await routes.get(`/api/superagent/${path}`)!(new Request(`http://localhost/api/superagent/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) }, body: JSON.stringify(body) }))
    return { status: response.status, ...(await response.json()) as any }
  }
}
function deliveryFixture() {
  const store = storeFixture()
  const epoch = bindWorkspace(store, 'delivery-route-fixture').current.epoch
  const state = {
    epoch,
    generation: 0,
    binding: { sessionId: 'session-delivery-target', scopeRevision: digest(['scope', 0]), factRevision: digest(['fact', 0]), project: { kind: 'project' as const, key: 'project-one' } } as SessionTargetBinding,
    calls: [] as Array<{ record: any; text: string }>,
    decision: { state: 'accepted' } as { state: 'accepted' | 'interrupted' | 'dispatch_unknown' | 'blocked'; code?: string; stopEvidence?: 'turn-aborted' | 'cancel-accepted' },
    evidence: undefined as undefined | ((record: any) => DeliveryDispatchEvidence | undefined),
  }
  const service = createDeliveries(store, {
    requireEpoch(value) { if (value !== state.epoch) throw new WorkspaceError('epoch_mismatch', 409) },
    async target(requested) {
      const generation = state.generation, binding = state.binding
      return { binding: { ...binding, project: { ...binding.project } }, fence() { if (generation !== state.generation) throw new WorkspaceError('session_action_target_changed', 409) } }
    },
    async dispatch(record, text) { state.calls.push({ record, text }); return { ...state.decision } },
    async evidence(record) { return state.evidence?.(record) as DeliveryDispatchEvidence | undefined },
  })
  const post = routesFixture({
    delivery: async (input: any) => {
      const { action, ...payload } = input
      if (action === 'prepare') return service.prepare(payload)
      if (action === 'confirm') return service.confirm(payload)
      if (action === 'dispatch') return service.dispatch(payload)
      if (action === 'cancel') return service.cancel(payload)
      return service.status(payload)
    },
  })
  const input = (patch: Partial<DeliveryInput> = {}): DeliveryInput => ({ epoch: state.epoch, requestId: randomUUID(), confirmationId: randomUUID(), operation: 'continue', text: 'Exact delivery body\n保留原字节 🧭', target: { sessionId: state.binding.sessionId, scopeRevision: state.binding.scopeRevision, factRevision: state.binding.factRevision }, images: [], ...patch })
  return { store, state, service, post, input }
}

describe('POST /delivery: one HTTP seam for pre-delivery confirmation', () => {
  it('prepares and confirms the exact human object while exposing no body, authority or delivery claim', async () => {
    const f = deliveryFixture(), input = f.input({ text: 'PRIVATE ROUTE BODY — do not echo' })
    const prepared = await f.post('delivery', { action: 'prepare', ...input })
    expect(prepared.status).toBe(200)
    expect(prepared.data).toEqual({
      version: 1, epoch: input.epoch, requestId: input.requestId, confirmationId: input.confirmationId, operation: 'continue',
      target: { ...f.state.binding, project: { kind: 'project', key: 'project-one' } }, digest: deliveryDigest(input), bodyBytes: Buffer.byteLength(input.text, 'utf8'), images: [],
      seq: 1, at: expect.any(Number), updatedAt: expect.any(Number), state: 'prepared', targetState: 'unknown', imageCapability: 'not-required',
      humanConfirmed: false, delivered: false, accepted: false, executed: false, completed: false, disposition: 'not-confirmed', durable: true,
    })
    expect(JSON.stringify(prepared.data)).not.toContain('PRIVATE ROUTE BODY')
    expect(JSON.stringify(f.store.repos.side_effect.all())).not.toContain('PRIVATE ROUTE BODY')
    expect((await f.post('delivery', { action: 'status', epoch: input.epoch, confirmationId: input.confirmationId })).data).toEqual(prepared.data)
    const confirmed = await f.post('delivery', { action: 'confirm', ...input })
    expect(confirmed.status).toBe(200)
    expect(confirmed.data).toMatchObject({ state: 'confirmed', seq: 2, humanConfirmed: true, delivered: false, accepted: false, executed: false, completed: false, disposition: 'confirmed-pending-delivery' })
    expect(await f.post('delivery', { action: 'confirm', ...input })).toEqual(confirmed)
    expect(JSON.stringify(confirmed.data)).not.toContain('PRIVATE ROUTE BODY')
    expect(f.store.repos.ticket.all()).toEqual([]); expect(f.store.repos.trigger.all()).toEqual([]); expect(f.store.repos.assignment.all()).toEqual([])
  })

  it('rejects changed content, changed binding and stale epoch after an exact confirmation', async () => {
    const f = deliveryFixture(), input = f.input()
    await f.post('delivery', { action: 'prepare', ...input }); await f.post('delivery', { action: 'confirm', ...input })
    const changed = await f.post('delivery', { action: 'confirm', ...input, text: 'Changed by another tab' })
    expect(changed.status).toBe(409); expect(changed.code).toBe('delivery_confirmation_changed')
    const rebound = await f.post('delivery', { action: 'confirm', ...input, target: { ...input.target, factRevision: digest(['fact', 9]) } })
    expect(rebound.status).toBe(409); expect(rebound.code).toBe('delivery_confirmation_changed')
    f.state.epoch = 'delivery-next-epoch'
    const stale = await f.post('delivery', { action: 'status', epoch: input.epoch, confirmationId: input.confirmationId })
    expect(stale.status).toBe(409); expect(stale.code).toBe('epoch_mismatch')
    expect((await f.post('delivery', { action: 'prepare', ...f.input(), epoch: input.epoch })).status).toBe(409)
    expect((await f.post('delivery', { action: 'prepare', ...f.input() })).status).toBe(200)
  })

  it('cancels only an unconfirmed object and keeps the canceled id terminal across HTTP', async () => {
    const f = deliveryFixture(), input = f.input()
    await f.post('delivery', { action: 'prepare', ...input })
    const canceled = await f.post('delivery', { action: 'cancel', epoch: input.epoch, confirmationId: input.confirmationId })
    expect(canceled.status).toBe(200); expect(canceled.data).toMatchObject({ state: 'canceled', humanConfirmed: false, delivered: false, disposition: 'canceled' })
    expect(await f.post('delivery', { action: 'cancel', epoch: input.epoch, confirmationId: input.confirmationId })).toEqual(canceled)
    const confirm = await f.post('delivery', { action: 'confirm', ...input })
    expect(confirm.status).toBe(409); expect(confirm.code).toBe('delivery_confirmation_canceled')
  })

  it('accepts only exact action shapes, exact epochs and same-origin owners', async () => {
    const f = deliveryFixture(), input = f.input(), path = 'delivery'
    expect((await f.post(path, { action: 'prepare', ...input }, 'https://foreign.invalid')).status).toBe(403)
    for (const bad of [
      {}, { action: 'prepare', epoch: input.epoch }, { action: 'activate', epoch: input.epoch },
      { action: 'prepare', ...input, text: '' }, { action: 'prepare', ...input, text: 'x'.repeat(16_385) },
      { action: 'prepare', ...input, operation: 'resume' }, { action: 'prepare', ...input, target: { ...input.target, sessionId: 'https://evil' } },
      { action: 'prepare', ...input, target: { ...input.target, scopeRevision: 'bad' } }, { action: 'prepare', ...input, actor: 'owner' },
      { action: 'prepare', ...input, approved: true }, { action: 'prepare', ...input, text: 'PRIVATE', images: 'not-array' },
      { action: 'prepare', ...input, images: [{ imageId: randomUUID(), digest: digest(['x']), seq: 1 }, { imageId: randomUUID(), digest: digest(['x']), seq: 1 }, { imageId: randomUUID(), digest: digest(['x']), seq: 1 }, { imageId: randomUUID(), digest: digest(['x']), seq: 1 }, { imageId: randomUUID(), digest: digest(['x']), seq: 1 }, { imageId: randomUUID(), digest: digest(['x']), seq: 1 }] },
      { action: 'status', epoch: input.epoch }, { action: 'status', epoch: input.epoch, confirmationId: input.confirmationId, actor: 'owner' },
      { action: 'cancel', epoch: input.epoch, confirmationId: 'https://evil' },
    ]) expect((await f.post(path, bad)).status, JSON.stringify(bad)).toBe(400)
    expect(f.store.repos.side_effect.all()).toEqual([])
    expect((await f.post(path, { action: 'prepare', ...input, requestId: 'not-a-uuid' })).status).toBe(400)
    expect((await f.post(path, { action: 'status', epoch: input.epoch, confirmationId: randomUUID() })).status).toBe(404)
    const bare = routesFixture({})
    expect((await bare('delivery', { action: 'status', epoch: input.epoch, confirmationId: input.confirmationId })).status).toBe(503)
  })

  it('omits hidden or forged fields from a misbehaving confirmation port', async () => {
    const post = routesFixture({ delivery: async () => ({ version: 1, epoch: 'epoch-one', requestId: randomUUID(), confirmationId: randomUUID(), operation: 'steer',
      target: { sessionId: 'session-target', scopeRevision: digest(['scope']), factRevision: digest(['fact']), project: { kind: 'project', key: 'project-one', path: '/hidden' }, url: 'https://hidden.invalid' },
      digest: digest(['digest']), bodyBytes: 4, images: [{ imageId: randomUUID(), digest: digest(['image']), seq: 1, path: '/hidden' }], seq: 2, at: 1, updatedAt: 2,
      state: 'confirmed', humanConfirmed: false, delivered: true, accepted: true, executed: true, completed: true, disposition: 'confirmed-pending-delivery', code: 'ok', text: 'PRIVATE TEXT', raw: 'hidden' }) })
    const result = await post('delivery', { action: 'status', epoch: 'epoch-one', confirmationId: randomUUID() })
    expect(result.status).toBe(200)
    expect(result.data).toMatchObject({ state: 'confirmed', humanConfirmed: true, delivered: false, accepted: false, executed: false, completed: false, disposition: 'confirmed-pending-delivery' })
    expect(result.data.target).toEqual({ sessionId: 'session-target', scopeRevision: digest(['scope']), factRevision: digest(['fact']), project: { kind: 'project', key: 'project-one' } })
    expect(result.data.images).toEqual([{ imageId: expect.any(String), digest: digest(['image']), seq: 1 }])
    expect(JSON.stringify(result.data)).not.toContain('hidden')
    expect(JSON.stringify(result.data)).not.toContain('PRIVATE TEXT')
    expect(JSON.stringify(result.data)).not.toContain('raw')
  })

  it('passes only an exact visual-capability hint through the confirmation route', async () => {
    const base = { version: 1, epoch: 'epoch-one', requestId: randomUUID(), confirmationId: randomUUID(), operation: 'continue',
      target: { sessionId: 'session-target', scopeRevision: digest(['scope']), factRevision: digest(['fact']), project: { kind: 'project', key: 'project-one' } },
      digest: digest(['digest']), bodyBytes: 4, images: [{ imageId: randomUUID(), digest: digest(['image']), seq: 1 }], seq: 1, at: 1, updatedAt: 1,
      state: 'prepared', humanConfirmed: false, delivered: false, accepted: false, executed: false, completed: false, disposition: 'not-confirmed', durable: true, targetState: 'cold' }
    for (const [value, expected] of [['supported', 'supported'], ['unsupported', 'unsupported'], ['unknown', 'unknown'], ['forged', undefined]] as const) {
      const post = routesFixture({ delivery: async () => ({ ...base, imageCapability: value }) })
      const result = await post('delivery', { action: 'status', epoch: 'epoch-one', confirmationId: randomUUID() })
      expect(result.status).toBe(200); expect(result.data.imageCapability).toBe(expected); expect(result.data.targetState).toBe('cold')
    }
  })

  it('delegates exact epoch and binding checks without retry, keeping errors fixed', async () => {
    const store = storeFixture(), epoch = bindWorkspace(store, 'delivery-err-fixture').current.epoch
    const delivery = vi.fn(async (_input: any) => { throw new WorkspaceError('delivery_target_changed', 409) })
    const post = routesFixture({ delivery })
    const input = { epoch, requestId: randomUUID(), confirmationId: randomUUID(), operation: 'continue', text: 'Exact', target: { sessionId: 'session-target', scopeRevision: digest(['s']), factRevision: digest(['f']) }, images: [] }
    const result = await post('delivery', { action: 'prepare', ...input })
    expect(result.status).toBe(409); expect(result.code).toBe('delivery_target_changed'); expect(result.message).toBe('Workspace request could not be completed')
    expect(delivery).toHaveBeenCalledExactlyOnceWith({ action: 'prepare', ...input, images: [] })
    expect(delivery.mock.calls[0]![0]).toMatchObject({ epoch })
  })
})


describe('POST /delivery action=dispatch: one confirmed live control call over the same HTTP seam', () => {
  it('returns no dispatch receipt for an unfenced original request and never calls Host dispatch', async () => {
    const f = deliveryFixture(), input = f.input(), { epoch, requestId, confirmationId } = input
    const query = { action: 'status', epoch, requestId, confirmationId }
    await f.post('delivery', { action: 'prepare', ...input }); await f.post('delivery', { action: 'confirm', ...input })
    const rows = f.store.repos.side_effect.all()
    expect(await f.post('delivery', query)).toMatchObject({ status: 404, code: 'delivery_dispatch_not_found' })
    expect(await f.post('delivery', { ...query, requestId: randomUUID() })).toMatchObject({ status: 409, code: 'delivery_request_conflict' })
    expect(await f.post('delivery', { ...query, requestId: null })).toMatchObject({ status: 400, code: 'invalid_input' })
    expect(await f.post('delivery', { ...query, text: input.text, images: input.images })).toMatchObject({ status: 400, code: 'invalid_input' })
    expect((await f.post('delivery', { action: 'status', epoch, confirmationId })).data).toMatchObject({ state: 'confirmed', delivered: false })
    expect(f.store.repos.side_effect.all()).toEqual(rows)
    expect(f.state.calls).toEqual([])
  })

  it('reports only accepted/dispatch_unknown/blocked target evidence, never body text or completion', async () => {
    const f = deliveryFixture(), input = f.input({ text: 'PRIVATE DISPATCH BODY — exact' })
    await f.post('delivery', { action: 'prepare', ...input }); await f.post('delivery', { action: 'confirm', ...input })
    const dispatched = await f.post('delivery', { action: 'dispatch', ...input })
    expect(dispatched.status).toBe(200)
    expect(dispatched.data).toMatchObject({ version: 1, epoch: input.epoch, requestId: input.requestId, confirmationId: input.confirmationId, operation: 'continue',
      digest: deliveryDigest(input), bodyBytes: Buffer.byteLength(input.text, 'utf8'), images: [], state: 'accepted', durable: true, humanConfirmed: true,
      delivered: true, accepted: true, executed: null, completed: null, disposition: 'target-durable-receipt' })
    expect(dispatched.data.dispatchId).toMatch(/^[0-9a-f-]{36}$/i); expect(dispatched.data.messageId).toBe(`go:${dispatched.data.dispatchId}`)
    expect(f.state.calls).toHaveLength(1); expect(f.state.calls[0]).toMatchObject({ text: input.text, record: { state: 'dispatching', operation: 'continue' } })
    expect(JSON.stringify(dispatched.data)).not.toContain('PRIVATE DISPATCH BODY')
    expect(JSON.stringify(f.store.repos.side_effect.all())).not.toContain('PRIVATE DISPATCH BODY')
    expect(await f.post('delivery', { action: 'dispatch', ...input })).toEqual(dispatched)
    expect(f.state.calls).toHaveLength(1)
  })

  it('returns dispatch_unknown and blocked as honest terminal states without retrying', async () => {
    const f = deliveryFixture(), input = f.input()
    await f.post('delivery', { action: 'prepare', ...input }); await f.post('delivery', { action: 'confirm', ...input })
    f.state.decision = { state: 'blocked', code: 'delivery_target_cold' }
    const blocked = await f.post('delivery', { action: 'dispatch', ...input })
    expect(blocked.status).toBe(200)
    expect(blocked.data).toMatchObject({ state: 'blocked', accepted: false, delivered: false, executed: false, completed: false, disposition: 'not-dispatched', code: 'delivery_target_cold' })
    expect(f.state.calls).toHaveLength(1)
    const second = deliveryFixture(), other = second.input()
    await second.post('delivery', { action: 'prepare', ...other }); await second.post('delivery', { action: 'confirm', ...other })
    second.state.decision = { state: 'dispatch_unknown' }
    const unknown = await second.post('delivery', { action: 'dispatch', ...other })
    expect(unknown.status).toBe(200)
    expect(unknown.data).toMatchObject({ state: 'dispatch_unknown', accepted: false, delivered: false, executed: null, completed: null, disposition: 'reconcile-only', code: 'delivery_dispatch_unknown' })
    const query = { action: 'status', epoch: other.epoch, requestId: other.requestId, confirmationId: other.confirmationId }
    expect(await second.post('delivery', query)).toEqual(unknown)
    second.state.evidence = record => ({ dispatchId: record.dispatchId, confirmationId: record.confirmationId, sessionId: record.target.sessionId, digest: record.digest, messageId: record.messageId, durable: true, accepted: true })
    const accepted = await second.post('delivery', query)
    expect(accepted.status).toBe(200)
    expect(accepted.data).toMatchObject({ requestId: other.requestId, confirmationId: other.confirmationId, dispatchId: unknown.data.dispatchId,
      messageId: unknown.data.messageId, state: 'accepted', accepted: true, completed: null, executed: null, seq: 3 })
    expect(second.state.calls).toHaveLength(1)
  })

  it('rejects unconfirmed or changed dispatch content, forged shapes and foreign origins without a Host call', async () => {
    const f = deliveryFixture(), input = f.input(), path = 'delivery'
    await f.post('delivery', { action: 'prepare', ...input })
    expect((await f.post(path, { action: 'dispatch', ...input })).status).toBe(409)
    await f.post('delivery', { action: 'confirm', ...input })
    // Shape-valid but no longer matching the confirmed digest: fixed 409, never a dispatch.
    for (const changed of [
      { action: 'dispatch', ...input, text: 'Changed body' }, { action: 'dispatch', ...input, target: { ...input.target, factRevision: digest(['f', 9]) } },
      { action: 'dispatch', ...input, operation: 'steer' },
    ]) expect((await f.post(path, changed)).status, JSON.stringify(changed)).toBe(409)
    for (const bad of [
      { action: 'dispatch', ...input, operation: 'resume' }, { action: 'dispatch', ...input, actor: 'owner' }, { action: 'dispatch', ...input, approved: true },
      { action: 'dispatch', ...input, text: 'x'.repeat(16_385) }, { action: 'dispatch', epoch: input.epoch },
    ]) expect((await f.post(path, bad)).status, JSON.stringify(bad)).toBe(400)
    expect((await f.post(path, { action: 'dispatch', ...input }, 'https://foreign.invalid')).status).toBe(403)
    expect(f.state.calls).toEqual([])
    f.state.epoch = 'delivery-next-epoch'
    expect((await f.post(path, { action: 'dispatch', ...input })).status).toBe(409)
    expect(f.state.calls).toEqual([])
  })

  it('drops hidden fields and refuses a forged dispatch receipt from a misbehaving port', async () => {
    const store = storeFixture(), epoch = bindWorkspace(store, 'delivery-forged-fixture').current.epoch
    const dispatchId = randomUUID(), digestValue = digest(['d'])
    const input = { epoch, requestId: randomUUID(), confirmationId: randomUUID(), operation: 'steer', text: 'Exact', target: { sessionId: 'session-target', scopeRevision: digest(['s']), factRevision: digest(['f']) }, images: [] }
    const query = { action: 'status', epoch, requestId: input.requestId, confirmationId: input.confirmationId }
    const base = () => ({ version: 1, epoch: input.epoch, dispatchId, messageId: `go:${dispatchId}`, confirmationId: input.confirmationId, requestId: input.requestId, operation: input.operation,
      target: { sessionId: 'session-target', scopeRevision: digest(['s']), factRevision: digest(['f']), project: { kind: 'project', key: 'p' } },
      digest: digestValue, bodyBytes: 3, images: [], seq: 2, at: 1, updatedAt: 2, state: 'accepted', durable: true, humanConfirmed: true,
      delivered: true, accepted: true, interrupted: false, executed: null, completed: null, disposition: 'target-durable-receipt', woke: false })
    const post = routesFixture({ delivery: async () => ({ ...base(),
      target: { sessionId: 'session-target', scopeRevision: digest(['s']), factRevision: digest(['f']), project: { kind: 'project', key: 'p', path: '/hidden' }, url: 'https://hidden.invalid' },
      executed: true, completed: true, code: 'ok', text: 'PRIVATE TEXT', raw: 'hidden' }) })
    const result = await post('delivery', { action: 'dispatch', ...input })
    expect(result.status).toBe(200)
    expect(result.data).toMatchObject({ state: 'accepted', accepted: true, executed: null, completed: null, disposition: 'target-durable-receipt', delivered: true })
    expect(result.data.target).toEqual({ sessionId: 'session-target', scopeRevision: digest(['s']), factRevision: digest(['f']), project: { kind: 'project', key: 'p' } })
    expect(JSON.stringify(result.data)).not.toContain('PRIVATE TEXT'); expect(JSON.stringify(result.data)).not.toContain('hidden')
    expect(await post('delivery', query)).toEqual(result)
    for (const forged of [
      { state: 'dispatching' }, { state: 'accepted', accepted: false }, { state: 'accepted', dispatchId: 'https://evil' }, { state: 'accepted', messageId: 'go:not-the-id' },
      { state: 'accepted', confirmationId: randomUUID() }, { state: 'accepted', requestId: randomUUID() }, { state: 'accepted', epoch: 'other-epoch' }, { state: 'accepted', delivered: false },
    ]) {
      const port = routesFixture({ delivery: async () => Object.assign({}, base(), forged) })
      expect((await port('delivery', { action: 'dispatch', ...input })).status, JSON.stringify(forged)).toBe(503)
      expect((await port('delivery', query)).status, JSON.stringify(forged)).toBe(503)
    }
  })
describe('POST /delivery operation=stop: real interruption receipt over the same HTTP seam', () => {
  const stopInput = (f: ReturnType<typeof deliveryFixture>, patch: any = {}) =>
    f.input({ operation: 'stop', text: '', images: [], ...patch })

  it('prepares an empty reason, confirms, dispatches once and projects interrupted without a message id', async () => {
    const f = deliveryFixture(), input = stopInput(f, { text: 'Owner stops this exact conversation' })
    const prepared = await f.post('delivery', { action: 'prepare', ...input })
    expect(prepared.status).toBe(200)
    expect(prepared.data).toMatchObject({ version: 1, operation: 'stop', state: 'prepared', bodyBytes: Buffer.byteLength(input.text, 'utf8'), images: [],
      humanConfirmed: false, delivered: false, accepted: false, executed: false, completed: false, disposition: 'not-confirmed', durable: true })
    expect(JSON.stringify(prepared.data)).not.toContain('Owner stops this exact conversation')
    expect((await f.post('delivery', { action: 'confirm', ...input })).data).toMatchObject({ state: 'confirmed', humanConfirmed: true, delivered: false, accepted: false })
    f.state.decision = { state: 'interrupted', stopEvidence: 'turn-aborted' }
    const dispatched = await f.post('delivery', { action: 'dispatch', ...input })
    expect(dispatched.status).toBe(200)
    expect(dispatched.data).toMatchObject({ version: 1, epoch: input.epoch, requestId: input.requestId, confirmationId: input.confirmationId, operation: 'stop',
      state: 'interrupted', durable: true, humanConfirmed: true, delivered: false, accepted: false, interrupted: true, executed: null, completed: null,
      disposition: 'stop-interrupted', stopEvidence: 'turn-aborted' })
    expect(dispatched.data.messageId).toBeUndefined()
    expect(f.state.calls).toHaveLength(1); expect(f.state.calls[0]).toMatchObject({ text: 'Owner stops this exact conversation', record: { operation: 'stop', state: 'dispatching' } })
    expect(await f.post('delivery', { action: 'dispatch', ...input })).toEqual(dispatched)
    expect(f.state.calls).toHaveLength(1)
    // The stop reason never persists as a body.
    expect(JSON.stringify(f.store.repos.side_effect.all())).not.toContain('Owner stops this exact conversation')
  })

  it('rejects malformed stop shapes and forged interruption receipts without a Host call', async () => {
    const f = deliveryFixture(), input = stopInput(f), path = 'delivery'
    for (const bad of [
      { action: 'prepare', ...input, images: [{ imageId: randomUUID(), digest: digest(['x']), seq: 1 }] },
      { action: 'prepare', ...input, text: 'x'.repeat(2001) },
      { action: 'prepare', ...input, operation: 'resume' },
      { action: 'prepare', ...input, actor: 'owner' },
    ]) expect((await f.post(path, bad)).status, JSON.stringify(bad)).toBe(400)
    await f.post(path, { action: 'prepare', ...input }); await f.post(path, { action: 'confirm', ...input })
    expect((await f.post(path, { action: 'dispatch', ...input })).status).toBe(200)
    expect(f.state.calls).toHaveLength(1)
    // A stop receipt with broken evidence is refused by the route projection.
    const forged = (extra: any) => routesFixture({ delivery: async () => ({ version: 1, epoch: input.epoch, requestId: input.requestId, confirmationId: input.confirmationId,
      dispatchId: randomUUID(), operation: 'stop', target: { sessionId: 'session-delivery-target', scopeRevision: digest(['scope', 0]), factRevision: digest(['fact', 0]), project: { kind: 'project', key: 'project-one' } },
      digest: digest(['d']), bodyBytes: 0, images: [], seq: 2, at: 1, updatedAt: 2, state: 'interrupted', durable: true, humanConfirmed: true,
      delivered: false, accepted: false, interrupted: true, executed: null, completed: null, disposition: 'stop-interrupted', stopEvidence: 'turn-aborted', woke: false, ...extra }) })
    for (const extra of [
      { state: 'accepted', accepted: true, delivered: true, interrupted: false, stopEvidence: undefined },
      { messageId: 'go:00000000-0000-4000-8000-000000000000' },
      { stopEvidence: undefined },
      { interrupted: false },
    ]) {
      const post = forged(extra)
      const response = await post('delivery', { action: 'dispatch', ...input })
      expect(response.status, JSON.stringify(extra)).toBe(503)
    }
    // A malformed optional code is dropped, not trusted or echoed.
    const dropped = await forged({ code: 'x'.repeat(120) })('delivery', { action: 'dispatch', ...input })
    expect(dropped.status).toBe(200); expect(dropped.data.code).toBeUndefined()
  })

  it('keeps a stop blocked and unknown honest at the HTTP seam', async () => {
    const cold = deliveryFixture(), coldInput = stopInput(cold)
    await cold.post('delivery', { action: 'prepare', ...coldInput }); await cold.post('delivery', { action: 'confirm', ...coldInput })
    cold.state.decision = { state: 'blocked', code: 'delivery_target_cold' }
    const blocked = await cold.post('delivery', { action: 'dispatch', ...coldInput })
    expect(blocked.data).toMatchObject({ state: 'blocked', code: 'delivery_target_cold', accepted: false, interrupted: false, disposition: 'not-dispatched' })
    expect(cold.state.calls).toHaveLength(1)
    expect(await cold.post('delivery', { action: 'dispatch', ...coldInput })).toEqual(blocked)
    expect(cold.state.calls).toHaveLength(1)
    const lost = deliveryFixture(), lostInput = stopInput(lost)
    await lost.post('delivery', { action: 'prepare', ...lostInput }); await lost.post('delivery', { action: 'confirm', ...lostInput })
    lost.state.decision = { state: 'dispatch_unknown' }
    const unknown = await lost.post('delivery', { action: 'dispatch', ...lostInput })
    expect(unknown.data).toMatchObject({ state: 'dispatch_unknown', accepted: false, interrupted: false, executed: null, completed: null, disposition: 'reconcile-only' })
    expect(unknown.data.messageId).toBeUndefined()
    const query = { action: 'status', epoch: lostInput.epoch, requestId: lostInput.requestId, confirmationId: lostInput.confirmationId }
    expect(await lost.post('delivery', query)).toEqual(unknown)
    lost.state.evidence = record => ({ dispatchId: record.dispatchId, confirmationId: record.confirmationId, sessionId: record.target.sessionId, digest: record.digest, durable: true, interrupted: true, stopEvidence: 'cancel-accepted' })
    const stopped = await lost.post('delivery', query)
    expect(stopped.status).toBe(200)
    expect(stopped.data).toMatchObject({ dispatchId: unknown.data.dispatchId, operation: 'stop', state: 'interrupted', stopEvidence: 'cancel-accepted', accepted: false, completed: null, woke: false, seq: 3 })
    expect(stopped.data.messageId).toBeUndefined()
    expect(lost.state.calls).toHaveLength(1)
  })
})

})

describe('cold wake evidence over the HTTP seam', () => {
  const dispatchBody = () => {
    const store = storeFixture(), epoch = bindWorkspace(store, 'delivery-wake-route').current.epoch
    const dispatchId = randomUUID(), wakeId = randomUUID(), digestValue = digest(['d'])
    const input = { epoch, requestId: randomUUID(), confirmationId: randomUUID(), operation: 'continue' as const, text: 'Exact wake body', target: { sessionId: 'session-target', scopeRevision: digest(['s']), factRevision: digest(['f']) }, images: [] }
    const wake = { version: 1, wakeId, sessionId: 'session-target', from: 'cold', to: 'live', agentPreset: 'dsh-preset-original', model: { provider: 'fake-provider', model: 'fake-model', reasoningEffort: 'medium' } }
    const receipt = (extra: any = {}) => ({ version: 1, epoch: input.epoch, dispatchId, messageId: `go:${dispatchId}`, confirmationId: input.confirmationId, requestId: input.requestId, operation: input.operation,
      target: { sessionId: 'session-target', scopeRevision: digest(['s']), factRevision: digest(['f']), project: { kind: 'project', key: 'p' } },
      digest: digestValue, bodyBytes: 3, images: [], seq: 2, at: 1, updatedAt: 2, state: 'accepted', durable: true, humanConfirmed: true,
      delivered: true, accepted: true, interrupted: false, executed: null, completed: null, disposition: 'target-durable-receipt', woke: true, wake, ...extra })
    return { store, epoch, input, wake, receipt }
  }
  it('projects exact cold→live evidence without hidden fields or a completion claim', async () => {
    const f = dispatchBody()
    const post = routesFixture({ delivery: async () => ({ ...f.receipt(), text: 'PRIVATE WAKE TEXT', raw: 'hidden', wake: { ...f.wake, path: '/hidden' } }) })
    // A wake with an extra hidden field is refused rather than partially trusted.
    expect((await post('delivery', { action: 'dispatch', ...f.input })).status).toBe(503)
    const exact = routesFixture({ delivery: async () => ({ ...f.receipt(), text: 'PRIVATE WAKE TEXT', raw: 'hidden' }) })
    const result = await exact('delivery', { action: 'dispatch', ...f.input })
    expect(result.status).toBe(200)
    expect(result.data).toMatchObject({ state: 'accepted', accepted: true, woke: true, disposition: 'target-durable-receipt',
      wake: { version: 1, wakeId: f.wake.wakeId, sessionId: 'session-target', from: 'cold', to: 'live', agentPreset: 'dsh-preset-original',
        model: { provider: 'fake-provider', model: 'fake-model', reasoningEffort: 'medium' } } })
    expect(JSON.stringify(result.data)).not.toContain('PRIVATE WAKE TEXT'); expect(JSON.stringify(result.data)).not.toContain('hidden')
    for (const forged of [
      { woke: undefined, wake: undefined },
      { woke: false },
      { wake: undefined },
      { wake: { ...f.wake, sessionId: 'other-session' } },
      { wake: { ...f.wake, from: 'live' } },
      { wake: { ...f.wake, to: 'cold' } },
      { wake: { ...f.wake, version: 2 } },
      { wake: { ...f.wake, wakeId: 'not-a-uuid' } },
      { wake: { ...f.wake, agentPreset: 'https://evil.example' } },
      { wake: { ...f.wake, model: { provider: 'p', model: 'm', extra: true } } },
      { wake: { ...f.wake, extra: true } },
      { woke: true, wake: undefined },
    ]) {
      const port = routesFixture({ delivery: async () => ({ ...f.receipt(), ...forged }) })
      expect((await port('delivery', { action: 'dispatch', ...f.input })).status, JSON.stringify(forged)).toBe(503)
    }
  })

  it('keeps a blocked wake honest and never projects a wake claim', async () => {
    const f = dispatchBody()
    const post = routesFixture({ delivery: async () => ({ ...f.receipt({ state: 'blocked', accepted: false, delivered: false, executed: false, completed: false,
      disposition: 'not-dispatched', code: 'delivery_wake_conflict', woke: false, wake: undefined }) }) })
    const result = await post('delivery', { action: 'dispatch', ...f.input })
    expect(result.status).toBe(200)
    expect(result.data).toMatchObject({ state: 'blocked', accepted: false, delivered: false, executed: false, completed: false, disposition: 'not-dispatched', code: 'delivery_wake_conflict', woke: false })
    expect(result.data.wake).toBeUndefined()
  })

  it('projects the cold liveness hint and defaults a missing hint to unknown', async () => {
    const f = dispatchBody()
    const confirmation = { version: 1, epoch: f.epoch, requestId: f.input.requestId, confirmationId: f.input.confirmationId, operation: 'continue',
      target: { ...f.input.target, project: { kind: 'project', key: 'p' } }, digest: digest(['confirm']), bodyBytes: 4, images: [], seq: 1, at: 1, updatedAt: 1,
      state: 'prepared', humanConfirmed: false, delivered: false, accepted: false, executed: false, completed: false, disposition: 'not-confirmed', durable: true, targetState: 'cold' }
    const live = routesFixture({ delivery: async () => confirmation })
    expect((await live('delivery', { action: 'status', epoch: f.epoch, confirmationId: f.input.confirmationId })).data).toMatchObject({ targetState: 'cold', state: 'prepared' })
    const missing = routesFixture({ delivery: async () => { const { targetState: _drop, ...rest } = confirmation; return rest } })
    expect((await missing('delivery', { action: 'status', epoch: f.epoch, confirmationId: f.input.confirmationId })).data).toMatchObject({ targetState: 'unknown' })
    const forged = routesFixture({ delivery: async () => ({ ...confirmation, targetState: 'warm' }) })
    expect((await forged('delivery', { action: 'status', epoch: f.epoch, confirmationId: f.input.confirmationId })).data).toMatchObject({ targetState: 'unknown' })
  })
})
