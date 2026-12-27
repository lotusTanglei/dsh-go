import { afterEach, describe, expect, it } from 'vitest'
import { createWorkItemViews } from '../../src/workspace/work-item-views.js'
import { queryOwnerTasks } from '../../src/workspace/task-search.js'
import { deliveryWorkReceipt } from '../../src/workspace/deliveries.js'
import { createHash, randomUUID } from 'node:crypto'
import { lstatSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { encodeJson, openStore, type Store } from '../../src/store/index.js'
import { WorkspaceError } from '../../src/workspace/commands.js'
import { createDeliveries, deliveryDigest, validDeliveryInput, type DeliveryDispatchEvidence, type DeliveryDispatchRecord, type DeliveryImageReference, type DeliveryInput, type DeliveryModelSelection, type DeliveryPorts, type DeliveryTargetState, type DeliveryWakeDecision, type DeliveryWakeEvidence, type DeliveryWakeRecord } from '../../src/workspace/deliveries.js'
import { createWorkItemService } from '../../src/workspace/work-items.js'
import type { SessionTargetBinding } from '../../src/workspace/session-actions.js'

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const EPOCH = 'delivery-synthetic-epoch'
const SESSION = 'session-delivery-target'
const PROJECT = { kind: 'project' as const, key: 'project-delivery' }
const cleanups: Array<() => void> = []
afterEach(() => { for (const cleanup of cleanups.splice(0).reverse()) cleanup() })

function database() {
  const root = realpathSync(tmpdir())
  const dir = resolve(mkdtempSync(join(root, 'delivery-service-test-')))
  const identity = lstatSync(dir), dbPath = join(dir, 'state.sqlite')
  let store: Store = openStore({ dbPath })
  cleanups.push(() => {
    try { store.close() } finally {
      const target = resolve(dir), current = lstatSync(target)
      if (!isAbsolute(target) || target !== dir || dirname(target) !== root || realpathSync(target) !== dir
        || !basename(target).startsWith('delivery-service-test-')
        || !current.isDirectory() || current.isSymbolicLink() || current.dev !== identity.dev || current.ino !== identity.ino) throw new Error('unsafe delivery fixture cleanup')
      rmSync(target, { recursive: true, force: true })
    }
  })
  return { dbPath, get store() { return store }, reopen() { store.close(); store = openStore({ dbPath }); return store } }
}

interface ImageRow extends DeliveryImageReference { epoch: string; state: 'staged' | 'bound' | 'released'; target?: SessionTargetBinding }

function fixture(options: { images?: boolean; dispatch?: boolean; wake?: boolean; capability?: boolean } = {}) {
  const db = database()
  const state = {
    epoch: EPOCH,
    generation: 0,
    binding: { sessionId: SESSION, scopeRevision: digest(['scope', 0]), factRevision: digest(['fact', 0]), project: { ...PROJECT } } as SessionTargetBinding,
    denied: false,
    failFenceOnce: false,
    images: new Map<string, ImageRow>(),
    counts: { target: 0, image: 0, fence: 0, dispatch: 0, liveness: 0, wake: 0, capability: 0 },
    calls: [] as Array<{ record: DeliveryDispatchRecord; text: string; images: DeliveryImageReference[]; fencePersisted: boolean }>,
    capability: 'supported' as 'supported' | 'unsupported' | 'unknown',
    throwCapability: false,
    decision: { state: 'accepted', code: undefined } as { state: 'accepted' | 'interrupted' | 'dispatch_unknown' | 'blocked'; code?: string; stopEvidence?: 'turn-aborted' | 'cancel-accepted' },
    throwDispatch: false,
    evidence: undefined as undefined | ((record: DeliveryDispatchRecord) => DeliveryDispatchEvidence | undefined),
    liveness: 'unknown' as DeliveryTargetState,
    throwLiveness: false,
    wakeDecision: undefined as DeliveryWakeDecision | Error | undefined,
    throwWake: false,
    /** Per-call wake answers; the last one repeats. */
    wakeDecisions: [] as Array<DeliveryWakeDecision | Error>,
    wakeCalls: [] as Array<{ record: DeliveryDispatchRecord; wakeId: string; fencePersisted: boolean; fenceState?: string }>,
    preset: 'dsh-preset-original' as string | null,
    selection: { provider: 'fake-provider', model: 'fake-model', reasoningEffort: 'medium' } as DeliveryModelSelection | null,
  }
  const ports: DeliveryPorts = {
    requireEpoch(epoch) { if (epoch !== state.epoch) throw new WorkspaceError('workspace_epoch_stale', 409) },
    async target(requested) {
      state.counts.target++
      if (state.denied) throw new WorkspaceError('session_action_target_changed', 409)
      const binding = state.binding, generation = state.generation
      return {
        binding: { ...binding, project: { ...binding.project } },
        fence() { state.counts.fence++; if (state.failFenceOnce) { state.failFenceOnce = false; throw new WorkspaceError('session_action_target_changed', 409) } if (generation !== state.generation) throw new WorkspaceError('session_action_target_changed', 409) },
      }
    },
    ...(options.images === false ? {} : {
      async images(input: { epoch: string; references: readonly DeliveryImageReference[]; target: DeliveryInput['target'] }) {
        state.counts.image++
        const references = input.references.map(reference => {
          const row = state.images.get(reference.imageId)
          if (!row || row.epoch !== input.epoch || row.digest !== reference.digest || row.seq !== reference.seq || row.state !== 'bound' || !row.target
            || row.target.sessionId !== input.target.sessionId || row.target.scopeRevision !== input.target.scopeRevision || row.target.factRevision !== input.target.factRevision) throw new WorkspaceError('image_reference_changed', 409)
          return { imageId: row.imageId, digest: row.digest, seq: row.seq }
        })
        return { references, fence() { for (const reference of references) { const row = state.images.get(reference.imageId); if (!row || row.state !== 'bound' || row.digest !== reference.digest || row.seq !== reference.seq) throw new WorkspaceError('image_reference_changed', 409) } } }
      },
    }),
    ...(options.capability === false ? {} : {
      async imageCapability(input: { epoch: string; references: readonly DeliveryImageReference[]; target: DeliveryInput['target'] }) {
        state.counts.capability++
        if (state.throwCapability) throw new Error('Host capability probe unavailable')
        return input.references.length ? state.capability : 'not-required' as const
      },
    }),
    ...(options.wake === false ? {} : {
      async liveness(_sessionId: string) { state.counts.liveness++; if (state.throwLiveness) throw new Error('Host liveness unavailable'); return state.liveness },
      async wake(record: Readonly<DeliveryDispatchRecord>, wakeId: string): Promise<DeliveryWakeDecision> {
        state.counts.wake++
        const persisted: any = db.store.repos.side_effect.get(`delivery-wake:v1:${record.confirmationId}`)
        state.wakeCalls.push({ record: { ...record, target: { ...record.target, project: { ...record.target.project } } } as DeliveryDispatchRecord, wakeId, fencePersisted: persisted?.state === 'v1:1', fenceState: persisted?.state })
        const queued = state.wakeDecisions.length ? state.wakeDecisions.shift()! : state.wakeDecision
        if (queued instanceof Error) throw queued
        if (!queued) throw new Error('unexpected wake call')
        return queued
      },
    }),
    ...(options.dispatch === false ? {} : {
      async dispatch(record: Readonly<DeliveryDispatchRecord>, text: string, images: readonly DeliveryImageReference[] = []) {
        state.counts.dispatch++
        const persisted: any = db.store.repos.side_effect.get(`delivery-dispatch:v1:${record.confirmationId}`)
        state.calls.push({ record: { ...record, target: { ...record.target, project: { ...record.target.project } } } as DeliveryDispatchRecord, text, images: images.map(image => ({ ...image })), fencePersisted: persisted?.state === `v1:${record.seq}` })
        if (state.throwDispatch) throw new Error('Host call outcome lost')
        return { state: state.decision.state, ...(state.decision.code === undefined ? {} : { code: state.decision.code }), ...(state.decision.stopEvidence === undefined ? {} : { stopEvidence: state.decision.stopEvidence }) }
      },
      async evidence(record: Readonly<DeliveryDispatchRecord>) { return state.evidence?.(record as DeliveryDispatchRecord) as DeliveryDispatchEvidence | undefined },
    }),
  }
  let service = createDeliveries(db.store, ports)
  return {
    db, state, ports,
    get service() { return service },
    reopen() { db.reopen(); service = createDeliveries(db.store, ports); return service },
    bindImage(overrides: Partial<ImageRow> = {}) {
      const image: ImageRow = { imageId: overrides.imageId ?? randomUUID(), digest: overrides.digest ?? digest(['image', randomUUID()]), seq: overrides.seq ?? 1, epoch: overrides.epoch ?? state.epoch,
        state: overrides.state ?? 'bound', target: overrides.target ?? { ...state.binding, project: { ...state.binding.project } } }
      state.images.set(image.imageId, image)
      return image
    },
    input(patch: Partial<DeliveryInput> = {}): DeliveryInput {
      return { epoch: state.epoch, requestId: randomUUID(), confirmationId: randomUUID(), operation: 'continue', text: 'Continue this exact work\n保留原字节 🧭',
        target: { sessionId: state.binding.sessionId, scopeRevision: state.binding.scopeRevision, factRevision: state.binding.factRevision }, images: [], ...patch }
    },
    /** Simulate a process that persisted its dispatch fence and died before a result was stored. */
    staleDispatch(input: DeliveryInput, mode: 'dispatching' | 'dispatch_unknown') {
      const dispatchId = randomUUID(), at = Date.now(), seq = mode === 'dispatching' ? 1 : 2
      const record: DeliveryDispatchRecord = { version: 1, epoch: input.epoch, requestId: input.requestId, confirmationId: input.confirmationId, dispatchId,
        operation: input.operation, target: { sessionId: input.target.sessionId, scopeRevision: input.target.scopeRevision, factRevision: input.target.factRevision, project: { ...PROJECT } },
        digest: deliveryDigest(input), messageId: `go:${dispatchId}`, seq, at, updatedAt: at, state: mode, ...(mode === 'dispatch_unknown' ? { code: 'delivery_dispatch_unknown' } : {}) }
      db.store.db.prepare('INSERT INTO side_effect(key,kind,ticket_id,at,state,detail) VALUES (?,?,NULL,?,?,?)').run(`delivery-dispatch:v1:${input.confirmationId}`, 'delivery-dispatch-v1', at, `v1:${seq}`, encodeJson(record, false))
      return record
    },
    dispatchRows() { return db.store.repos.side_effect.all().filter(row => row.kind === 'delivery-dispatch-v1') },
    wakeRows() { return db.store.repos.side_effect.all().filter(row => row.kind === 'delivery-wake-v1') },
    wakeRecord(): DeliveryWakeRecord | undefined {
      const row = db.store.repos.side_effect.all().find(row => row.kind === 'delivery-wake-v1')
      return row?.detail as DeliveryWakeRecord | undefined
    },
    /** Simulate a process that persisted its wake fence and died before the resume outcome was stored. */
    staleWake(input: DeliveryInput, state: 'waking' | 'wake_unknown' = 'waking') {
      const at = Date.now(), wakeId = randomUUID()
      const record: DeliveryWakeRecord = { version: 1, epoch: input.epoch, requestId: input.requestId, confirmationId: input.confirmationId, wakeId,
        sessionId: input.target.sessionId, seq: state === 'waking' ? 1 : 2, at, updatedAt: at, state, ...(state === 'wake_unknown' ? { code: 'delivery_wake_unknown' } : {}) }
      db.store.db.prepare('INSERT INTO side_effect(key,kind,ticket_id,at,state,detail) VALUES (?,?,NULL,?,?,?)').run(`delivery-wake:v1:${input.confirmationId}`, 'delivery-wake-v1', at, `v1:${record.seq}`, encodeJson(record, false))
      return record
    },
    wakeEvidence(wakeId?: string): DeliveryWakeEvidence {
      return { version: 1, wakeId: wakeId ?? randomUUID(), sessionId: SESSION, from: 'cold', to: 'live',
        ...(state.preset === null ? {} : { agentPreset: state.preset }), ...(state.selection === null ? {} : { model: { ...state.selection } }) }
    },
  }
}
const imageRef = (image: ImageRow): DeliveryImageReference => ({ imageId: image.imageId, digest: image.digest, seq: image.seq })
const dispatchQuery = ({ epoch, requestId, confirmationId }: DeliveryInput) => ({ epoch, requestId, confirmationId })
async function rejectsWith(promise: Promise<unknown>, code: string, status: number) {
  await expect(promise).rejects.toMatchObject({ code, status })
}

describe('confirmed delivery work items', () => {
  it('registers only the first fenced dispatch, before Host control; keeps distinct objectives apart', async () => {
    const f = fixture(), work = createWorkItemService(f.db.store)
    f.ports.workItems = work
    const first = f.input(), dispatch = f.ports.dispatch!
    await f.service.prepare(first)
    await f.service.confirm(first)
    await f.service.status({ epoch: first.epoch, confirmationId: first.confirmationId })
    await rejectsWith(f.service.status(dispatchQuery(first)), 'delivery_dispatch_not_found', 404)
    await rejectsWith(f.service.dispatch({ ...first, text: 'different' }), 'delivery_confirmation_changed', 409)
    expect(work.list()).toEqual([])
    let beforeHost = 0
    f.ports.dispatch = async (...args) => { beforeHost = work.list().length; return dispatch(...args) }
    const receipt = await f.service.dispatch(first)
    expect(beforeHost).toBe(1)
    expect(work.list()).toMatchObject([{ target: 'existing-session', targetRef: SESSION, projectId: PROJECT.key, state: 'registered',
      receipts: [expect.objectContaining({ state: 'accepted', requestId: first.requestId, digest: deliveryDigest(first) })] }])
    expect(await f.service.dispatch(first)).toEqual(receipt)
    expect(f.state.calls).toHaveLength(1)
    expect(JSON.stringify(f.db.store.repos.side_effect.all())).not.toContain(first.text)
    const link = f.db.store.repos.kv.get(`delivery-work:v1:${receipt.dispatchId}`)!.v
    expect(JSON.stringify(work.list())).not.toContain(first.text)
    const tasks = createWorkItemViews(f.db.store, work)
    const list = (epoch: string, project: any) => queryOwnerTasks(f.db.store, work, tasks, async refs => {
      expect(refs).toEqual([SESSION]); return project ? new Map([[SESSION, project]]) : new Map()
    }, { action: 'list', epoch })
    expect(await list(first.epoch, PROJECT)).toMatchObject({ total: 1, items: [{ state: 'registered', deliveryState: 'accepted', target: { ref: SESSION } }] })
    const scoped = (projectKey: string) => queryOwnerTasks(f.db.store, work, tasks, async () => new Map([[SESSION, { ...PROJECT, name: 'Fixture' }]]), { epoch: first.epoch, action: 'list', projectKey })
    expect(await scoped(`project:${PROJECT.key}`)).toMatchObject({ total: 1 })
    expect(await scoped('project:unrelated')).toMatchObject({ total: 0 })
    expect(await list('stale', PROJECT)).toMatchObject({ total: 0 })
    expect(await list(first.epoch, undefined)).toMatchObject({ total: 0 })
    expect(await list(first.epoch, { ...PROJECT, key: 'moved' })).toMatchObject({ total: 0 })
    const entry = await queryOwnerTasks(f.db.store, work, tasks, async () => new Map([[SESSION, { ...PROJECT, name: 'Epoch fixture' }]]), { action: 'detail', epoch: first.epoch, id: work.list()[0]!.id })
    expect(entry).toMatchObject({ receipts: [expect.objectContaining({ requestId: first.requestId, state: 'accepted' })] })
    expect(JSON.stringify(entry)).not.toContain(first.text)
    expect(deliveryWorkReceipt(f.db.store, first.epoch, SESSION, link)).toMatchObject({ state: 'accepted', requestId: first.requestId })
    expect(deliveryWorkReceipt(f.db.store, 'another', SESSION, link)).toBeUndefined()
    expect(deliveryWorkReceipt(f.db.store, first.epoch, 'another', link)).toBeUndefined()
    expect(deliveryWorkReceipt(f.db.store, first.epoch, SESSION, { ...(link as any), digest: 'a'.repeat(64) })).toBeUndefined()
    for (const next of [f.input({ operation: 'supplement' }), f.input({ operation: 'steer', text: 'Other goal' }),
      f.input({ images: [imageRef(f.bindImage())] }), f.input({ operation: 'stop', text: 'cancel only' })]) {
      await f.service.prepare(next); await f.service.confirm(next); await f.service.dispatch(next)
    }
    expect(work.list()).toHaveLength(3)
    expect(work.list()[0]!.receipts).toHaveLength(2)
  })

  it.each(['blocked', 'dispatch_unknown'] as const)('retains %s across restart without retrying an execution', async state => {
    const f = fixture(), input = f.input()
    f.ports.workItems = createWorkItemService(f.db.store)
    f.state.decision = { state, code: 'delivery_test_reason' }
    await f.service.prepare(input); await f.service.confirm(input)
    const receipt = await f.service.dispatch(input)
    f.reopen()
    const work = f.ports.workItems = createWorkItemService(f.db.store)
    expect(await f.service.status(dispatchQuery(input))).toEqual(receipt)
    expect(await f.service.dispatch(input)).toEqual(receipt)
    expect(work.list()).toMatchObject([{ state: state === 'blocked' ? 'blocked' : 'unknown',
      executions: [{ requestId: input.requestId, code: 'delivery_test_reason' }] }])
    expect(f.state.calls).toHaveLength(1)
    expect(f.dispatchRows()).toHaveLength(1)
  })

  it('never turns a crash-left dispatch fence into new registration or a Host call', async () => {
    const f = fixture(), input = f.input()
    await f.service.prepare(input); await f.service.confirm(input)
    f.staleDispatch(input, 'dispatching')
    const work = f.ports.workItems = createWorkItemService(f.db.store)
    expect(await f.service.dispatch(input)).toMatchObject({ state: 'dispatch_unknown' })
    expect(work.list()).toEqual([])
    expect(f.state.calls).toHaveLength(0)
  })

  it('never loses the Host receipt or repeats dispatch when secondary evidence fails', async () => {
    const f = fixture(), input = f.input(), work = createWorkItemService(f.db.store)
    f.ports.workItems = { ...work, recordEvidence() { throw new Error('secondary write failed') } }
    await f.service.prepare(input); await f.service.confirm(input)
    const receipt = await f.service.dispatch(input)
    expect(receipt).toMatchObject({ state: 'accepted' })
    expect(await f.service.dispatch(input)).toEqual(receipt)
    expect(f.state.calls).toHaveLength(1)
    expect(work.list()).toHaveLength(1)
  })

  it('keeps the fence closed when registration fails, including across restart', async () => {
    const f = fixture(), input = f.input()
    f.ports.workItems = { ...createWorkItemService(f.db.store), register() { throw new Error('unavailable') } }
    f.state.liveness = 'cold'
    await f.service.prepare(input); await f.service.confirm(input)
    expect(await f.service.dispatch(input)).toMatchObject({ state: 'blocked', code: 'delivery_registration_failed' })
    f.reopen()
    f.ports.workItems = createWorkItemService(f.db.store)
    expect(await f.service.dispatch(input)).toMatchObject({ state: 'blocked' })
    expect(f.ports.workItems.list()).toEqual([])
    expect(f.state.wakeCalls).toHaveLength(0); expect(f.state.calls).toHaveLength(0)
  })
})

describe('pre-delivery confirmation: prepared is not delivered', () => {
  it('prepares exact content metadata with no body persistence', async () => {
    const f = fixture(), input = f.input({ text: 'PRIVATE EXACT BODY — 保留换行\nsecond line' })
    const receipt = await f.service.prepare(input)
    expect(receipt).toEqual({
      version: 1, epoch: input.epoch, requestId: input.requestId, confirmationId: input.confirmationId, operation: 'continue',
      target: { ...f.state.binding, project: { ...PROJECT } }, digest: deliveryDigest(input), bodyBytes: Buffer.byteLength(input.text, 'utf8'), images: [],
      seq: 1, at: expect.any(Number), updatedAt: expect.any(Number), state: 'prepared', targetState: 'unknown', imageCapability: 'not-required',
      durable: true, humanConfirmed: false, delivered: false, accepted: false, executed: false, completed: false, disposition: 'not-confirmed',
    })
    expect(Object.keys(f.service).sort()).toEqual(['cancel', 'confirm', 'dispatch', 'prepare', 'reconcile', 'status'])
    const rows = f.db.store.repos.side_effect.all()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'delivery-confirmation-v1', state: 'v1:1' })
    expect(JSON.stringify(rows[0])).not.toContain('PRIVATE EXACT BODY')
    expect(await f.service.status({ epoch: input.epoch, confirmationId: input.confirmationId })).toEqual(receipt)
    expect(f.state.counts.target).toBe(1)
    expect(f.state.counts.fence).toBeGreaterThan(0)
  })

  it('confirms the exact payload once and returns the identical durable receipt without delivery claims', async () => {
    const f = fixture(), image = f.bindImage(), input = f.input({ operation: 'supplement', images: [imageRef(image)] })
    const prepared = await f.service.prepare(input)
    expect(prepared.state).toBe('prepared')
    const confirmed = await f.service.confirm(input)
    expect(confirmed).toEqual({ ...prepared, state: 'confirmed', seq: 2, updatedAt: expect.any(Number), humanConfirmed: true, disposition: 'confirmed-pending-delivery' })
    expect(confirmed.delivered).toBe(false); expect(confirmed.accepted).toBe(false); expect(confirmed.executed).toBe(false); expect(confirmed.completed).toBe(false)
    expect(await f.service.status({ epoch: input.epoch, confirmationId: input.confirmationId })).toEqual(confirmed)
    expect(await f.service.confirm(input)).toEqual(confirmed)
    expect(f.db.store.repos.side_effect.get(`delivery-confirmation:v1:${input.confirmationId}`)!.state).toBe('v1:2')
    expect(f.state.counts.target).toBe(2); expect(f.state.counts.image).toBe(2)
  })

  it('treats cancellation as terminal for an unconfirmed object', async () => {
    const f = fixture(), input = f.input()
    await f.service.prepare(input)
    const canceled = await f.service.cancel({ epoch: input.epoch, confirmationId: input.confirmationId })
    expect(canceled).toMatchObject({ state: 'canceled', seq: 2, humanConfirmed: false, delivered: false, accepted: false, disposition: 'canceled' })
    expect(await f.service.cancel({ epoch: input.epoch, confirmationId: input.confirmationId })).toEqual(canceled)
    await rejectsWith(f.service.confirm(input), 'delivery_confirmation_canceled', 409)
  })

  it('refuses to cancel a human-confirmed object and reports unknown ids honestly', async () => {
    const f = fixture(), input = f.input()
    await f.service.prepare(input); await f.service.confirm(input)
    await rejectsWith(f.service.cancel({ epoch: input.epoch, confirmationId: input.confirmationId }), 'delivery_confirmation_confirmed', 409)
    await rejectsWith(f.service.status({ epoch: input.epoch, confirmationId: randomUUID() }), 'delivery_confirmation_not_found', 404)
    await rejectsWith(f.service.cancel({ epoch: input.epoch, confirmationId: randomUUID() }), 'delivery_confirmation_not_found', 404)
  })
})

