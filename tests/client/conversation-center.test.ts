import { readFileSync } from 'node:fs'
import { createContext, Script } from 'node:vm'
import ts from 'typescript'
import { describe, expect, it, vi } from 'vitest'
import { createWorkspacePage } from '../../src/client/workspace.js'

// Exercise the actual page and its handlers without a DOM, effects or Host traffic.
const h = (tag: any, props: any, ...children: any[]) => ({ tag, props: props || {}, children })
function nodes(value: any): any[] {
  if (Array.isArray(value)) return value.flatMap(nodes)
  return value && typeof value === 'object' ? [value, ...nodes(value.children)] : []
}
function shell() {
  const slots: any[] = []
  let cursor = 0
  const React = {
    Fragment: 'fragment', createElement: h, useEffect() {}, useLayoutEffect() {},
    useRef(value: any) { const i = cursor++; return slots[i] ||= { current: value } },
    useState(value: any) {
      const i = cursor++
      if (!(i in slots)) slots[i] = typeof value === 'function' ? value() : value
      return [slots[i], (next: any) => { slots[i] = typeof next === 'function' ? next(slots[i]) : next }]
    },
  }
  const request = vi.fn(async () => undefined)
  const Page = createWorkspacePage(React, request, (key: string) => key, '')
  return { request, render() { cursor = 0; return nodes(Page()) } }
}
function previewHandler(globals: Record<string, any>) {
  const tree = ts.createSourceFile('workspace.ts', readFileSync('src/client/workspace.ts', 'utf8'), ts.ScriptTarget.Latest, true)
  let init = ''
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(tree) === 'previewWork' && node.initializer) init = node.initializer.getText(tree)
    node.forEachChild(visit)
  }
  visit(tree)
  if (!init) throw new Error('Missing previewWork')
  const code = ts.transpileModule(`(${init})`, { compilerOptions: { target: ts.ScriptTarget.ES2023 } }).outputText
  return new Script(code).runInContext(createContext(globals))
}

describe('Go conversation center', () => {
  it('opens directly in chat with the conversation history and a single coordinator composer', () => {
    const { render } = shell()
    const all = render()
    expect.soft(all.find(v => v.props['data-pane'])?.props['data-pane']).toBe('chat')
    const workspace = all.find(v => v.props.className === 'saw-workspace')
    expect(workspace.props.hidden).toBe(false)
    expect(workspace.props['data-mobile-tab']).toBe('chat')
    const chat = nodes(workspace).find(v => v.props.className === 'saw-chat')
    expect(chat.props.hidden).toBeFalsy()
    expect(nodes(chat).some(v => v.props['aria-label'] === 'wConversationHistory' && !v.props.hidden)).toBe(true)
    expect(all.filter(v => v.props.id === 'saw-draft')).toHaveLength(1)
    expect(all.some(v => v.children.includes('wGoCoordinatorRecipient'))).toBe(true)
    expect(all.find(v => v.props.className === 'saw-rail')?.props.hidden).toBe(false)
    const workTab = all.find(v => v.tag === 'button' && v.children.includes('wGoHomeTasks'))
    workTab.props.onClick()
    const work = render()
    expect(work.find(v => v.props['data-pane'])?.props['data-pane']).toBe('work')
    expect(work.find(v => v.props.className === 'saw-workspace')?.props.hidden).toBe(true)
    expect(work.some(v => v.props.className === 'saw-today')).toBe(true)
    expect(work.find(v => v.props.className === 'saw-composer')?.props.hidden).toBe(true)
  })

  it('switches between environment and work details without sending or adding an editor', () => {
    const { render, request } = shell()
    const button = (tree: any[], key: string) => tree.find(v => v.tag === 'button' && v.children.includes('w' + key))
    const first = render()
    first.find(v => v.props['aria-controls'] === 'saw-drawer' && v.children.includes('wGoWorkBrief'))?.props.onClick({ currentTarget: {} })
    for (const key of ['GoEnvironment', 'GoWorkDetails']) {
      button(render(), key).props.onClick()
      const all = render()
      expect(button(all, key).props['aria-pressed']).toBe(true)
      expect(all.filter(v => v.props.id === 'saw-draft')).toHaveLength(1)
      expect(all.some(v => v.children.includes('wGoCoordinatorRecipient'))).toBe(true)
      expect(request).not.toHaveBeenCalled()
    }
  })

  it('previews work without redirecting a draft, including when it already has an explicit target', () => {
    const selected = vi.fn(), open = vi.fn(), submit = vi.fn(), updateComposer = vi.fn()
    const state = { archive: false, oldDraft: false, pendingRequest: null, imageFlow: false, planReview: '', replyOpen: false, railEpoch: 'now',
      setSelectedWork: selected, openTaskRecord: open, submit, updateComposer, setHomePane: vi.fn(), chooseActivity: vi.fn(),
      composer: { intent: 'message', draft: '  unfinished\nquestion  ', target: null as null | { id: string } } }
    const preview = previewHandler(state)
    const row = { id: 'other', title: 'Another task' }
    preview(row)
    expect(selected).toHaveBeenCalledWith({ id: 'other', epoch: 'now' })
    expect(open).not.toHaveBeenCalled()
    expect(state.composer).toEqual({ intent: 'message', draft: '  unfinished\nquestion  ', target: null })
    state.composer.target = { id: 'original' }
    preview(row)
    expect(open).toHaveBeenCalledWith(row)
    expect(selected).toHaveBeenCalledTimes(1)
    expect(state.composer).toEqual({ intent: 'message', draft: '  unfinished\nquestion  ', target: { id: 'original' } })
    expect(updateComposer).not.toHaveBeenCalled()
    expect(submit).not.toHaveBeenCalled()
  })
})
