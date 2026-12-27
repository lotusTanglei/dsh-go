import { createHash } from 'node:crypto'
import { WorkspaceError } from './commands.js'

// DSH 0.4.0-alpha.1, dsh-api-session-controller/lib/index.js:771–790.
// Only the Host-bound Go coordinator may change. Do not save DSH's profile default.
export type ChatModelRequest = { epoch: string; action: 'list' } | { epoch: string; action: 'select'; revision: string; provider: string; model: string }
type Choice = { provider: string; model: string; reasoningEffort?: string }
type Agent = { status?: string; model: { current(): Choice | undefined; select(choice: Choice): void } }
type Catalog = {
  listProviders(): readonly { id: string; name: string }[]
  listModels(provider: string): Promise<readonly { id: string; provider: string; name: string }[]>
  resolveModelInfo(provider: string, model: string): Promise<{ provider: string; id: string }>
}
const label = (v: unknown): v is string => typeof v === 'string' && !!v.trim() && v.length <= 256 && !/[\x00-\x1f\x7f]/.test(v)
export function chatModelSnapshot(epoch: string, selection?: Choice) {
  const current = selection && label(selection.provider) && label(selection.model) ? { provider: selection.provider, model: selection.model } : null
  const revision = createHash('sha256').update(JSON.stringify([epoch, current, selection?.reasoningEffort])).digest('hex')
  return { current, revision }
}

export async function chatModels(input: ChatModelRequest, host: {
  agent(): Agent | undefined; catalog?: Catalog; requireEpoch(epoch: string): void
  validate(selection: Choice): Promise<unknown>

}) {
  const { catalog } = host
  host.requireEpoch(input.epoch)
  const agent = host.agent()
  if (!agent?.model?.current || !agent.model.select || !catalog) throw new WorkspaceError('chat_model_unavailable', 503)
  const check = () => {
    host.requireEpoch(input.epoch)
    if (host.agent() !== agent) throw new WorkspaceError('chat_model_changed', 409)
    const snapshot = chatModelSnapshot(input.epoch, agent.model.current())
    if (input.action === 'select' && snapshot.revision !== input.revision) throw new WorkspaceError('chat_model_changed', 409)
    return snapshot
  }
  const providers = catalog.listProviders().filter(p => label(p?.id) && label(p.name)).slice(0, 50)
  const choices = async (provider: { id: string; name: string }) => {
    const rows = await catalog.listModels(provider.id)
    return rows.filter(row => row?.provider === provider.id && label(row.id) && label(row.name)).slice(0, 200)
      .map(row => ({ provider: provider.id, group: provider.name, model: row.id, name: row.name }))
  }
  if (input.action === 'list') {
    const groups = await Promise.all(providers.map(async p => { try { return await choices(p) } catch { return [] } }))
    return { ...check(), items: groups.flat() }
  }
  check()
  const provider = providers.find(p => p.id === input.provider)
  if (!provider || !(await choices(provider)).some(row => row.model === input.model)) throw new WorkspaceError('chat_model_invalid', 400)
  const selected = { provider: input.provider, model: input.model }
  const before = check()
  if (before.current?.provider === selected.provider && before.current.model === selected.model) return before
  // A new model gets its own default effort, never the previous model's incompatible effort.
  try {
    const info = await catalog.resolveModelInfo(selected.provider, selected.model)
    if (info?.provider !== selected.provider || info.id !== selected.model) throw new Error('mismatch')
    await host.validate(selected)
  } catch { throw new WorkspaceError('chat_model_unavailable', 503) }
  check()
  // Host validation awaits provider state. Commit synchronously against the same live, idle Agent.
  if (agent.status === 'running') throw new WorkspaceError('chat_model_busy', 409)
  agent.model.select(selected)
  const after = chatModelSnapshot(input.epoch, agent.model.current())
  if (after.current?.provider !== selected.provider || after.current.model !== selected.model) throw new WorkspaceError('chat_model_unconfirmed', 409)
  return after
}