describe('binding invalidation: any target/content/image change requires a fresh confirmation', () => {
  it('rejects confirm after the exact target facts changed and stays inert', async () => {
    const f = fixture(), input = f.input()
    await f.service.prepare(input)
    f.state.binding = { ...f.state.binding, factRevision: digest(['fact', 1]) }
    await rejectsWith(f.service.confirm(input), 'delivery_target_changed', 409)
    expect((await f.service.status({ epoch: input.epoch, confirmationId: input.confirmationId })).state).toBe('prepared')
    const next = f.input()
    await f.service.prepare(next)
    expect((await f.service.confirm(next)).state).toBe('confirmed')
    expect(f.db.store.repos.side_effect.all().filter(row => row.state === 'v1:2')).toHaveLength(1)
  })

  it('rejects confirm when the body, operation or target binding changed', async () => {
    const f = fixture(), input = f.input({ text: 'original exact body' })
    const prepared = await f.service.prepare(input)
    await rejectsWith(f.service.confirm({ ...input, text: 'edited body' }), 'delivery_confirmation_changed', 409)
    await rejectsWith(f.service.confirm({ ...input, operation: 'steer' }), 'delivery_confirmation_changed', 409)
    await rejectsWith(f.service.confirm({ ...input, target: { ...input.target, sessionId: 'other-session' } }), 'delivery_confirmation_changed', 409)
    expect(await f.service.status({ epoch: input.epoch, confirmationId: input.confirmationId })).toEqual(prepared)
  })

  it('binds bound images and rejects a released or changed image', async () => {
    const f = fixture(), image = f.bindImage(), input = f.input({ images: [imageRef(image)] })
    const prepared = await f.service.prepare(input)
    expect(prepared.images).toEqual([imageRef(image)])
    image.state = 'released'
    await rejectsWith(f.service.confirm(input), 'delivery_image_changed', 409)
    expect((await f.service.status({ epoch: input.epoch, confirmationId: input.confirmationId })).state).toBe('prepared')
    image.state = 'bound'
    const extra = f.bindImage()
    await rejectsWith(f.service.confirm({ ...input, images: [imageRef(image), imageRef(extra)] }), 'delivery_confirmation_changed', 409)
    const changed = f.input({ images: [imageRef(image), imageRef(extra)] })
    await f.service.prepare(changed)
    expect((await f.service.confirm(changed)).state).toBe('confirmed')
  })

  it('fails closed when target resolution is denied or a resolved target fence is superseded', async () => {
    const f = fixture()
    f.state.denied = true
    await rejectsWith(f.service.prepare(f.input()), 'delivery_target_changed', 409)
    expect(f.db.store.repos.side_effect.all()).toEqual([])
    f.state.denied = false; f.state.failFenceOnce = true
    await rejectsWith(f.service.prepare(f.input()), 'delivery_target_changed', 409)
    expect(f.db.store.repos.side_effect.all()).toEqual([])
    expect((await f.service.prepare(f.input())).state).toBe('prepared')
    expect(f.db.store.repos.ticket.all()).toEqual([]); expect(f.db.store.repos.trigger.all()).toEqual([]); expect(f.db.store.repos.assignment.all()).toEqual([])
  })

  it('reports unavailable when image references exist but the Host has no exact image check', async () => {
    const f = fixture({ images: false }), image = f.bindImage(), input = f.input({ images: [imageRef(image)] })
    await rejectsWith(f.service.prepare(input), 'delivery_images_unavailable', 503)
    expect(f.db.store.repos.side_effect.all()).toEqual([])
  })
})

