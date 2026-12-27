/** Serialized into the client runtime: all helpers stay inside the factory, with no imports. */
export function createGoProjects(React: any, request: (path: string, body: any, signal?: AbortSignal) => Promise<any>, t: any) {
  const h = React.createElement
  const strings: Record<string, string> = {
    SearchDirectory: "项目与会话",
    DirectoryHint: "仅匹配可见项目名、会话标题和结构化目标。只读搜索，不唤醒会话。",
    DirectoryMore: "继续搜索更多会话",
    DirectoryEmpty: "已检索范围内没有匹配的项目或会话。",
    DirectoryPartial: "结果不完整，部分来源不可用。",
    DirectoryFailure: "范围已变更或无法核实，请刷新搜索。",
    SearchRetry: "刷新搜索",
    Projects: '项目', Intro: '从可信 Host 项目索引查看当前工作观察与原会话；浏览不改变对话草稿或发送目标。',
    Refresh: '刷新项目与范围', MoreProjects: '加载更多项目', MoreSessions: '加载更多会话', BackProjects: '返回项目集合', BackWork: '返回项目工作', OpenProject: '进入项目', OpenObservation: '查看当前工作观察', OpenSession: '查看原会话上下文', Inspect: '核对当前目标（不执行）',
    Work: '事项观察', Sessions: '关联会话', Overview: '概览', Progress: '进展', Relations: '关联', Results: '结果',
    Untitled: '未命名项目', UntitledSession: '未提供会话标题', Unassigned: '未归属', Unknown: '归属暂不可用',
    Loading: '加载中…', Failed: '读取失败；已加载内容仅为上次观察，可能过期。未自动重试，可显式刷新项目与范围。', Changed: '范围或项目事实版本已变化，旧内容已失效；请刷新项目与范围。', Invalid: 'Host 数据不完整或与当前项目不一致；未发布正文，请刷新核实。',
    Partial: '部分范围尚未核实；已加载内容不代表全部项目或工作。', Empty: '暂无项目',
    NotLoadedProject: '当前项目不在已加载索引中。它可能在下一页、已删除或无权访问；不能按标题猜归属。',
    UnknownProject: '项目归属未知，禁止读取工作正文。请刷新可信项目索引；不能按名称或目录猜归属。',
    Excluded: '该项目已排除；不读取或展示工作正文。排除不代表停止原会话，恢复请到设置的管理范围操作，再刷新核实。',
    MissingProject: '当前会话尚无已核实的项目引用。请返回项目索引核对归属；不会跨项目搜正文或按标题匹配。',
    NotLoadedSession: '当前会话不在已加载的纳入页中。可继续分页或刷新核实；也可能已移动、排除、删除或无权访问。',
    ObservationIntro: '这里是有结构化目标的当前工作观察，不另建 Ticket，也不假定一个会话永远只处理一个事项。会话数量不是事项总数。',
    ObservationEmpty: '暂无工作目标，可查看关联会话。',
    SessionIntro: '这里只列实际的原会话上下文，不复制成额外事项实体。运行状态不等于业务结果。',
    SessionEmpty: '暂无会话', NoObjective: '此会话暂无工作目标。',
    CurrentObservation: '当前工作', Objective: '结构化目标', Done: '已报告完成步骤（不是验收证明）', Current: '当前进展', Next: '下一步', Blocker: '阻塞', Decision: '原会话问题观察（不是操作审批）',
    MissingFact: '暂未取得可靠事实', NoTimeline: '仅显示当前进度。',
    ApprovalGap: '操作审批请回原会话查看。',
    ResultGap: '结果尚未验收。', NoResult: '暂无结果。', GoalComplete: '目标自报完成（未验收）', Unverified: '有结果摘要（未核实）',
    RelationGap: '仅显示所属项目和原会话。',
    OriginalSession: '原会话', ProjectRelation: '所属项目', Runtime: '会话运行状态', Running: '运行中', Idle: '空闲', Unavailable: '不可用', UnknownState: '未知',
    Observed: '观察时间', Revision: '范围事实版本', FactRevision: '会话事实版本', StableId: '稳定标识', CatalogCount: '已加载项目', IncludedCount: '纳入会话 / 全部会话', SessionCount: '会话', ObservationCount: '工作目标',
    Inactive: '当前视图已停用，不读取或保留工作正文。', NoEpoch: '工作区尚未就绪，暂不读取。',
  }
  const tr = (key: string): string => { const id = `w${key === 'Projects' ? 'Projects' : `Projects${key}`}`; try { const value = typeof t === 'function' ? t(id) : null; if (typeof value === 'string' && value && value !== id) return value } catch {} return strings[key] || key }
  const id = (v: any) => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:@/-]{0,199}$/.test(v) && !v.includes('://')
  const hash = (v: any) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
  const count = (v: any) => Number.isSafeInteger(v) && v >= 0
  const cursorValid = (v: any) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,512}$/.test(v)
  const array = (v: any): any[] => Array.isArray(v) ? v : []
  const scopeProjectKey = (row: any): string => row?.kind === 'project' && id(row.key) ? `project:${row.key}` : ['unassigned', 'unknown'].includes(row?.kind) && row.key === row.kind ? row.kind : ''
  const projectName = (row: any) => row?.kind === 'project' ? typeof row.name === 'string' && row.name.trim() && row.name.trim() !== row.key && !/^[a-f0-9]{8}-[a-f0-9-]{27,}$/i.test(row.name.trim()) ? row.name : tr('Untitled') : tr(row?.kind === 'unassigned' ? 'Unassigned' : 'Unknown')
  const sessionName = (row: any) => typeof row?.title === 'string' && row.title.trim() ? row.title : tr('UntitledSession')
  const text = (v: any) => typeof v === 'string' && v.trim() ? v : tr('MissingFact')
  const runtime = (v: any) => tr(v === 'running' ? 'Running' : v === 'idle' ? 'Idle' : v === 'unavailable' ? 'Unavailable' : 'UnknownState')
  const objective = (row: any) => row?.evidence === 'structured' && typeof row.objective === 'string' && !!row.objective.trim()
  const button = (label: string, onClick: any, disabled = false, extra: any = {}) => h('button', { type: 'button', className: 'saw-btn', disabled, onClick, ...extra }, tr(label))
  const fact = (label: string, value: any) => h('div', { className: 'saw-work-fact' }, h('h4', null, tr(label)), h('p', null, text(value)))
  const validatePage = (data: any, prior: any, more: boolean) => {
    if (!data || !['ready', 'partial'].includes(data.state) || !hash(data.revision) || !count(data.sampledAt) || !Array.isArray(data.items) || data.items.length > 20 || !count(data.total) || typeof data.hasMore !== 'boolean' || data.hasMore && (!cursorValid(data.next) || more && data.next === prior?.next) || !data.hasMore && data.next !== undefined) throw new Error('invalid')
    if (more && (!prior || data.revision !== prior.revision || data.total !== prior.total)) throw new Error('changed')
  }
  const readCatalog = async (epoch: string, signal: AbortSignal, prior: any = null, focusProject?: string) => {
    const data = await request('session-work', { action: 'projects', epoch, limit: 20, ...(focusProject ? { focusProject } : {}), ...(prior ? { cursor: prior.next } : {}) }, signal)
    validatePage(data, prior, !!prior)
    if (data.items.some((row: any) => !scopeProjectKey(row) || typeof row.excluded !== 'boolean' || !count(row.sessionTotal) || !count(row.includedTotal) || row.includedTotal > row.sessionTotal || row.kind === 'project' && typeof row.name !== 'string') || new Set(data.items.map(scopeProjectKey)).size !== data.items.length) throw new Error('invalid')
    const items = [...array(prior?.items), ...data.items]
    if (new Set(items.map(scopeProjectKey)).size !== items.length || items.length > data.total || data.hasMore && (!data.items.length || items.length >= data.total) || !data.hasMore && items.length !== data.total) throw new Error('invalid')
    return { ...data, items }
  }
  const initial = () => ({ catalog: null as any, page: null as any, busy: null as any, attempted: null as any, error: '', stale: false, sequence: 0 })
  function Projects(props: { epoch: string; active: boolean; scopeRevision?: string; projectKey?: string; sessionId?: string; tab?: string; onNavigate: (view: { projectKey?: string; sessionId?: string; tab?: string }) => void; onInspectTarget?: (row: any, revision: string) => void }) {
    const [, repaint] = React.useState(0)
    const ref = React.useRef(null as any)
    const projectKey = props.projectKey || '', sessionId = props.sessionId || ''
    const target = JSON.stringify([projectKey, sessionId, props.tab || ''])
    if (!ref.current) ref.current = { epoch: props.epoch, active: props.active, scope: props.scopeRevision, target, generation: 0, alive: true, state: initial() }
    const p = ref.current
    // Render-time revocation prevents even a single frame of old-scope正文 and kills old closures.
    if (p.epoch !== props.epoch || p.active !== props.active || p.scope !== props.scopeRevision) {
      p.state.busy?.controller.abort(); p.generation++; p.state = initial()
      p.epoch = props.epoch; p.active = props.active; p.scope = props.scopeRevision; p.target = target
    } else if (p.target !== target) {
      p.state.busy?.controller.abort(); p.state.busy = null; p.generation++; p.target = target; p.state.error = ''
      if (p.state.page?.projectKey !== projectKey || sessionId && !array(p.state.page?.items).some(row => row.sessionId === sessionId)) p.state.page = null
      if (projectKey && !array(p.state.catalog?.items).some(row => scopeProjectKey(row) === projectKey)) p.state.catalog = null
    }
    const s = p.state, generation = p.generation, epoch = props.epoch
    const current = () => p.alive && p.active && !!epoch && p.epoch === epoch && p.generation === generation && p.state === s && p.target === target
    const change = (update: () => void) => { if (current()) { update(); repaint((v: number) => v + 1) } }
    React.useEffect(() => { p.alive = true; return () => { p.alive = false; p.state.busy?.controller.abort(); p.state.busy = null } }, [])
    const failClosed = (message: string) => { s.catalog = null; s.page = null; s.stale = true; s.error = tr(message) }
    const run = async (kind: string, action: (signal: AbortSignal, valid: () => boolean) => Promise<void>) => {
      if (!current() || s.busy) return
      const op = { kind, controller: new AbortController() }; s.busy = op; change(() => { s.error = '' })
      const valid = () => current() && s.busy === op && !op.controller.signal.aborted
      try { await action(op.controller.signal, valid) }
      catch (error: any) { if (valid()) change(() => { if (error?.status === 409 || error?.message === 'changed') failClosed('Changed'); else if (error?.message === 'invalid') failClosed('Invalid'); else s.error = tr('Failed') }) }
      finally { if (s.busy === op) { s.busy = null; if (current()) repaint((v: number) => v + 1) } }
    }
    const readProjects = (more = false) => {
      const old = s.catalog, cursor = more ? old?.next : undefined
      if (!current() || s.busy || more && (!old?.hasMore || !cursorValid(cursor))) return
      // A full refresh invalidates facts before the network boundary, not on its reply.
      if (!more) { s.catalog = null; s.page = null; s.attempted = null; s.stale = false; s.sequence++; repaint((v: number) => v + 1) }
      return run('projects', async (signal, valid) => {
        const data = await readCatalog(epoch, signal, more ? old : null, more ? old?.focusProject : projectKey && projectKey !== 'unknown' ? projectKey : undefined)
        if (valid()) change(() => { s.catalog = { ...data, focusProject: more ? old?.focusProject : projectKey && projectKey !== 'unknown' ? projectKey : undefined }; s.stale = false })
      })
    }
    const selectedProject = () => array(s.catalog?.items).find(row => scopeProjectKey(row) === projectKey)
    const readSessions = (more = false) => {
      const project = selectedProject(), catalog = s.catalog, old = s.page, cursor = more ? old?.next : undefined
      if (!current() || s.busy || s.stale || !catalog || !projectKey || !project || project.excluded || project.kind === 'unknown' || more && (!old?.hasMore || old.projectKey !== projectKey || old.revision !== catalog.revision || !cursorValid(cursor))) return
      s.attempted = JSON.stringify([target, catalog.revision, s.sequence])
      return run('sessions', async (signal, valid) => {
        const focusSession = more ? old?.focusSession : sessionId || undefined
        const data = await request('session-work', { action: 'list', epoch, view: 'included', projectKey, limit: 20, ...(focusSession ? { focusSession } : {}), ...(cursor ? { cursor } : {}) }, signal)
        if (!valid() || s.catalog !== catalog || selectedProject() !== project) return
        if (data?.state === 'unavailable') throw new Error('unavailable')
        validatePage(data, old, more)
        if (data.revision !== catalog.revision) throw new Error('changed')
        if (data.scope !== 'current-host' || data.defaultIncluded !== true || data.items.some((row: any) => !id(row?.sessionId) || scopeProjectKey(row.project) !== projectKey || row.excluded !== false || row.exclusionReason !== undefined || typeof row.title !== 'string' || !['structured', 'missing', 'unavailable'].includes(row.evidence) || !['running', 'idle', 'unavailable', 'unknown'].includes(row.runtime) || !count(row.observedAt) || row.approvalCoverage !== 'unavailable' || row.factRevision !== undefined && !hash(row.factRevision) || row.done !== undefined && (!Array.isArray(row.done) || !row.done.every((v: any) => typeof v === 'string')) || row.result !== undefined && (!['goal-complete', 'unverified'].includes(row.result?.state) || row.result.acceptanceVerified !== false)) || new Set(data.items.map((row: any) => row.sessionId)).size !== data.items.length) throw new Error('invalid')
        const prior = more ? old.items : []
        if (data.items.some((row: any) => prior.some((other: any) => other.sessionId === row.sessionId)) || prior.length + data.items.length > data.total || data.hasMore && (!data.items.length || prior.length + data.items.length >= data.total) || !data.hasMore && prior.length + data.items.length !== data.total) throw new Error('invalid')
        change(() => { s.page = { ...data, projectKey, focusSession, items: [...prior, ...data.items] } })
      })
    }
    const project = selectedProject()
    const tab = sessionId ? ['overview', 'progress', 'relations', 'results'].includes(props.tab || '') ? props.tab! : 'overview' : ['work', 'sessions'].includes(props.tab || '') ? props.tab! : 'work'
    React.useEffect(() => { if (current() && !s.catalog && !s.stale && !s.busy) void readProjects() }, [epoch, props.active, props.scopeRevision, target])
    React.useEffect(() => { if (current() && project && !project.excluded && project.kind !== 'unknown' && !s.page && !s.stale && !s.busy && s.attempted !== JSON.stringify([target, s.catalog.revision, s.sequence])) void readSessions() }, [epoch, props.active, props.scopeRevision, target, s.catalog, s.sequence, s.busy])
    const navigate = (view: any) => { if (current()) props.onNavigate(view) }
    const safeRow = (row: any) => current() && !s.stale && s.catalog?.revision === s.page?.revision && s.page?.projectKey === projectKey && selectedProject() && !selectedProject().excluded && selectedProject().kind !== 'unknown' && s.page.items.includes(row) && row.excluded === false && scopeProjectKey(row.project) === projectKey
    const inspect = (row: any) => { if (safeRow(row) && row.evidence !== 'unavailable' && hash(row.factRevision)) props.onInspectTarget?.(row, s.page.revision) }
    const reference = (row: any) => {
      const raw = String(row.key), all = array(s.catalog?.items); let length = Math.min(8, raw.length)
      while (length < raw.length && all.some(other => other.key !== raw && String(other.key).startsWith(raw.slice(0, length)))) length++
      return raw.slice(0, length)
    }
    const identity = (row: any) => h('details', null, h('summary', null, tr('StableId')), h('code', null, row?.sessionId || scopeProjectKey(row)))
    const timestamp = (value: any) => { try { return new Date(value).toISOString() } catch { return tr('UnknownState') } }
    const observed = (row: any) => h('p', { className: 'saw-meta' }, `${tr('Observed')}: ${timestamp(row.observedAt)}`)
    const tabs = (kind: string, entries: string[]) => h('nav', { className: `saw-${kind}-tabs`, 'aria-label': tr(kind === 'work' ? 'CurrentObservation' : 'Projects') }, ...entries.map(value => button(value[0]!.toUpperCase() + value.slice(1), () => navigate({ projectKey, ...(sessionId ? { sessionId } : {}), tab: value }), false, { key: value, 'aria-current': value === tab ? 'page' : undefined })))
    const busy = !!s.busy
    const header = h('header', { className: 'saw-heading' }, h('h2', { tabIndex: -1 }, project ? projectName(project) : tr('Projects')), h('div', { className: 'saw-actions' }, (projectKey || sessionId) && button('BackProjects', () => navigate({})), button('Refresh', () => readProjects(), busy || !props.active || !epoch)))
    let body: any
    if (!props.active || !epoch) body = h('p', { role: 'status' }, tr(props.active ? 'NoEpoch' : 'Inactive'))
    else if (!projectKey && sessionId) body = h('aside', { role: 'status' }, tr('MissingProject'))
    else if (!projectKey) body = h('div', null, s.catalog && h('p', null, `${tr('CatalogCount')}: ${s.catalog.items.length} / ${s.catalog.total}`), h('div', { className: 'saw-project-collection' }, ...array(s.catalog?.items).filter(row => !row.excluded).map(row => h('article', { className: 'saw-project-card', key: scopeProjectKey(row) }, h('h3', null, projectName(row)), h('small', null, `#${reference(row)}`), h('p', null, `${tr('IncludedCount')}: ${row.includedTotal} / ${row.sessionTotal}`), identity(row), row.kind === 'unknown' && h('p', null, tr('UnknownProject')), button('OpenProject', () => navigate({ projectKey: scopeProjectKey(row), tab: 'work' }), false, { 'aria-label': `${tr('OpenProject')} ${projectName(row)} #${reference(row)}` })))), s.catalog && !s.catalog.items.some((row: any) => !row.excluded) && h('p', null, tr('Empty')), s.catalog?.hasMore && button('MoreProjects', () => readProjects(true), busy))
    else if (!project) body = h('aside', { role: 'status' }, tr(projectKey === 'unknown' ? 'UnknownProject' : 'NotLoadedProject'), s.catalog?.hasMore && button('MoreProjects', () => readProjects(true), busy))
    else if (project.excluded || project.kind === 'unknown') body = h('aside', { role: 'status' }, tr(project.excluded ? 'Excluded' : 'UnknownProject'))
    else {
      const page = s.page?.projectKey === projectKey && s.page?.revision === s.catalog?.revision ? s.page : null
      const rows = array(page?.items), rawRow = rows.find(value => value.sessionId === sessionId), row = rawRow && rawRow.evidence === 'unavailable' ? { sessionId: rawRow.sessionId, title: rawRow.title, project: rawRow.project, runtime: rawRow.runtime, observedAt: rawRow.observedAt, evidence: rawRow.evidence } : rawRow, observations = rows.filter(objective)
      const coverage = h('div', { className: 'saw-meta' }, page && h('p', null, `${tr('SessionCount')}: ${rows.length} / ${page.total}`), tab === 'work' && h('p', null, `${tr('ObservationCount')}: ${observations.length}`), page?.hasMore && button('MoreSessions', () => readSessions(true), busy), h('details', null, h('summary', null, tr('Revision')), h('code', null, page?.revision || s.catalog.revision)))
      if (sessionId) {
        body = h('div', { className: 'saw-work-detail' }, button('BackWork', () => navigate({ projectKey, tab: 'work' })), !row ? h('aside', { role: 'status' }, tr('NotLoadedSession')) : h('div', null, h('h3', null, objective(row) ? row.objective : sessionName(row)), h('p', null, tr('CurrentObservation')), tabs('work', ['overview', 'progress', 'relations', 'results']), !objective(row) && h('p', { role: 'note' }, tr('NoObjective')),
          tab === 'overview' && h('section', { className: 'saw-work-summary' }, fact('Objective', objective(row) ? row.objective : null), fact('Current', row.progress), fact('Next', row.nextAction), fact('Blocker', row.blocker), h('p', null, `${tr('Runtime')}: ${runtime(row.runtime)}`)),
          tab === 'progress' && h('section', { className: 'saw-work-summary' }, h('p', null, tr('NoTimeline')), h('h4', null, tr('Done')), row.evidence === 'structured' && array(row.done).length ? h('ul', null, ...row.done.map((done: string, i: number) => h('li', { key: i }, done))) : h('p', null, tr('MissingFact')), fact('Current', row.progress), fact('Next', row.nextAction), fact('Blocker', row.blocker), fact('Decision', row.decision)),
          tab === 'relations' && h('section', { className: 'saw-work-summary' }, fact('ProjectRelation', projectName(project)), fact('OriginalSession', sessionName(row)), identity(row), button('OpenSession', () => navigate({ projectKey, tab: 'sessions' }))),
          tab === 'results' && h('section', { className: 'saw-work-summary' }, h('p', { role: 'note' }, tr('ResultGap')), row.evidence === 'structured' && row.result ? h('div', null, h('h4', null, tr(row.result.state === 'goal-complete' ? 'GoalComplete' : 'Unverified')), h('p', null, text(row.result.summary))) : h('p', null, tr('NoResult'))),
          observed(row), h('p', { role: 'note' }, tr('ApprovalGap')), identity(row), row.factRevision && h('details', null, h('summary', null, tr('FactRevision')), h('code', null, row.factRevision)), props.onInspectTarget && button('Inspect', () => inspect(row), row.evidence === 'unavailable' || !hash(row.factRevision))), coverage)
      } else body = h('div', null, tabs('project', ['work', 'sessions']), tab === 'work' && h(WorkItems, { key: projectKey, epoch: props.epoch, active: props.active, scope: projectKey, revision: s.catalog?.revision, onNavigate: navigate }), h('div', null, h('div', { className: 'saw-work-list' }, ...(tab === 'work' ? observations : rows).map(value => tab === 'work' ? h('button', { type: 'button', className: 'saw-work-row', key: value.sessionId, onClick: () => { if (safeRow(value)) navigate({ projectKey, sessionId: value.sessionId, tab: 'overview' }) } }, h('strong', null, value.objective), h('p', null, text(value.progress)), h('span', null, runtime(value.runtime)), observed(value)) : h('article', { className: 'saw-work-row', key: value.sessionId }, h('h3', null, sessionName(value)), h('small', null, `#${value.sessionId.slice(0, 8)}`), h('p', null, `${tr('Runtime')}: ${runtime(value.runtime)}`), observed(value), identity(value), button('OpenObservation', () => { if (safeRow(value)) navigate({ projectKey, sessionId: value.sessionId, tab: 'overview' }) }), props.onInspectTarget && button('Inspect', () => inspect(value), value.evidence === 'unavailable' || !hash(value.factRevision))))), page && !(tab === 'work' ? observations : rows).length && h('p', null, tr(tab === 'work' ? 'ObservationEmpty' : 'SessionEmpty')), coverage))
    }
    return h('section', { className: 'saw-section saw-projects', 'aria-busy': busy, onKeyDown: (event: any) => { if (event.key === 'Escape' && (projectKey || sessionId) && current()) { event.preventDefault(); event.stopPropagation(); navigate(sessionId && projectKey ? { projectKey, tab: 'work' } : {}) } } }, header, busy && h('p', { role: 'status' }, tr('Loading')), s.error && h('p', { role: 'alert' }, s.error), (s.catalog?.state === 'partial' || s.page?.state === 'partial') && h('p', { role: 'note' }, tr('Partial')), body)
  }
  /** Read-only owner view. Never turns a search hit or a receipt into an execution command. */
  function DirectorySearch(props: { epoch: string; active: boolean; revision?: string; query: string; onNavigate: (route: any) => void }) {
    const q = props.query.trim(), enabled = !!(props.active && props.epoch && q && hash(props.revision))
    const key = JSON.stringify([props.epoch, props.revision, q, enabled])
    const ref = React.useRef(null as any), [, paint] = React.useState(0)
    if (!ref.current || ref.current.key !== key) ref.current = { key, busy: null, items: [], next: null, error: false, partial: false }
    const state = ref.current
    const read = async (more = false) => {
      if (!enabled || ref.current !== state || !state.alive || state.busy || more && !state.next) return
      const op = new AbortController(); state.busy = op; state.error = false; paint((n: number) => n + 1)
      const valid = () => ref.current === state && state.alive && state.busy === op && !op.signal.aborted
      try {
        const data = await request('session-work', { action: 'search', epoch: props.epoch, revision: props.revision, query: q, limit: 20, ...(more ? { cursor: state.next } : {}) }, op.signal)
        if (!valid()) return
        if (data?.revision !== props.revision || data.scope !== 'current-host' || data.defaultIncluded !== true || !['ready','partial'].includes(data.state)
          || !Array.isArray(data.items) || data.items.length > 20 || typeof data.hasMore !== 'boolean'
          || data.hasMore && (!cursorValid(data.next) || data.next === state.next)) throw new Error('stale')
        const items = [...(more ? state.items : []), ...data.items], seen = new Set<string>()
        for (const row of items) {
          const session = row?.sessionId !== undefined, project = session ? row.project : row
          const identity = session ? `session:${row.sessionId}` : scopeProjectKey(project)
          if (!identity || seen.has(identity) || row.excluded !== false || project?.kind === 'unknown' || !scopeProjectKey(project)
            || (session ? !id(row.sessionId) || typeof row.title !== 'string' : project.kind !== 'project' || typeof row.name !== 'string')) throw new Error('invalid')
          seen.add(identity)
        }
        state.items = items; state.next = data.hasMore ? data.next : null; state.partial = !!(more && state.partial) || data.state === 'partial'
      } catch { if (valid()) { state.items = []; state.next = null; state.error = true } }
      finally { if (valid()) { state.busy = null; paint((n: number) => n + 1) } }
    }
    React.useEffect(() => {
      state.alive = true
      if (enabled) void read()
      return () => { state.alive = false; state.busy?.abort(); state.busy = null }
    }, [key])
    if (!enabled) return null
    const hit = (row: any) => {
      const projectKey = scopeProjectKey(row.project || row), session = !!row.sessionId
      return h('li', { key: session ? `session:${row.sessionId}` : projectKey },
        h('button', { type: 'button', className: 'saw-btn', onClick: () => {
          if (state.alive && ref.current === state && state.items.includes(row) && !state.error) props.onNavigate(session ? { projectKey, sessionId: row.sessionId, tab: 'overview' } : { projectKey, tab: 'work' })
        } }, session ? `${tr('Sessions')} · ${sessionName(row)} · ${projectName(row.project)}` : `${tr('Projects')} · ${projectName(row)}`),
        h('details', null, h('summary', null, tr('StableId')), h('code', null, row.sessionId || projectKey)))
    }
    return h('section', { className: 'saw-briefing-group', 'aria-busy': !!state.busy }, h('h3', null, tr('SearchDirectory')),
      state.error ? h('div', { role: 'alert' }, tr('DirectoryFailure'), button('SearchRetry', () => read())) : h(React.Fragment, null,
        state.items.length ? h('ul', null, ...state.items.map(hit)) : !state.busy && h('p', null, tr('DirectoryEmpty')),
        state.partial && h('p', { role: 'status' }, tr('DirectoryPartial')),
        state.busy ? h('p', { role: 'status' }, tr('Loading')) : state.next && button('DirectoryMore', () => read(true))))
  }
  function WorkItems(props: { epoch: string; active: boolean; query?: string; scope?: string; revision?: string; onTicket?: (item: any) => void; onNavigate: (view: any) => void }) {
    const [page, setPage] = React.useState(null as any)
    const [selected, select] = React.useState('')
    const [cursor, setCursor] = React.useState('')
    const [refresh, setRefresh] = React.useState(0)
    const [phase, setPhase] = React.useState('')
    const q = (props.query || '').trim()
    const key = JSON.stringify([props.epoch, props.revision, props.scope, q, !!props.active])
    const view = JSON.stringify([key, cursor, selected, refresh])
    const generation = React.useRef('')
    generation.current = view
    const [preview, setPreview] = React.useState(null as any)
    const previewRequest = React.useRef(null as AbortController | null)
    React.useEffect(() => { setPreview(null); return () => { previewRequest.current?.abort(); previewRequest.current = null } }, [view])
    const loadOutput = (ref: string) => {
      if (generation.current !== view || !props.active || !selected || !/^output:[a-f0-9]{32}$/.test(ref)) return
      previewRequest.current?.abort()
      const controller = new AbortController()
      previewRequest.current = controller
      setPreview({ ref, view, loading: true })
      void request('output-preview', { epoch: props.epoch, id: selected, ref }, controller.signal).then(reply => {
        if (controller.signal.aborted || previewRequest.current !== controller || generation.current !== view) return
        if (reply?.ref !== ref) throw new Error('invalid')
        if (reply.type === 'text/plain' && typeof reply.text === 'string' && reply.text.length <= 131072) setPreview({ ref, view, text: reply.text })
        else if (reply.type === 'image/png' && typeof reply.image === 'string' && reply.image.length <= 174764 && /^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(reply.image)) setPreview({ ref, view, image: reply.image })
        else throw new Error('invalid')
      }).catch(() => { if (!controller.signal.aborted && previewRequest.current === controller && generation.current === view) setPreview({ ref, view, error: true }) })
    }
    const hideOutput = (ref: string) => {
      if (generation.current !== view || preview?.view !== view || preview?.ref !== ref) return
      previewRequest.current?.abort(); previewRequest.current = null; setPreview(null)
    }
    const outputView = (artifact: any) => {
      const ref = artifact.id, shown = preview?.view === view && preview?.ref === ref ? preview : null
      return h('div', null, button('ShowEvidence', () => loadOutput(ref), !!shown?.loading),
        shown && button('HideEvidence', () => hideOutput(ref)),
        shown?.loading ? h('p', { role: 'status' }, tr('Loading')) : shown?.error ? h('p', { role: 'alert' }, tr('EvidenceDenied')) :
        shown?.image ? h('img', { alt: text(artifact.title), onError: () => { if (generation.current === view) setPreview((old: any) => old === shown ? {ref, view, error: true} : old) }, style: { maxWidth: '100%' }, src: 'data:image/png;base64,' + shown.image }) :
        shown ? h('pre', { style: { maxHeight: '22rem', overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, shown.text) : null)
    }
    React.useEffect(() => {
      if (!props.active || !props.epoch) { setPage(null); select(''); setCursor(''); return }
      const controller = new AbortController()
      const search = q ? { action: 'search', q } : { action: 'list' }
      const input = { epoch: props.epoch, ...(selected ? { action: 'detail', id: selected } : { ...search, ...(props.scope ? { projectKey: props.scope } : {}), limit: 12, ...(cursor ? { cursor } : {}) }) }
      setPhase('loading')
      void request('work-item-views', input, controller.signal).then(data => {
        if (controller.signal.aborted || generation.current !== view) return
        if (selected ? data?.id !== selected : !Array.isArray(data?.items) || !count(data.total) || data.items.length > 12 || !data.items.every((row: any) => id(row?.id) && typeof row.title === 'string') || data.nextCursor && !cursorValid(data.nextCursor)) throw new Error('invalid')
        setPage({ view, data }); setPhase('')
      }).catch(() => { if (!controller.signal.aborted && generation.current === view) { setPhase('error'); setPage(null) } })
      return () => controller.abort()
    }, [view])
    if (!props.active || !props.epoch) return null
    const data = page?.view === view ? page.data : null
    const list = (rows: any, display: (row: any) => any) => array(rows).length ? h('ul', null, ...array(rows).map((row, i) => h('li', { key: i }, display(row)))) : h('small', { className: 'saw-meta' }, tr('NoRecord'))
    const stateLabel = (state: string) => tr(({ registered: 'Registered', blocked: 'Blocked', queued: 'Queued', running: 'Running', 'waiting-human': 'Waiting', review: 'Review', succeeded: 'Confirmed', failed: 'FailedState', stopped: 'Stopped', unknown: 'UnknownState' } as Record<string,string>)[state] || 'UnknownState')
    const resultLabel = (row: any) => row.deliveryState ? tr(({ accepted: 'DeliveryAccepted', dispatch_unknown: 'DeliveryCheck', blocked: 'Blocked', interrupted: 'InterruptedTask' } as Record<string,string>)[row.deliveryState] || 'UnknownState') : stateLabel(row.state)
    const sourceText = (source: any) => typeof source === 'string' ? source : text(source?.assignmentId || source?.ticketId || source?.workItemId || source?.kind)
    const evidenceLabel = (value: any) => [value?.summary, value?.kind, value?.state, value?.reason, value?.action].filter(x => typeof x === 'string' && x).join(' · ') || tr('NoRecord')
    const fields = (row: any) => {
      const agent = row.source?.kind === 'admission'
      const execution = row.execution?.latest
      const ticketId = row.lineage?.ticketId
      const sessionId = row.target?.ref
      return h('article', { className: 'saw-work-detail' },
        h('h4', null, text(row.title)), fact('Objective', row.objective),
        h('h5', null, tr('Criteria')), list(row.acceptance?.criteria, text),
        h('h5', null, tr('Plan')), fact('FirstStep', row.plan?.firstAction),
        h('h5', null, tr('Progress')), h('p', null, resultLabel(row), ' · ', tr(agent ? 'LocalTask' : 'ExistingSession')),
        row.report && h('section', null, h('h5', null, tr('ReviewSummary')), list(row.report.done, text), fact('CheckedSource', row.report.source?.assignmentId),
          h('h5', null, tr('Claims')), list(row.report.acceptance, a => [text(a?.id), text(a?.result), text(a?.evidence)].join(' · ')),
          h('h5', null, tr('Undone')), list(row.report.todo, text), h('h5', null, tr('Problems')), list([...array(row.report.risks), ...array(row.report.needHuman)], text),
          h('h5', null, tr('Affected')), list(row.report.changedPaths, name => h('code', null, text(name))), h('small', null, tr('MetadataOnly'))),
        (row.blockedReason || execution?.code || execution?.reason) && fact('Blocker', row.blockedReason || execution?.code || execution?.reason),
        h('h5', null, tr('Decisions')), list([...array(row.decisions), ...(row.review ? [row.review] : [])], evidenceLabel),
        h('h5', null, tr('Receipts')), list(row.receipts, r => [text(r?.state || r?.status || r?.kind), r?.requestId, r?.code].filter(Boolean).join(' · ')),
        h('h5', null, tr('Artifacts')), list(row.artifacts, artifact => h('details', artifact?.kind === 'managed-output' ? { onToggle: (event: any) => { if (!event.currentTarget.open) hideOutput(artifact.id) } } : null, h('summary', null, artifact?.kind === 'assignment-report' ? tr('ReviewSummary') : text(artifact?.title || artifact?.kind || artifact?.id)), fact('Source', sourceText(artifact?.source || artifact?.origin)), fact('Version', artifact?.version || (artifact?.kind === 'assignment-report' ? artifact?.source?.assignmentId : undefined)), artifact?.kind === 'assignment-report' && row.report ? list(row.report.done, text) : list(artifact?.evidence ? [artifact.evidence] : [], e => [text(e?.result), text(e?.evidence)].join(' · ')), artifact?.kind === 'managed-output' ? outputView(artifact) : h('small', null, tr('MetadataOnly')))),
        h('div', { className: 'saw-row' }, agent && props.onTicket && id(ticketId) && button('SourceTask', () => { if (generation.current === view) props.onTicket!({ id: ticketId }) }),
          !agent && id(sessionId) && row.projectId && button('OpenSession', () => { if (generation.current === view) props.onNavigate({ projectKey: row.projectId, sessionId, tab: 'overview' }) })))
    }
    const reset = () => { select(''); setCursor(''); setRefresh((n: number) => n + 1) }
    return h('section', { className: 'saw-briefing-group', 'aria-busy': phase === 'loading' },
      h('div', { className: 'saw-row' }, h('h3', null, tr('Goals')), selected ? button('BackList', () => select('')) : button('ReloadWork', reset)),
      phase === 'error' ? h('p', { role: 'alert' }, tr('WorkError'), button('RetryWork', reset)) : !data ? h('p', { role: 'status' }, tr('LoadingWork')) : selected ? fields(data) : h('div', null,
        h('small', { className: 'saw-meta' }, tr('ConfirmedScope'), ' · ', data.total),
        ...array(data.items).map(row => h('button', { key: row.id, className: 'saw-work-row saw-goal-row', type: 'button', onClick: () => select(row.id) }, h('strong', null, row.title), h('span', null, resultLabel(row)), h('small', null, tr('Artifacts'), ' · ', Number(row.artifactCount) || 0))),
        data.total === 0 && h('p', null, tr(q ? 'NoMatchWork' : 'NoConfirmed')),
        cursor && button('FirstPage', reset), data.nextCursor && button('NextWork', () => setCursor(data.nextCursor))))
  }
  return { DirectorySearch, WorkItems, Projects, readCatalog, projectName, scopeProjectKey }
}
