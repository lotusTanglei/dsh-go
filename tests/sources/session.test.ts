import { describe, expect, it, vi } from 'vitest'
import { createSessionHost, type SessionProjectionHost, type SessionQueryHost } from '../../src/sources/session.js'

function observedHost() {
  const data = { id: 'session-a' }, dispose = vi.fn(), signal = new AbortController().signal
  const query = {
    readSession: vi.fn(), listSessions: vi.fn(async function (this: SessionQueryHost, _signal?: AbortSignal) {
      expect(this).toBe(query)
      return [{ header: { id: data.id } }]
    }),
    observeSession: vi.fn(async function (this: SessionQueryHost, _id: string, _options: { signal?: AbortSignal; projectionMode: 'none' }) {
      expect(this).toBe(query)
      return { header: data, cursor: 10, data, [Symbol.dispose]: dispose }
    }),
  }
  const projections = {
    getProjections: vi.fn(function (this: SessionProjectionHost, subject: object, keys: readonly string[]) {
      expect(this).toBe(projections)
      expect(subject).toBe(data)
      expect(keys).toEqual(['title'])
      return { asOfSeq: 10, values: { title: 'Exact title' } }
    }),
  }
  return { query, projections, dispose, signal, host: createSessionHost(() => query, () => projections) }
}

describe('Host session capability adapter', () => {
  it('lists and reads bounded projections with the rc.5 observe lease, not the raw log', async () => {
    const { host, query, signal, dispose } = observedHost()
    expect(host.canProject()).toBe(true)
    expect(await host.list(signal)).toEqual([{ header: { id: 'session-a' } }])
    expect(query.listSessions).toHaveBeenCalledWith(signal)
    expect(await host.project('session-a', ['title'], cut => cut.values.title, signal)).toBe('Exact title')
    expect(query.observeSession).toHaveBeenCalledWith('session-a', { signal, projectionMode: 'none' })
    expect(query.readSession).not.toHaveBeenCalled()
    expect(dispose).toHaveBeenCalledTimes(1)
  })

  it.each([
    { asOfSeq: 11, values: { title: 'Advanced view' } },
    { asOfSeq: 10, values: { title: 'Stopped view' }, meta: { title: { error: true } } },
    { asOfSeq: 10, values: { title: 'Stopped view' }, error: undefined },
  ])('refuses an inexact projection cut and disposes its lease', async cut => {
    const { host, projections, dispose } = observedHost(), select = vi.fn()
    projections.getProjections.mockReturnValueOnce(cut)
    await expect(host.project('session-a', ['title'], select)).rejects.toMatchObject({ code: 'session_host_projection_inexact' })
    expect(select).not.toHaveBeenCalled()
    expect(dispose).toHaveBeenCalledTimes(1)
  })

  it('disposes when the bounded read fails or is aborted after observing', async () => {
    const { host, query, projections, dispose } = observedHost()
    projections.getProjections.mockImplementationOnce(() => { throw new Error('projection failed') })
    await expect(host.project('session-a', ['title'], vi.fn())).rejects.toThrow('projection failed')
    const controller = new AbortController()
    query.observeSession.mockImplementationOnce(async () => {
      controller.abort()
      return { header: { id: 'session-a' }, cursor: 10, data: { id: 'session-a' }, [Symbol.dispose]: dispose }
    })
    await expect(host.project('session-a', ['title'], vi.fn(), controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(dispose).toHaveBeenCalledTimes(2)
  })

  it('returns explicit capability failures instead of reading raw history', async () => {
    const query: SessionQueryHost = { readSession: vi.fn() }
    const host = createSessionHost(() => query, () => undefined)
    expect(host.canProject()).toBe(false)
    await expect(host.list()).rejects.toMatchObject({ code: 'session_host_list_unavailable' })
    await expect(host.project('session-a', ['title'], vi.fn())).rejects.toMatchObject({ code: 'session_host_projection_unavailable' })
    expect(query.readSession).not.toHaveBeenCalled()
  })
})