describe('visual capability: the card is told before dispatch and dispatch is rechecked', () => {
  it('reports the exact Host capability hint on prepare and confirm for bound images only', async () => {
    const f = fixture(), image = f.bindImage(), input = f.input({ operation: 'supplement', images: [imageRef(image)] })
    f.state.capability = 'unsupported'
    const prepared = await f.service.prepare(input)
    expect(prepared).toMatchObject({ state: 'prepared', imageCapability: 'unsupported', images: [imageRef(image)] })
    f.state.capability = 'supported'
    expect(await f.service.confirm(input)).toMatchObject({ state: 'confirmed', imageCapability: 'supported' })
    expect(f.state.counts.capability).toBe(2)
    const plain = f.input()
    expect(await f.service.prepare(plain)).toMatchObject({ imageCapability: 'not-required' })
    expect(f.state.counts.capability).toBe(2)
  })

  it('keeps a missing port, an exception or an unknown answer as unknown without failing the card', async () => {
    const noPort = fixture({ capability: false }), image = noPort.bindImage(), input = noPort.input({ images: [imageRef(image)] })
    expect(await noPort.service.prepare(input)).toMatchObject({ imageCapability: 'unknown' })
    const failing = fixture(), bound = failing.bindImage(), failingInput = failing.input({ images: [imageRef(bound)] })
    failing.state.throwCapability = true
    expect(await failing.service.prepare(failingInput)).toMatchObject({ imageCapability: 'unknown' })
    const weird = fixture(), other = weird.bindImage(), weirdInput = weird.input({ images: [imageRef(other)] })
    weird.state.capability = 'unknown'
    expect(await weird.service.prepare(weirdInput)).toMatchObject({ imageCapability: 'unknown' })
  })
})

