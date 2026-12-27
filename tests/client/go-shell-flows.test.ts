import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { createContext, Script } from 'node:vm'
import ts from 'typescript'
import { createWorkspacePage } from '../../src/client/workspace.js'

// Actual factory/handler contracts only. No DOM, browser, layout or visual proof.
const source = readFileSync('src/client/workspace.ts', 'utf8')
const tree = ts.createSourceFile('workspace.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
function closure(name: string, globals: Record<string, any>): any {
  let init = ''
  const visit = (node: ts.Node) => { if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name && node.initializer) init = node.initializer.getText(tree); node.forEachChild(visit) }; visit(tree)
  if (!init) throw new Error(`Missing ${name}`)
  const g = createContext(globals); new Script(ts.transpileModule(`globalThis.actual=(${init})`, { compilerOptions: { target: ts.ScriptTarget.ES2023 } }).outputText).runInContext(g); return g.actual
}
const array = (v: any) => Array.isArray(v) ? v : []
const h = (tag: any, props: any, ...children: any[]) => ({ tag, props: props || {}, children })
const nodes = (v: any): any[] => Array.isArray(v) ? v.flatMap(nodes) : v && typeof v === 'object' ? [v, ...array(v.children).flatMap(nodes)] : []
const routeGlobals: any = { URLSearchParams, routeSystem: ['settings', 'scope', 'stage-models', 'settings-runtime', 'health', 'locate', 'images', 'decisions'] }
routeGlobals.routeId = closure('routeId', routeGlobals)
routeGlobals.parseViewRoute = closure('parseViewRoute', routeGlobals)
routeGlobals.viewRouteHash = closure('viewRouteHash', routeGlobals)
const scope = 'a'.repeat(64), fact = 'b'.repeat(64)
const row = { sessionId: 'session-one', excluded: false, evidence: 'structured', factRevision: fact, project: { kind: 'project', key: 'one', name: 'Same name' } }

