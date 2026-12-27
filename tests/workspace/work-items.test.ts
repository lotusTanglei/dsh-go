import { describe, expect, it } from 'vitest'
import { createWorkItemService, type WorkDraft } from '../../src/workspace/work-items.js'

function present<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected value')
  return value
}

describe('work item minimum lifecycle', () => {
  it('keeps ordinary queries as drafts and confirmation without registering a work item', () => {
    const service = createWorkItemService()
    const draft = service.draft({ objective: '查一下当前进度', intent: 'query', target: 'session-a' })

    expect(draft).toMatchObject({ objective: '查一下当前进度', intent: 'query', state: 'draft' })
    const confirmed = service.confirm(draft)

    expect(confirmed).toMatchObject({ action: 'query', confirmed: true, shouldRegister: false })
    expect(service.list()).toEqual([])
  })

  it('only registers after an explicit execution confirmation', () => {
    const service = createWorkItemService()
    const draft = service.draft({ objective: '修复登录页标题', intent: 'execute', target: { kind: 'existing-session', id: 'session-a' } })
    const confirmed = service.confirm(draft, 'execute')

    expect(service.list()).toEqual([])
    const item = present(service.register(confirmed))

    expect(item).toMatchObject({ objective: '修复登录页标题', target: 'existing-session', targetRef: 'session-a', state: 'registered' })
    expect(service.list()).toHaveLength(1)
  })

  it('retains a registered item when execution is blocked', () => {
    const service = createWorkItemService()
    const item = present(service.register(service.confirm(service.draft({ objective: '执行受控发布', target: 'agent-a' }), 'execute')))

    const blocked = present(service.execute(item.id, { state: 'blocked', code: 'capability_unavailable', reason: '执行能力未就绪' }))

    expect(blocked).toMatchObject({ id: item.id, state: 'blocked', blockedReason: 'capability_unavailable' })
    expect(blocked.executions).toEqual([expect.objectContaining({ state: 'blocked', code: 'capability_unavailable' })])
    expect(service.get(item.id)).toEqual(blocked)
  })

  it('reuses an objective, not every confirmed action in the same session', () => {
    const service = createWorkItemService()
    const first = service.draft({ objective: '先检查标题', target: { kind: 'existing-session', id: 'session-a' } })
    const second = service.draft({ objective: '再检查移动端', target: { kind: 'existing-session', id: 'session-a' } })
    const followUp = service.draft({ objective: first.objective, title: '补充标题检查', target: 'session-a' })

    const firstItem = present(service.register(service.confirm(first, 'execute')))
    const secondItem = present(service.register(service.confirm(second, 'execute')))
    const followedUp = present(service.register(service.confirm(followUp, 'execute')))

    expect(secondItem.id).not.toBe(firstItem.id)
    expect(followedUp.id).toBe(firstItem.id)
    expect(service.list()).toHaveLength(2)
  })

  it('uses an explicit objective key within, not across, stable targets', () => {
    const service = createWorkItemService()
    const register = (objective: string, targetKey: string, target = 'session-a') =>
      present(service.register(service.confirm(service.draft({ objective, targetKey, target }))))

    const item = register('检查标题', 'title-check')
    expect(register('检验标题是否正确', 'title-check').id).toBe(item.id)
    expect(register('检查标题', 'mobile-title-check').id).not.toBe(item.id)
    expect(register('检查标题', 'title-check', 'session-b').id).not.toBe(item.id)
    expect(service.get(item.id)?.targetKey).toBe('title-check')
  })

  it('keeps unknown as a query-only state and never creates a second execution', () => {
    const service = createWorkItemService()
    const item = present(service.register(service.confirm(service.draft({ objective: '发送补充说明', target: 'session-a' }), 'execute')))

    const unknown = present(service.execute(item.id, { state: 'unknown', requestId: 'request-a' }))
    const repeated = present(service.execute(item.id, { state: 'unknown', requestId: 'request-b' }))
    const reconciled = present(service.reconcile(item.id))

    expect(unknown).toMatchObject({ id: item.id, state: 'unknown', executions: [expect.objectContaining({ state: 'unknown', requestId: 'request-a' })] })
    expect(repeated).toEqual(unknown)
    expect(reconciled).toEqual(unknown)
  })

  it('does not let callers mutate the stored draft or work item', () => {
    const service = createWorkItemService()
    const draft = service.draft({ objective: '保留精确目标', acceptanceCriteria: ['看到回执'], target: 'session-a' })
    const item = present(service.register(service.confirm(draft, 'execute')))

    ;(draft as { objective: string }).objective = '被篡改'
    ;(item.acceptanceCriteria as string[]).push('额外条件')

    expect(service.get(item.id)).toMatchObject({ objective: '保留精确目标', acceptanceCriteria: ['看到回执'] })
  })
})

// Keep the imported public type exercised by the test compiler while documenting the seam.
const _draftType: WorkDraft | undefined = undefined
void _draftType