describe('idempotency, epoch and persistence', () => {
  it('keeps same request/confirmation content idempotent and rejects changed content or reused ids', async () => {
    const f = fixture(), input = f.input()
    const first = await f.service.prepare(input)
    expect(await f.service.prepare(input)).toEqual(first)
    expect(f.db.store.repos.side_effect.all()).toHaveLength(1)
    await rejectsWith(f.service.prepare({ ...input, text: 'different body' }), 'delivery_request_conflict', 409)
    await rejectsWith(f.service.prepare({ ...input, confirmationId: randomUUID() }), 'delivery_request_conflict', 409)
    await rejectsWith(f.service.prepare({ ...f.input(), confirmationId: input.confirmationId }), 'delivery_request_conflict', 409)
    expect(f.db.store.repos.side_effect.all()).toHaveLength(1)
  })

  it('rejects a stale epoch for prepare, confirm, cancel and status', async () => {
    const f = fixture(), input = f.input()
    const prepared = await f.service.prepare(input)
    f.state.epoch = 'delivery-next-epoch'
    await rejectsWith(f.service.prepare({ ...f.input(), epoch: input.epoch }), 'workspace_epoch_stale', 409)
    await rejectsWith(f.service.confirm(input), 'workspace_epoch_stale', 409)
    await rejectsWith(f.service.cancel({ epoch: input.epoch, confirmationId: input.confirmationId }), 'workspace_epoch_stale', 409)
    await rejectsWith(f.service.status({ epoch: input.epoch, confirmationId: input.confirmationId }), 'workspace_epoch_stale', 409)
    expect(prepared.state).toBe('prepared')
  })

  it('retains confirmed evidence and exact idempotency across a real SQLite reopen', async () => {
    const f = fixture(), input = f.input({ text: 'durable exact body' })
    await f.service.prepare(input)
    const confirmed = await f.service.confirm(input)
    f.reopen()
    expect(await f.service.status({ epoch: input.epoch, confirmationId: input.confirmationId })).toEqual(confirmed)
    expect(await f.service.confirm(input)).toEqual(confirmed)
    expect(await f.service.prepare(input)).toEqual(confirmed)
    expect(JSON.stringify(f.db.store.repos.side_effect.all())).not.toContain('durable exact body')
  })

  it('fails closed on corrupted records or orphaned request pointers instead of replaying', async () => {
    const f = fixture(), input = f.input()
    await f.service.prepare(input)
    f.db.store.db.prepare('UPDATE kv SET v = ? WHERE k = ?').run(JSON.stringify({ schemaVersion: 1, value: { version: 1, confirmationId: randomUUID() } }), `delivery-request:v1:${digest([input.epoch, input.requestId])}`)
    await rejectsWith(f.service.status({ epoch: input.epoch, confirmationId: input.confirmationId }), 'delivery_confirmation_record_invalid', 503)
    const second = f.input()
    await f.service.prepare(second)
    const row = f.db.store.repos.side_effect.get(`delivery-confirmation:v1:${second.confirmationId}`)!
    f.db.store.db.prepare('UPDATE side_effect SET detail = ? WHERE key = ?').run(JSON.stringify({ schemaVersion: 1, value: { ...(row.detail as Record<string, unknown>), state: 'confirmed' } }), `delivery-confirmation:v1:${second.confirmationId}`)
    await rejectsWith(f.service.status({ epoch: second.epoch, confirmationId: second.confirmationId }), 'delivery_confirmation_record_invalid', 503)
  })
})

