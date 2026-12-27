import { describe, expect, it, vi } from 'vitest'
import { apply, inject } from '../src/p2/router.js'

const toolDisposer = vi.fn()
vi.mock('../src/p2/role-plugin.js', () => ({ registerRoleTools: vi.fn(() => toolDisposer) }))

describe('Router preset persona', () => {
  it('requires the scoped system prompt service and disposes the section with tools', () => {
    expect(inject).toEqual(['tools', 'systemPrompt'])
    const disposed: string[] = [], section = vi.fn(() => { disposed.push('section'); return () => disposed.push('section-disposed') })
    const tools = { register() { return undefined } }
    const stop = apply({ tools, systemPrompt: { section } })
    expect(section).toHaveBeenCalledWith(expect.objectContaining({ name: 'superagent:router-persona', order: 1000, interpolate: false, text: expect.stringContaining('session_work') }))
    expect(toolDisposer).toHaveBeenCalledTimes(0)
    stop()
    expect(toolDisposer).toHaveBeenCalledTimes(1)
    expect(disposed.at(-1)).toBe('section-disposed')
    expect(disposed).toHaveLength(2)
  })

  it('fails closed when systemPrompt is unavailable', () => {
    expect(() => apply({ tools: { register() { return undefined } } })).toThrow('systemPrompt service is unavailable')
  })
})