describe('Go original-design shell navigation and single-item interaction contracts', () => {
  it('previews a task in the chat pane without sending or changing the coordinator draft', () => {
    const calls: any[] = [], composer = { intent: 'message', draft: 'keep this text' }
    const preview = closure('previewWork', { composer, archive: false, oldDraft: false, pendingRequest: null, imageFlow: false, planReview: '', replyOpen: false, railEpoch: 'here',
      setSelectedWork: (row: any) => calls.push(row), setHomePane: (v: string) => calls.push(v), chooseActivity: (v: string) => calls.push(v) })
    preview({ id: 'ticket-1', title: 'login' })
    expect(calls).toEqual([{ id: 'ticket-1', epoch: 'here' }, 'chat', 'history'])
    expect(composer).toEqual({ intent: 'message', draft: 'keep this text' })
  })
  it('opens the task instead of changing a protected draft, archive or review', () => {
    const task = { id: 'ticket-2' }, opened: any[] = []
    for (const guard of ['archive', 'oldDraft', 'pendingRequest', 'imageFlow', 'planReview', 'replyOpen', 'target', 'origin', 'new-task']) {
      const composer = { intent: guard === 'new-task' ? 'new-task' : 'message', target: guard === 'target' ? { id: 'ticket-1' } : null, origin: guard === 'origin' ? {} : null }
      const preview = closure('previewWork', { composer, archive: false, oldDraft: false, pendingRequest: null, imageFlow: false, planReview: '', replyOpen: false, [guard]: true, openTaskRecord: (v: any) => opened.push(v) })
      preview(task); expect(opened.pop()).toBe(task)
    }
  })
  it('round-trips namespaced routes and opaque stable identities without turning them into commands', () => {
    for (const route of [{ view: 'decisions-home' }, { view: 'decisions-home', id: 'session:session:one/a' }, { view: 'decisions', id: 'session:one/a' }, { view: 'chat' }, { view: 'board' }, { view: 'ticket', id: 'ticket:one/a', tab: 'results' }, { view: 'projects', projectKey: 'project:one/a:@', sessionId: 'session:one/a', tab: 'relations' }, { view: 'projects', projectKey: 'unassigned', tab: 'sessions' }, { view: 'images' }]) expect(routeGlobals.parseViewRoute(routeGlobals.viewRouteHash(route))).toEqual(route)
    expect(routeGlobals.parseViewRoute('#go/overview')).toEqual({ view: 'chat' })
    for (const hash of ['', '#host/panel', '#go/unknown', '#go/ticket?id=https%3A%2F%2Fevil', '#go/projects?project=bad&session=one', '#go/projects?session=one', '#go/projects?project=project%3Aone&session=https%3A%2F%2Fevil', '#go/projects?project=project%3Aone&project=project%3Atwo', '#go/chat?actor=one', '#go/' + 'x'.repeat(1800)]) expect(routeGlobals.parseViewRoute(hash)).toEqual({ view: 'chat' })
    expect(routeGlobals.parseViewRoute('#go/projects?project=project%3Aone&tab=results')).toEqual({ view: 'projects', projectKey: 'project:one' })
  })
  it('returns to the exact source of a task across tabs, without leaving Go or restoring a stale session', () => {
    const g: any = { ...routeGlobals, routeWriting: { current: false }, returnTrail: { current: [] }, epochRef: { current: 'one' }, viewRoute: { view: 'chat' }, window: { location: { hash: '#go/chat' } } }
    g.rememberSource = closure('rememberSource', g); g.sourceRoute = closure('sourceRoute', g)
    const visit = (row: any) => { g.rememberSource(g.viewRoute, row); g.viewRoute = row }
    g.routeHandler = { current: visit }; const up = closure('returnToSource', g)
    const project = { view: 'projects', projectKey: 'project:one', sessionId: 'session-one', tab: 'progress' }
    visit(project); visit({ view: 'decisions', id: 'session-one' })
    expect(g.sourceRoute()).toEqual(project)
    up({ view: 'decisions-home' }); expect(g.viewRoute).toEqual(project)
    const inbox = { view: 'decisions-home', id: 'approval:a' }; visit(inbox)
    visit({ view: 'ticket', id: 'work-1', tab: 'approvals' }); visit({ view: 'ticket', id: 'work-1', tab: 'results' })
    up({ view: 'board' }); expect(g.viewRoute).toEqual(inbox); expect(g.window.location.hash).toBe('#go/inbox?id=approval%3Aa')
    up({ view: 'decisions-home' }); expect(g.viewRoute).toEqual(project)
    visit({ view: 'board' }); visit({ view: 'ticket', id: 'work-1' }); g.epochRef.current = 'new'
    expect(g.sourceRoute()).toBeNull(); up({ view: 'board' }); expect(g.viewRoute).toEqual({ view: 'board' })
  })
  it('publishes only one view route and keeps browser hash synchronization idempotent', () => {
    const routes: any[] = [], closes: boolean[] = [], location = { hash: '#go/overview' }
    const g: any = { ...routeGlobals, rememberSource: () => {}, navigationGeneration: { current: 0 }, viewRouteRef: { current: { view: 'overview' } }, routeWriting: { current: false }, setViewRoute: (v: any) => routes.push(v), closeDrawer: () => closes.push(true), window: { location } }
    const sync = closure('syncViewRoute', g)
    sync({ view: 'chat' }); expect(location.hash).toBe('#go/chat'); expect(g.viewRouteRef.current.view).toBe('chat'); expect(closes).toEqual([true])
    expect(g.navigationGeneration.current).toBe(1); sync({ view: 'chat' }); expect(g.navigationGeneration.current).toBe(1)
    g.routeWriting.current = true; sync({ view: 'projects' }); expect(location.hash).toBe('#go/chat'); expect(routes).toHaveLength(3); expect(g.navigationGeneration.current).toBe(2)
  })
  it('starts in coordinator chat, with a workbench that keeps the same composer across panes', () => {
    const slots: any[] = []; let cursor = 0
    const React = { Fragment: 'fragment', createElement: h, useRef(v: any) { const i = cursor++; return slots[i] ||= { current: v } }, useState(v: any) { const i = cursor++; if (!(i in slots)) slots[i] = typeof v === 'function' ? v() : v; return [slots[i], (next: any) => { slots[i] = typeof next === 'function' ? next(slots[i]) : next }] }, useEffect() {}, useLayoutEffect() {} }
    const calls: any[] = [], factory = () => ({ StageModels: () => null, Health: () => null, Decisions: () => null, Projects: () => null, WorkItems: () => null, DirectorySearch: () => null, readCatalog: async () => null, projectName: () => '', scopeProjectKey: () => '' })
    const Page = createWorkspacePage(React, async (...args) => { calls.push(args) }, (v: string) => v, '', () => ({ ready: false, idle: false, actionTotal: null, actions: [], recordTotal: null, records: [], moreActions: false, moreRecords: false }), factory, factory, factory)
    const render = () => { cursor = 0; return Page() }, initial = render(), all = nodes(initial)
    expect(initial.props.className).toBe('saw-frame'); expect(all.some(v => v.props.className === 'saw-overview-host')).toBe(false)
    expect(all.find(v => v.props.className === 'saw-workspace').props.hidden).toBe(false)
    expect(all.find(v => v.props.className === 'saw-rail').props.hidden).toBe(false)
    all.find(v => v.props.className === 'saw-btn saw-rail-toggle').props.onClick({ currentTarget: {} })
    const rail = nodes(nodes(render()).find(v => v.props.className === 'saw-drawer'))
    expect(rail.filter(v => v.tag === 'details').map(v => [v.children[0].children[0], v.props.open])).toEqual([['wGoWorkPreview', true], ['wGoDecisionsPreview', true], ['wGoProjects', false]])
    expect(rail.some(v => ['form', 'textarea', 'input'].includes(v.tag))).toBe(false)
    expect(rail.some(v => v.children.includes('wWorkDecisionsUnknown'))).toBe(true)
    expect(all.some(v => v.props.className === 'saw-compose-recipient' && v.children.includes('wGoCoordinatorRecipient'))).toBe(true)
    expect(all.some(v => v.props.className === 'saw-compose-modes')).toBe(false)
    expect(all.some(v => v.children.includes('wGoConversation'))).toBe(true)
    const pane = (key: string, tree: any[]) => tree.find(v => v.tag === 'button' && v.children.includes(key))
    expect(pane('wGoWorkDetails', rail).props['aria-pressed']).toBe(true)
    pane('wGoEnvironment', rail).props.onClick()
    const device = nodes(render())
    expect(device.some(v => v.props.className === 'saw-env')).toBe(true)
    expect(device.filter(v => v.props.id === 'saw-draft')).toHaveLength(1)
    pane('wGoWorkDetails', device).props.onClick()
    const sidebar = all.find(v => v.props.className === 'saw-sidebar'), board = nodes(sidebar).find(v => v.tag === 'button' && v.props.key === 'board')
    board.props.onClick(); const after = nodes(render()); expect(after.find(v => v.props.className === 'saw-workspace').props['data-mobile-tab']).toBe('board'); expect(after.filter(v => v.props.id === 'saw-draft')).toHaveLength(1); expect(calls).toEqual([])
  })
  it('formats durable assistant Markdown in history and the reply inspector, without changing literal rows', () => {
    const markdown = ['**验收结果**：`sample_id`', '', '- 第一项', '- 第二项', '', '1. 后续', '', '```sql', 'SELECT 1;', '```'].join('\n')
    const assistant = { id: 'reply', kind: 'assistant', text: markdown }
    const original = { id: 'input', kind: 'user', text: '**保留原话**', stage: 'accepted' }
    const system = { id: 'notice', kind: 'notice', text: '**保留通知**' }
    const fixtures = new Map<number, any>([[0, { epoch: 'epoch' }], [2, { epoch: { items: [original, assistant, system], latestAssistant: assistant } }], [4, 'epoch'], [28, true]])
    let hook = 0
    const React = { Fragment: 'fragment', createElement: h, useRef(v: any) { hook++; return { current: v } }, useState(v: any) { const index = hook++; return [fixtures.has(index) ? fixtures.get(index) : v, () => {}] }, useEffect() {}, useLayoutEffect() {} }
    const instantiate = (v: any): any => Array.isArray(v) ? v.map(instantiate) : v?.tag ? typeof v.tag === 'function' ? instantiate(v.tag(v.props)) : { ...v, children: instantiate(v.children) } : v
    const page = createWorkspacePage(React, async () => { throw new Error('render must not request or send') }, (v: string) => v, '')
    const rendered = nodes(instantiate(page())), get = (className: string) => rendered.find(v => v.props.className === className)
    const assistantRow = get('saw-message saw-message-assistant')
    for (const subtree of [assistantRow, get('saw-inspector-scroll')]) {
      expect(subtree).toBeDefined()
      expect(nodes(subtree).some(v => v.tag === 'strong' && v.children.includes('验收结果'))).toBe(true)
      expect(nodes(subtree).some(v => v.tag === 'code' && v.children.includes('sample_id'))).toBe(true)
      expect(nodes(subtree).some(v => v.tag === 'ul')).toBe(true)
      expect(nodes(subtree).some(v => v.tag === 'ol')).toBe(true)
      expect(nodes(subtree).some(v => v.tag === 'pre' && nodes(v).some(x => x.tag === 'code' && x.children.join('').trim() === 'SELECT 1;'))).toBe(true)
    }
    expect(nodes(get('saw-message saw-message-user')).some(v => v.children.includes(original.text))).toBe(true)
    expect(nodes(get('saw-message saw-message-notice')).some(v => v.children.includes(system.text))).toBe(true)
    expect(assistant.text).toBe(markdown)
  })
  it('renders only the explicitly selected inbox body, never every approval or answer form', () => {
    const rendered: string[] = [], selected: any[] = [], g: any = { ...routeGlobals, h, React: { Fragment: 'fragment' }, array, tr: (v: string) => v, displayTitle: (v: string) => v, systemData: { 'decisions-home': { items: [{ id: 'approval-one', summary: 'First' }, { id: 'approval-two', summary: 'Second' }] } }, sessionWorkPages: { included: { items: [], revision: scope } }, sessionWork: { items: [{ ...row, evidence: 'structured', decision: 'Retained Host question' }], revision: scope }, pendingPlans: [{ planId: 'plan-one', brief: { goal: 'Plan' } }], viewRoute: { view: 'decisions-home' }, sessionWorkError: '', sessionWorkBusy: '', systemBusy: { current: false }, inboxBusy: { current: false }, button: (label: string, click: any) => h('button', { onClick: click }, label), syncViewRoute: (route: any) => { selected.push(route); g.viewRoute = route }, approvalView: (v: any) => { rendered.push(v.id); return h('article', null, v.id) }, admissionView: (v: any) => { rendered.push(v.planId); return h('article', null, v.planId) }, scopeProjectName: () => 'Fixture project', sessionSourceTitle: () => 'Fixture session' }
    Object.assign(g, { owner: null, returnToSource: () => {}, approvals: g.systemData['decisions-home'].items, approvalsSnapshot: g.systemData['decisions-home'], approvalError: false, selectedDecisionRef: { current: null } })
    g.sessionDecisionRows = closure('sessionDecisionRows', g)
    const view = closure('inboxView', g)
    const first = view(); expect(rendered).toEqual([]); expect(first.props['data-selected']).toBe(false)
    nodes(first).find(v => v.props.key === 'approval:approval-two').props.onClick(); expect(selected).toEqual([{ view: 'decisions-home', id: 'approval:approval-two' }])
    expect(view().props['data-selected']).toBe(true); expect(rendered).toEqual(['approval-two'])
    g.viewRoute = routeGlobals.parseViewRoute('#go/inbox?id=session%3Asession-one')
    expect(view().props['data-selected']).toBe(true)
    expect(nodes(view()).some(v => v.children.includes('Retained Host question'))).toBe(true)
  })
  it('revalidates exact project, scope and fact before opening target questions without retargeting drafts', async () => {
    const calls: any[] = [], bindings: any[] = [], opened: string[] = [], route = { view: 'projects', projectKey: 'project:one' }
    const g: any = { ...routeGlobals, navigationGeneration: { current: 0 }, sessionWorkGeneration: { current: 0 }, inboxBusy: { current: false }, epochRef: { current: 'epoch' }, alive: { current: true }, viewRouteRef: { current: route }, scopeProjectKey: (p: any) => `project:${p.key}`, setSystemError() {}, setNotice() {}, structuredClone, setDecisionLocations: (update: any) => bindings.push(update({})), openSystem: (v: string, id: string) => opened.push(`${v}:${id}`), tr: (v: string) => v, call: async (path: string, input: any) => { calls.push({ path, input }); return { status: 'located', revision: scope, target: row, coverage: 'complete', controlAvailable: false, executionReason: 'SA_EXECUTION_BOUNDARY_UNVERIFIED' } } }
    g.openLocatedQuestions = closure('openLocatedQuestions', g)
    const inspect = closure('inspectSessionQuestions', g)
    await inspect(row, scope); expect(opened).toEqual(['decisions:session-one']); expect(bindings[0][row.sessionId].target.sessionId).toBe(row.sessionId); expect(calls[0]).toEqual({ path: 'session-locate', input: { epoch: 'epoch', text: row.sessionId, sessionId: row.sessionId, revision: scope } })
    await inspect({ ...row, excluded: true }, scope); await inspect({ ...row, factRevision: undefined }, scope); expect(calls).toHaveLength(1)
    g.call = async () => ({ status: 'located', revision: scope, target: { ...row, factRevision: 'c'.repeat(64) }, coverage: 'complete', controlAvailable: false, executionReason: 'SA_EXECUTION_BOUNDARY_UNVERIFIED' }); await inspect(row, scope); expect(opened).toHaveLength(1)
    let resolve!: (value: any) => void; g.call = () => new Promise(r => { resolve = r }); const pending = inspect(row, scope); g.viewRouteRef.current = { view: 'projects', projectKey: 'project:two' }; resolve({ status: 'located', revision: scope, target: row, coverage: 'complete', controlAvailable: false, executionReason: 'SA_EXECUTION_BOUNDARY_UNVERIFIED' }); await pending; expect(opened).toHaveLength(1)
    g.viewRouteRef.current = route; const oldScope = inspect(row, scope); g.sessionWorkGeneration.current++; resolve({ status: 'located', revision: scope, target: row, coverage: 'complete', controlAvailable: false, executionReason: 'SA_EXECUTION_BOUNDARY_UNVERIFIED' }); await oldScope; expect(opened).toHaveLength(1)
    const oldNavigation = inspect(row, scope); g.navigationGeneration.current += 2; resolve({ status: 'located', revision: scope, target: row, coverage: 'complete', controlAvailable: false, executionReason: 'SA_EXECUTION_BOUNDARY_UNVERIFIED' }); await oldNavigation; expect(opened).toHaveLength(1)
    expect(source).toContain("setDecisionLocations({})\n            resetScope(); resetLocate()")
  })
  it('keeps occupied drafts, recreate origins and image attachments out of explicit ticket retargeting', () => {
    for (const state of [{ draft: 'unsent words' }, { pending: { requestId: 'pending' } }, { target: { id: 'original' } }, { origin: { id: 'source' } }, { images: [{ id: 'image' }] }, { hashing: true }]) {
      const updates: any[] = [], notices: string[] = [], initial = { draft: '', pending: null, target: null, origin: null, ...state }
      const g: any = { array, composerRef: { current: initial }, epochRef: { current: 'epoch' }, draftEpochRef: { current: 'epoch' }, imageBusyRef: { current: (state as any).hashing || null }, imageDraftsRef: { current: { epoch: { items: (state as any).images || [] } } }, tr: (v: string) => v, setNotice: (v: string) => notices.push(v), updateComposer: (v: any) => updates.push(v) }
      closure('supplement', g)({ id: 'another-ticket' }); expect(updates).toEqual([]); expect(notices).toEqual(['ResolveDraftFirst']); expect(g.composerRef.current).toBe(initial)
    }
  })
  it('exposes the same model selector in the Go header and Settings without duplicating its controls', () => {
    const section = (name: string) => source.split(`className: '${name}'`)[1] || ''
    expect(section('saw-top-actions').split("className: 'saw-main-body'")[0]).toContain('home ? chatPicker() : null')
    expect(section('saw-compose-toolbar')).toContain('!home && showComposer ? chatPicker() : null')
    const layout = closure('systemContent', { system: 'settings', systemData: {}, h, tr: (v: string) => v, scopeSettingsEntry: () => null,
      button: (k: string) => h('button', {}, k), chatPicker: () => h('select', { id: 'go-assistant-model' }) })()
    const items = nodes(layout)
    expect(items.filter(v => v.props.id === 'go-assistant-model')).toHaveLength(1)
    expect(items.findIndex(v => v.children.includes('GoAssistantModel'))).toBeLessThan(items.findIndex(v => v.children.includes('GoStageModels')))
  })
  it('selects an exact provider/model and waits for the Host read-back without sending a draft', async () => {
    const entry = { provider: 'local', model: 'next-model', name: 'Next' }, next = { provider: entry.provider, model: entry.model }
    const g: any = { modelPanel: null, array, tr: (key: string) => key, epochRef: { current: 'go' }, modelLock: { current: false }, sendBusy: { current: false },
      composerRef: { current: { draft: 'unsubmitted' } }, historyRef: { current: 'go' }, draftEpochRef: { current: 'go' },
      modelSequence: { current: 0 }, alive: { current: true }, workspaceRef: { current: { model: { revision: 'a' } } },
      setWorkspace: vi.fn(), setModelMenu: (v: any) => { g.modelPanel = v }, poke: { current: vi.fn() },
      call: vi.fn(async (_key: string, input: any) => input.action === 'list' ? { revision: 'a', items: [entry] } : { revision: 'b', current: next }) }
    const refresh = closure('refreshChatModels', g)
    await refresh(); const apply = refresh(g.modelPanel.items[0])
    expect(g.modelLock.current).toBe(true); expect(g.setWorkspace).not.toHaveBeenCalled()
    await apply; expect(g.modelLock.current).toBe(false)
    expect(g.call.mock.calls).toEqual([['chat-model', { action: 'list', epoch: 'go' }], ['chat-model', { action: 'select', epoch: 'go', revision: 'a', ...next }]])
    expect(g.workspaceRef.current.model.current).toEqual(next); expect(g.modelPanel.saved).toBe('b')
    expect(g.composerRef.current).toEqual({ draft: 'unsubmitted' })
  })
  it('explains model locks and keeps the full selection available beyond the compact button', () => {
    const g: any = { h, tr: (key: string) => key, workspace: { epoch: 'go', model: { revision: '1' } },
      chatModel: { provider: 'long-provider', model: 'long-model' }, modelPanel: { loading: true }, modelLocked: false,
      sending: false, pendingRequest: null, archive: false, oldDraft: false, imageFlow: false, composer: {}, planReview: null, replyOpen: false,
      button: (title: string, onClick: any, disabled: boolean, props: any) => h('button', { ...props, disabled }, title) }
    const picker = closure('chatPicker', g)
    expect(nodes(picker()).find(v => v.tag === 'strong').children[0]).toContain('long-provider / long-model')
    for (const [state, hint] of [['archive', 'GoChatHistory'], ['imageFlow', 'GoChatImage'], ['pendingRequest', 'GoChatPending'], ['sending', 'GoChatBusy']] as const) {
      g[state] = true
      const rows = nodes(picker()), control = rows.find(v => v.tag === 'button')
      expect(control.props.disabled).toBe(true)
      expect(rows.find(v => v.props.id && v.props.id === control.props['aria-describedby']).children).toContain(hint)
      g[state] = false
    }
  })
  it('does not send a message or replace the draft during a chat model switch', async () => {
    const send = vi.fn(), draft = { draft: 'keep the unfinished prompt', pending: null }
    const submit = closure('submit', { sendBusy: { current: false }, modelLock: { current: true }, epochRef: { current: 'go' }, composerRef: { current: draft }, call: send })
    await submit(); expect(send).not.toHaveBeenCalled(); expect(draft).toEqual({ draft: 'keep the unfinished prompt', pending: null })
  })
  it('refuses to send a new text command while an image is attached or still hashing', async () => {
    for (const hashing of [false, true]) {
      const notices: string[] = [], g: any = { array, tr: (v: string) => v, sendBusy: { current: false }, modelLock: { current: false }, epochRef: { current: 'epoch' }, composerRef: { current: { pending: null } }, imageDraftsRef: { current: { epoch: { items: hashing ? [] : [{ id: 'image' }] } } }, imageBusyRef: { current: hashing ? {} : null }, setNotice: (v: string) => notices.push(v) }
      await closure('submit', g)(); expect(notices).toEqual(['GoImageSendBlocked']); expect(g.composerRef.current.pending).toBeNull()
    }
  })
})