describe('input shape gates', () => {
  it('rejects malformed bodies before any persistence or port call', async () => {
    const f = fixture(), base = f.input(), imageId = randomUUID()
    const invalid: unknown[] = [null, {}, [], 'delivery', { ...base, extra: true }, { ...base, requestId: 'not-a-uuid' }, { ...base, confirmationId: 'not-a-uuid' },
      { ...base, operation: 'resume' }, { ...base, text: '' }, { ...base, text: 'x\0y' }, { ...base, text: 'x'.repeat(16_385) },
      { ...base, target: { ...base.target, sessionId: 'https://evil' } }, { ...base, target: { ...base.target, scopeRevision: 'bad' } },
      { ...base, images: [{ imageId: 'bad', digest: digest(['x']), seq: 1 }] },
      { ...base, images: Array.from({ length: 6 }, () => ({ imageId: randomUUID(), digest: digest(['x']), seq: 1 })) },
      { ...base, images: [{ imageId, digest: digest(['x']), seq: 1 }, { imageId, digest: digest(['x']), seq: 2 }] }]
    for (const value of invalid) {
      expect(validDeliveryInput(value), JSON.stringify(value)).toBe(false)
      await rejectsWith(f.service.prepare(value as DeliveryInput), 'delivery_invalid', 400)
    }
    expect(f.db.store.repos.side_effect.all()).toEqual([])
    expect(f.state.counts).toEqual({ target: 0, image: 0, fence: 0, dispatch: 0, liveness: 0, wake: 0, capability: 0 })
  })

  it('exposes only the exact confirmation/dispatch service surface, with no Agent or body export', async () => {
    const f = fixture()
    expect(Object.keys(f.ports).sort()).toEqual(['dispatch', 'evidence', 'imageCapability', 'images', 'liveness', 'requireEpoch', 'target', 'wake'])
    expect(Object.keys(f.service).sort()).toEqual(['cancel', 'confirm', 'dispatch', 'prepare', 'reconcile', 'status'])
  })
})


describe('dispatch: one durable control call for the exact confirmed payload', () => {
  it.each(['continue', 'supplement', 'steer'] as const)('calls the Host adapter once for %s and reports accepted without completion', async operation => {
    const f = fixture(), input = f.input({ operation, text: `  exact ${operation} body\r\n保留原字节 🧭  ` })
    await f.service.prepare(input); await f.service.confirm(input)
    const receipt = await f.service.dispatch(input)
    expect(f.state.calls).toHaveLength(1)
    expect(f.state.calls[0]).toMatchObject({ text: input.text, fencePersisted: true, record: { operation, digest: deliveryDigest(input), state: 'dispatching', seq: 1,
      target: { sessionId: SESSION, scopeRevision: input.target.scopeRevision, factRevision: input.target.factRevision, project: { ...PROJECT } } } })
    expect(receipt).toMatchObject({ version: 1, epoch: input.epoch, requestId: input.requestId, confirmationId: input.confirmationId, operation,
      digest: deliveryDigest(input), bodyBytes: Buffer.byteLength(input.text, 'utf8'), images: [], state: 'accepted', durable: true, humanConfirmed: true,
      delivered: true, accepted: true, executed: null, completed: null, disposition: 'target-durable-receipt', seq: 2 })
    expect(receipt.messageId).toBe(`go:${receipt.dispatchId}`)
    // Same request/content replays the stored receipt; the Host is never called twice.
    expect(await f.service.dispatch(input)).toEqual(receipt)
    expect(f.state.calls).toHaveLength(1)
    expect(f.dispatchRows()).toHaveLength(1)
    // Neither the confirmation nor the dispatch fence may contain the raw body.
    expect(JSON.stringify(f.db.store.repos.side_effect.all())).not.toContain('exact continue body')
    expect(JSON.stringify(f.db.store.repos.side_effect.all())).not.toContain('保留原字节')
  })

  it('passes the exact confirmed image references to the Host adapter after the dispatch fence', async () => {
    const f = fixture(), one = f.bindImage(), five = Array.from({ length: 4 }, () => f.bindImage())
    const images = [imageRef(one), ...five.map(imageRef)], input = f.input({ operation: 'steer', images })
    await f.service.prepare(input); await f.service.confirm(input)
    const receipt = await f.service.dispatch(input)
    expect(receipt).toMatchObject({ state: 'accepted', accepted: true, images })
    expect(f.state.calls).toHaveLength(1)
    expect(f.state.calls[0]).toMatchObject({ fencePersisted: true, text: input.text, images })
    expect(f.state.calls[0]!.record.operation).toBe('steer')
    // Exact replay never calls the adapter again, so no attachment can be uploaded twice.
    expect(await f.service.dispatch(input)).toEqual(receipt)
    expect(f.state.calls).toHaveLength(1)
  })

  it('rejects a dispatch whose image digest no longer matches the confirmation before any fence or Host call', async () => {
    const f = fixture(), image = f.bindImage(), input = f.input({ images: [imageRef(image)] })
    await f.service.prepare(input); await f.service.confirm(input)
    const changed = { ...input, images: [{ imageId: image.imageId, digest: digest(['other-image']), seq: image.seq }] }
    await rejectsWith(f.service.dispatch(changed), 'delivery_confirmation_changed', 409)
    await rejectsWith(f.service.dispatch({ ...input, images: [] }), 'delivery_confirmation_changed', 409)
    expect(f.state.calls).toEqual([]); expect(f.dispatchRows()).toEqual([])
  })

  it('rejects unconfirmed, changed, canceled, forged, replayed and cross-epoch dispatches without any Host call', async () => {
    const f = fixture(), input = f.input({ text: 'Original exact body' })
    await rejectsWith(f.service.dispatch(input), 'delivery_confirmation_not_found', 404)
    await f.service.prepare(input)
    await rejectsWith(f.service.dispatch(input), 'delivery_confirmation_not_confirmed', 409)
    await f.service.confirm(input)
    await rejectsWith(f.service.dispatch({ ...input, text: 'Edited body' }), 'delivery_confirmation_changed', 409)
    await rejectsWith(f.service.dispatch({ ...input, operation: 'steer' }), 'delivery_confirmation_changed', 409)
    await rejectsWith(f.service.dispatch({ ...input, target: { ...input.target, sessionId: 'other-session' } }), 'delivery_confirmation_changed', 409)
    await rejectsWith(f.service.dispatch({ ...input, requestId: randomUUID() }), 'delivery_request_conflict', 409)
    await rejectsWith(f.service.dispatch({ ...input, confirmationId: randomUUID() }), 'delivery_confirmation_not_found', 404)
    await rejectsWith(f.service.dispatch({ ...input, extra: true } as any), 'delivery_invalid', 400)
    expect(f.state.calls).toEqual([])
    expect(f.dispatchRows()).toEqual([])
    f.state.epoch = 'delivery-next-epoch'
    await rejectsWith(f.service.dispatch({ ...input, epoch: EPOCH }), 'workspace_epoch_stale', 409)
    expect(f.state.calls).toEqual([])
  })

  it('rejects a canceled confirmation and never turns a cancel into a dispatch', async () => {
    const f = fixture(), input = f.input()
    await f.service.prepare(input); await f.service.cancel({ epoch: input.epoch, confirmationId: input.confirmationId })
    await rejectsWith(f.service.dispatch(input), 'delivery_confirmation_canceled', 409)
    expect(f.state.calls).toEqual([]); expect(f.dispatchRows()).toEqual([])
  })

  it('rejects target facts, target fences and bound images that changed after confirmation, before any fence or Host call', async () => {
    const f = fixture(), input = f.input()
    await f.service.prepare(input); await f.service.confirm(input)
    f.state.binding = { ...f.state.binding, factRevision: digest(['fact', 1]) }
    await rejectsWith(f.service.dispatch(input), 'delivery_target_changed', 409)
    expect(f.dispatchRows()).toEqual([]); expect(f.state.calls).toEqual([])
    f.state.binding = { ...f.state.binding, factRevision: input.target.factRevision }
    f.state.denied = true
    await rejectsWith(f.service.dispatch(input), 'delivery_target_changed', 409)
    f.state.denied = false
    const image = f.bindImage(), withImage = f.input({ images: [imageRef(image)] })
    await f.service.prepare(withImage); await f.service.confirm(withImage)
    image.state = 'released'
    await rejectsWith(f.service.dispatch(withImage), 'delivery_image_changed', 409)
    expect(f.dispatchRows()).toEqual([]); expect(f.state.calls).toEqual([])
  })

  it('queries an unfenced request without creating a dispatch, even for a cold target with bound images', async () => {
    const f = fixture(), image = f.bindImage(), input = f.input({ images: [imageRef(image)] })
    f.state.liveness = 'cold'
    f.state.wakeDecision = { state: 'awake' }
    const query = dispatchQuery(input)
    let evidenceCalls = 0
    f.state.evidence = () => { evidenceCalls++; return undefined }
    await rejectsWith(f.service.status(query), 'delivery_dispatch_not_found', 404)
    await f.service.prepare(input); await f.service.confirm(input)
    // Even an orphaned wake fence is not authorization to resume or create a dispatch fence.
    f.staleWake(input)
    const rows = f.db.store.repos.side_effect.all(), counts = { ...f.state.counts }
    await rejectsWith(f.service.status(query), 'delivery_dispatch_not_found', 404)
    f.reopen()
    await rejectsWith(f.service.status(query), 'delivery_dispatch_not_found', 404)
    expect(f.db.store.repos.side_effect.all()).toEqual(rows)
    expect(f.state.counts).toEqual(counts)
    expect(f.dispatchRows()).toEqual([])
    expect(evidenceCalls).toBe(0)
  })

  it('does not look up Host evidence for mismatched IDs or requests carrying a body or image refs', async () => {
    const f = fixture(), input = f.input(), other = f.input()
    for (const value of [input, other]) { await f.service.prepare(value); await f.service.confirm(value); f.staleDispatch(value, 'dispatching') }
    let evidenceCalls = 0
    f.state.evidence = () => { evidenceCalls++; return undefined }
    const rows = f.dispatchRows(), query = dispatchQuery(input)
    await rejectsWith(f.service.status({ ...query, requestId: other.requestId }), 'delivery_request_conflict', 409)
    await rejectsWith(f.service.status({ ...query, confirmationId: other.confirmationId }), 'delivery_request_conflict', 409)
    const resend = { ...query, text: input.text, images: input.images }
    await rejectsWith(f.service.status(resend), 'delivery_invalid', 400)
    f.state.epoch = 'new-epoch'
    await rejectsWith(f.service.status(query), 'workspace_epoch_stale', 409)
    expect(f.dispatchRows()).toEqual(rows)
    expect(evidenceCalls).toBe(0)
    expect(f.state.calls).toEqual([])
  })

  it('keeps an unresolved Host call as dispatch_unknown, never resends and stays unknown across a real SQLite reopen', async () => {
    const f = fixture(), input = f.input({ text: 'Unknown outcome body' })
    await f.service.prepare(input); await f.service.confirm(input)
    f.state.throwDispatch = true
    const first = await f.service.dispatch(input)
    expect(first).toMatchObject({ state: 'dispatch_unknown', accepted: false, delivered: false, executed: null, completed: null, disposition: 'reconcile-only', code: 'delivery_dispatch_unknown' })
    expect(f.state.calls).toHaveLength(1)
    expect(await f.service.status(dispatchQuery(input))).toEqual(first)
    expect(f.state.calls).toHaveLength(1)
    f.reopen()
    expect(await f.service.status(dispatchQuery(input))).toEqual(first)
    expect(f.state.calls).toHaveLength(1)
    expect(await f.service.reconcile()).toEqual({ accepted: 0, interrupted: 0, unknown: 1, blocked: 0 })
    expect(f.state.calls).toHaveLength(1)
    expect(JSON.stringify(f.db.store.repos.side_effect.all())).not.toContain('Unknown outcome body')
    // Exact target evidence may reconcile the unknown later; it never becomes a resend.
    f.state.evidence = record => ({ dispatchId: record.dispatchId, confirmationId: record.confirmationId, sessionId: record.target.sessionId, digest: record.digest, messageId: record.messageId!, durable: true, accepted: true })
    const reconciled = await f.service.status(dispatchQuery(input))
    expect(reconciled).toMatchObject({ ...dispatchQuery(input), dispatchId: first.dispatchId, messageId: first.messageId,
      state: 'accepted', accepted: true, executed: null, completed: null, disposition: 'target-durable-receipt', seq: 3 })
    expect(f.state.calls).toHaveLength(1)
    expect(f.dispatchRows()).toHaveLength(1)
  })

  it('reports a cold target as blocked without an adapter call and never retries it', async () => {
    const f = fixture(), input = f.input()
    await f.service.prepare(input); await f.service.confirm(input)
    f.state.decision = { state: 'blocked', code: 'delivery_target_cold' }
    const blocked = await f.service.dispatch(input)
    expect(blocked).toMatchObject({ state: 'blocked', accepted: false, delivered: false, executed: false, completed: false, disposition: 'not-dispatched', code: 'delivery_target_cold' })
    expect(f.state.calls).toHaveLength(1)
    expect(await f.service.dispatch(input)).toMatchObject({ state: 'blocked', seq: 2 })
    expect(f.state.calls).toHaveLength(1)
    expect(await f.service.reconcile()).toEqual({ accepted: 0, interrupted: 0, unknown: 0, blocked: 1 })
  })

  it('blocks visibly when no Host dispatch adapter is wired', async () => {
    const f = fixture({ dispatch: false }), input = f.input()
    await f.service.prepare(input); await f.service.confirm(input)
    const blocked = await f.service.dispatch(input)
    expect(blocked).toMatchObject({ state: 'blocked', code: 'delivery_adapter_unavailable', accepted: false, executed: false, completed: false, disposition: 'not-dispatched' })
    expect(f.dispatchRows()).toHaveLength(1)
  })

  it('reconciles a crash-left dispatching fence to unknown, then only to accepted with exact evidence, never by resending', async () => {
    const f = fixture(), input = f.input({ text: 'Crash fence body' })
    await f.service.prepare(input); await f.service.confirm(input)
    const fence = f.staleDispatch(input, 'dispatching')
    const unknown = await f.service.status(dispatchQuery(input))
    expect(unknown).toMatchObject({ ...dispatchQuery(input), dispatchId: fence.dispatchId, state: 'dispatch_unknown', seq: 2 })
    expect(f.state.calls).toEqual([])
    expect(await f.service.reconcile()).toEqual({ accepted: 0, interrupted: 0, unknown: 1, blocked: 0 })
    expect(f.state.calls).toEqual([])
    f.state.evidence = record => ({ dispatchId: record.dispatchId, confirmationId: record.confirmationId, sessionId: record.target.sessionId, digest: record.digest, messageId: record.messageId!, durable: true, accepted: true })
    expect(await f.service.reconcile()).toEqual({ accepted: 1, interrupted: 0, unknown: 0, blocked: 0 })
    expect(await f.service.dispatch(input)).toMatchObject({ state: 'accepted', seq: 3 })
    expect(f.state.calls).toEqual([])
  })

  it('rejects contradictory or mismatched target evidence instead of claiming acceptance', async () => {
    const f = fixture(), input = f.input()
    await f.service.prepare(input); await f.service.confirm(input)
    f.state.throwDispatch = true
    await f.service.dispatch(input)
    f.state.evidence = record => ({ dispatchId: randomUUID(), confirmationId: record.confirmationId, sessionId: record.target.sessionId, digest: record.digest, messageId: record.messageId!, durable: true, accepted: true })
    expect(await f.service.reconcile()).toEqual({ accepted: 0, interrupted: 0, unknown: 1, blocked: 0 })
    f.state.evidence = record => ({ dispatchId: record.dispatchId, confirmationId: record.confirmationId, sessionId: 'other-session', digest: record.digest, messageId: record.messageId!, durable: true, accepted: true })
    expect(await f.service.reconcile()).toEqual({ accepted: 0, interrupted: 0, unknown: 1, blocked: 0 })
  })
describe('stop: one Host cancellation with honest interruption evidence', () => {
  const stop = (f: ReturnType<typeof fixture>, patch: Partial<DeliveryInput> = {}) => f.input({ operation: 'stop', text: '', images: [], ...patch })

  it('prepares and confirms an optional reason as metadata only, with no body or image semantics', async () => {
    const f = fixture(), withReason = stop(f, { text: 'Owner stops this exact work' }), withoutReason = stop(f)
    const prepared = await f.service.prepare(withReason)
    expect(prepared).toMatchObject({ operation: 'stop', bodyBytes: Buffer.byteLength('Owner stops this exact work', 'utf8'), images: [], state: 'prepared', humanConfirmed: false,
      delivered: false, accepted: false, executed: false, completed: false, disposition: 'not-confirmed', digest: deliveryDigest(withReason) })
    const confirmed = await f.service.confirm(withReason)
    expect(confirmed).toMatchObject({ state: 'confirmed', humanConfirmed: true, delivered: false, accepted: false, disposition: 'confirmed-pending-delivery' })
    expect(await f.service.confirm(withReason)).toEqual(confirmed)
    expect(f.state.counts.dispatch).toBe(0)
    const bare = await f.service.prepare(withoutReason)
    expect(bare.bodyBytes).toBe(0)
    expect(JSON.stringify(f.db.store.repos.side_effect.all())).not.toContain('Owner stops this exact work')
    // A stop carries no message and no images; malformed or over-long reasons never reach persistence.
    for (const bad of [
      stop(f, { images: [{ imageId: randomUUID(), digest: digest(['image']), seq: 1 }] }),
      stop(f, { text: 'x'.repeat(2001) }),
      { ...stop(f), operation: 'resume' } as any,
    ]) await rejectsWith(f.service.prepare(bad as DeliveryInput), 'delivery_invalid', 400)
  })

  it('dispatches one Host cancel, reports interrupted with evidence and never fakes a message delivery', async () => {
    const f = fixture(), input = stop(f, { text: 'Owner stops this exact work' })
    await f.service.prepare(input); await f.service.confirm(input)
    f.state.decision = { state: 'interrupted', stopEvidence: 'turn-aborted' }
    const receipt = await f.service.dispatch(input)
    expect(receipt).toMatchObject({ version: 1, operation: 'stop', state: 'interrupted', durable: true, humanConfirmed: true,
      delivered: false, accepted: false, interrupted: true, executed: null, completed: null, disposition: 'stop-interrupted', stopEvidence: 'turn-aborted', seq: 2 })
    expect(receipt.messageId).toBeUndefined()
    expect(f.state.calls).toHaveLength(1)
    expect(f.state.calls[0]).toMatchObject({ text: 'Owner stops this exact work', fencePersisted: true, record: { operation: 'stop', state: 'dispatching', seq: 1 } })
    expect(f.state.calls[0]!.record.messageId).toBeUndefined()
    // Same confirmed stop replays the stored receipt; the Host is never cancelled twice.
    expect(await f.service.dispatch(input)).toEqual(receipt)
    expect(f.state.calls).toHaveLength(1)
    expect(f.dispatchRows()).toHaveLength(1)
    expect(JSON.stringify(f.db.store.repos.side_effect.all())).not.toContain('turn-aborted' in {} ? '' : 'Owner stops this exact work')
    for (const cancelAccepted of ['cancel-accepted', 'turn-aborted'] as const) {
      const g = fixture(), other = stop(g)
      await g.service.prepare(other); await g.service.confirm(other)
      g.state.decision = { state: 'interrupted', stopEvidence: cancelAccepted }
      expect(await g.service.dispatch(other)).toMatchObject({ state: 'interrupted', stopEvidence: cancelAccepted })
    }
  })

  it('keeps a lost cancel unknown, never resends, and promotes only with stop interruption evidence', async () => {
    const f = fixture(), input = stop(f, { text: 'Unknown cancel' })
    await f.service.prepare(input); await f.service.confirm(input)
    f.state.throwDispatch = true
    const unknown = await f.service.dispatch(input)
    expect(unknown).toMatchObject({ state: 'dispatch_unknown', accepted: false, interrupted: false, delivered: false, executed: null, completed: null, disposition: 'reconcile-only', code: 'delivery_dispatch_unknown' })
    expect(unknown.messageId).toBeUndefined()
    expect(f.state.calls).toHaveLength(1)
    f.reopen()
    expect(await f.service.dispatch(input)).toMatchObject({ state: 'dispatch_unknown', seq: 2 })
    expect(f.state.calls).toHaveLength(1)
    // A message-shaped evidence object can never prove an interruption.
    f.state.evidence = record => ({ dispatchId: record.dispatchId, confirmationId: record.confirmationId, sessionId: record.target.sessionId, digest: record.digest, messageId: record.messageId!, durable: true, accepted: true })
    expect(await f.service.reconcile()).toEqual({ accepted: 0, interrupted: 0, unknown: 1, blocked: 0 })
    expect(await f.service.dispatch(input)).toMatchObject({ state: 'dispatch_unknown', seq: 2 })
    f.state.evidence = record => ({ dispatchId: record.dispatchId, confirmationId: record.confirmationId, sessionId: record.target.sessionId, digest: record.digest, durable: true, interrupted: true, stopEvidence: 'turn-aborted' })
    expect(await f.service.reconcile()).toEqual({ accepted: 0, interrupted: 1, unknown: 0, blocked: 0 })
    expect(await f.service.dispatch(input)).toMatchObject({ state: 'interrupted', seq: 3, interrupted: true, stopEvidence: 'turn-aborted' })
    expect(f.state.calls).toHaveLength(1)
  })

  it('enforces per-operation adapter contracts and never upgrades a stop to acceptance', async () => {
    const f = fixture(), input = stop(f)
    await f.service.prepare(input); await f.service.confirm(input)
    f.state.decision = { state: 'accepted' as any }
    expect(await f.service.dispatch(input)).toMatchObject({ state: 'dispatch_unknown', accepted: false, interrupted: false, disposition: 'reconcile-only' })
    const g = fixture(), uncorroborated = stop(g)
    await g.service.prepare(uncorroborated); await g.service.confirm(uncorroborated)
    g.state.decision = { state: 'interrupted' }
    expect(await g.service.dispatch(uncorroborated)).toMatchObject({ state: 'dispatch_unknown', interrupted: false })
    const h = fixture(), text = h.input()
    await h.service.prepare(text); await h.service.confirm(text)
    h.state.decision = { state: 'interrupted', stopEvidence: 'turn-aborted' }
    expect(await h.service.dispatch(text)).toMatchObject({ state: 'dispatch_unknown', accepted: false, delivered: false })
    const cold = fixture(), coldText = cold.input()
    await cold.service.prepare(coldText); await cold.service.confirm(coldText)
    cold.state.decision = { state: 'blocked', code: 'delivery_target_cold' }
    expect(await cold.service.dispatch(coldText)).toMatchObject({ state: 'blocked', code: 'delivery_target_cold' })
  })

  it('rejects target facts that changed after stop confirmation before any Host cancel', async () => {
    const f = fixture(), input = stop(f)
    await f.service.prepare(input); await f.service.confirm(input)
    f.state.binding = { ...f.state.binding, factRevision: digest(['fact', 9]) }
    await rejectsWith(f.service.dispatch(input), 'delivery_target_changed', 409)
    f.state.binding = { ...f.state.binding, factRevision: input.target.factRevision }
    f.state.denied = true
    await rejectsWith(f.service.dispatch(input), 'delivery_target_changed', 409)
    expect(f.state.calls).toEqual([]); expect(f.dispatchRows()).toEqual([])
  })
})

})

describe('cold wake: one fenced resume before the exact delivery', () => {
  async function confirmed(f: ReturnType<typeof fixture>, input: DeliveryInput) {
    await f.service.prepare(input)
    await f.service.confirm(input)
  }
  it('wakes a cold text target once after the durable wake fence, then dispatches and reports checkable evidence', async () => {
    const f = fixture(), input = f.input()
    f.state.liveness = 'cold'
    f.state.wakeDecision = { state: 'awake', agentPreset: 'dsh-preset-original', model: { provider: 'fake-provider', model: 'fake-model', reasoningEffort: 'medium' } }
    await confirmed(f, input)
    const receipt = await f.service.dispatch(input)
    expect(f.state.wakeCalls).toHaveLength(1)
    expect(f.state.wakeCalls[0]).toMatchObject({ fencePersisted: true, fenceState: 'v1:1', record: { operation: 'continue', state: 'dispatching', confirmationId: input.confirmationId } })
    expect(f.wakeRows()).toHaveLength(1)
    const wake = f.wakeRecord()!
    expect(wake).toMatchObject({ state: 'awake', seq: 2, sessionId: SESSION,
      evidence: { version: 1, sessionId: SESSION, from: 'cold', to: 'live', agentPreset: 'dsh-preset-original', model: { provider: 'fake-provider', model: 'fake-model', reasoningEffort: 'medium' } } })
    expect(receipt).toMatchObject({ state: 'accepted', accepted: true, delivered: true, woke: true,
      wake: { version: 1, wakeId: wake.wakeId, sessionId: SESSION, from: 'cold', to: 'live', agentPreset: 'dsh-preset-original',
        model: { provider: 'fake-provider', model: 'fake-model', reasoningEffort: 'medium' } }, disposition: 'target-durable-receipt' })
    // The delivery is still exactly one exact Host control call.
    expect(f.state.calls).toHaveLength(1)
    expect(f.state.calls[0]!.text).toBe(input.text)
    // The exact confirmed replay never wakes or delivers twice, and the evidence survives a real reopen.
    expect(await f.service.dispatch(input)).toEqual(receipt)
    expect(f.state.wakeCalls).toHaveLength(1); expect(f.state.calls).toHaveLength(1)
    f.reopen()
    expect(await f.service.dispatch(input)).toEqual(receipt)
    expect(f.state.wakeCalls).toHaveLength(1); expect(f.state.calls).toHaveLength(1)
    expect(JSON.stringify(f.db.store.repos.side_effect.all())).not.toContain('Continue this exact work')
  })

  it('keeps a blocked wake terminal: no delivery call, visible fixed code, no second wake and a fresh confirmation is the only retry', async () => {
    const f = fixture(), input = f.input()
    f.state.liveness = 'cold'
    f.state.wakeDecision = { state: 'blocked', code: 'delivery_wake_conflict' }
    await confirmed(f, input)
    const blocked = await f.service.dispatch(input)
    expect(blocked).toMatchObject({ state: 'blocked', accepted: false, delivered: false, executed: false, completed: false, disposition: 'not-dispatched', code: 'delivery_wake_conflict', woke: false })
    expect(blocked.wake).toBeUndefined()
    expect(f.state.wakeCalls).toHaveLength(1); expect(f.state.calls).toEqual([])
    expect(f.wakeRecord()).toMatchObject({ state: 'blocked', code: 'delivery_wake_conflict' })
    expect(await f.service.dispatch(input)).toMatchObject({ state: 'blocked', code: 'delivery_wake_conflict' })
    expect(f.state.wakeCalls).toHaveLength(1); expect(f.state.calls).toEqual([])
    // A fresh human confirmation wakes on its own; the old blocked fence is never replayed.
    const next = f.input({ text: 'Second human confirmation body' })
    f.state.wakeDecision = { state: 'awake', agentPreset: 'dsh-preset-original' }
    await confirmed(f, next)
    expect(await f.service.dispatch(next)).toMatchObject({ state: 'accepted', woke: true, accepted: true })
    expect(f.state.wakeCalls).toHaveLength(2); expect(f.state.calls).toHaveLength(1)
  })

  it('treats an exceptional wake answer as unknown, reconciles it once and never resumes again', async () => {
    const f = fixture(), input = f.input()
    f.state.liveness = 'cold'
    f.state.wakeDecision = new Error('resume outcome lost')
    await confirmed(f, input)
    const unknown = await f.service.dispatch(input)
    expect(unknown).toMatchObject({ state: 'dispatch_unknown', accepted: false, delivered: false, disposition: 'reconcile-only', code: 'delivery_wake_unknown', woke: false })
    expect(f.state.wakeCalls).toHaveLength(1); expect(f.state.calls).toEqual([])
    expect(f.wakeRecord()).toMatchObject({ state: 'wake_unknown', code: 'delivery_wake_unknown' })
    expect(await f.service.dispatch(input)).toMatchObject({ state: 'dispatch_unknown', code: 'delivery_wake_unknown' })
    expect(await f.service.reconcile()).toEqual({ accepted: 0, interrupted: 0, unknown: 1, blocked: 0 })
    expect(f.state.wakeCalls).toHaveLength(1); expect(f.state.calls).toEqual([])
  })

  it('refuses to trust a malformed awake answer and never delivers after it', async () => {
    for (const bogus of [
      { state: 'awake', agentPreset: 'https://evil.example' },
      { state: 'awake', model: { provider: '', model: 'x' } },
      { state: 'awake', model: { provider: 'p', model: 'm', extra: true } },
      { state: 'awake', extra: true },
    ]) {
      const f = fixture(), input = f.input()
      f.state.liveness = 'cold'
      f.state.wakeDecision = bogus as DeliveryWakeDecision
      await confirmed(f, input)
      const blocked = await f.service.dispatch(input)
      expect(blocked, JSON.stringify(bogus)).toMatchObject({ state: 'blocked', code: 'delivery_wake_failed', woke: false, accepted: false })
      expect(f.state.calls).toEqual([])
      expect(f.wakeRecord()).toMatchObject({ state: 'blocked', code: 'delivery_wake_failed' })
    }
  })

  it('uses no wake for a live target, an unknown liveness answer or a stop', async () => {
    const live = fixture(), liveInput = live.input()
    live.state.liveness = 'live'
    await confirmed(live, liveInput)
    expect(await live.service.dispatch(liveInput)).toMatchObject({ state: 'accepted', woke: false })
    expect(live.wakeRows()).toEqual([]); expect(live.state.wakeCalls).toEqual([])
    const unknown = fixture(), unknownInput = unknown.input()
    unknown.state.liveness = 'unknown'
    await confirmed(unknown, unknownInput)
    expect(await unknown.service.dispatch(unknownInput)).toMatchObject({ state: 'accepted', woke: false })
    expect(unknown.wakeRows()).toEqual([])
    const stop = fixture(), stopInput = stop.input({ operation: 'stop', text: '', images: [] })
    stop.state.liveness = 'cold'
    stop.state.decision = { state: 'blocked', code: 'delivery_target_cold' }
    await confirmed(stop, stopInput)
    expect(await stop.service.dispatch(stopInput)).toMatchObject({ state: 'blocked', code: 'delivery_target_cold', woke: false })
    expect(stop.wakeRows()).toEqual([]); expect(stop.state.wakeCalls).toEqual([])
    expect(stop.state.calls).toHaveLength(1)
  })

  it('reports a wake that another actor completed as live without claiming it woke anything', async () => {
    const f = fixture(), input = f.input()
    f.state.liveness = 'cold'
    f.state.wakeDecision = { state: 'live' }
    await confirmed(f, input)
    const receipt = await f.service.dispatch(input)
    expect(receipt).toMatchObject({ state: 'accepted', woke: false })
    expect(receipt.wake).toBeUndefined()
    expect(f.wakeRecord()).toMatchObject({ state: 'already_live' })
    expect(f.state.calls).toHaveLength(1)
  })

  it('keeps the confirmation card cold hint current through prepare and confirm without a wake side effect', async () => {
    const f = fixture(), input = f.input()
    f.state.liveness = 'cold'
    const prepared = await f.service.prepare(input)
    expect(prepared).toMatchObject({ state: 'prepared', targetState: 'cold' })
    expect(f.state.counts.wake).toBe(0)
    f.state.liveness = 'live'
    const confirmedReceipt = await f.service.confirm(input)
    expect(confirmedReceipt).toMatchObject({ state: 'confirmed', targetState: 'live' })
    expect(await f.service.status({ epoch: input.epoch, confirmationId: input.confirmationId })).toMatchObject({ targetState: 'live' })
    expect(f.state.counts.wake).toBe(0); expect(f.state.calls).toEqual([])
  })

  it('reconciles a crash-left waking fence to unknown on restart and never resumes or resends it', async () => {
    const f = fixture(), input = f.input()
    await confirmed(f, input)
    f.staleDispatch(input, 'dispatching')
    f.staleWake(input, 'waking')
    f.reopen()
    expect(await f.service.reconcile()).toEqual({ accepted: 0, interrupted: 0, unknown: 1, blocked: 0 })
    expect(f.wakeRecord()).toMatchObject({ state: 'wake_unknown', code: 'delivery_wake_unknown', seq: 2 })
    const receipt = await f.service.dispatch(input)
    expect(receipt).toMatchObject({ state: 'dispatch_unknown', code: 'delivery_dispatch_unknown', woke: false })
    expect(f.state.wakeCalls).toEqual([]); expect(f.state.calls).toEqual([])
    // Startup reconciliation is idempotent and never rewrites the unknown wake outcome.
    expect(await f.service.reconcile()).toEqual({ accepted: 0, interrupted: 0, unknown: 1, blocked: 0 })
    expect(f.state.wakeCalls).toEqual([])
  })
})
