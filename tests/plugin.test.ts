import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { apply, inject } from '../src/index.js'
import { defaults, type Config } from '../src/config.js'
import { vi } from 'vitest'

function input(stateDir: string): Config {
  return { ...defaults, stateDir, dbPath: '', lockPath: '', workRoot: '', sources: [], roleTools: { router: [...defaults.roleTools.router], worker: [...defaults.roleTools.worker], watchdog: [...defaults.roleTools.watchdog] } } as Config
}

describe('P1 load lifecycle', () => {
  it.each([false, true])('loads through actual Cordis with optional sibling services present=%s', present => {
    const installed = JSON.parse(readFileSync(resolve('host-runtime.json'), 'utf8')) as { electronExecutable: string; installDir: string }
    const script = `
      const { createRequire } = require('node:module');
      const { pathToFileURL } = require('node:url');
      const { mkdtempSync, rmSync } = require('node:fs');
      const { tmpdir } = require('node:os');
      const { join, resolve } = require('node:path');
      (async () => {
        const installed = createRequire(process.argv[1] + '/package.json');
        const { Context } = installed('@deepseek-ai/cordis');
        const entry = await import(pathToFileURL(process.argv[2]));
        const { defaults } = await import(pathToFileURL(process.argv[3]));
        const root = new Context(), dir = mkdtempSync(join(tmpdir(), 'go-cordis-startup-'));
        const selection = { provider: 'fixture-provider', model: 'fixture-model' };
        let options, calls = 0, plugin, runtime, startupError;
        const services = {
          tools: {}, agentPresets: { async mount() {}, composedPreset() {} },
          connection: { fetch: { register() { return () => {} } } },
          agents: { get() {}, async create(input) {
            options = input.agentOptions; await input.setup({});
            return { agent: { id: input.sessionId, ctx: {} }, async dispose() {} };
          } },
          subagents: { async startActivation() { calls++; throw new Error('unexpected activation'); } },
          sessionQuery: { async readSession() { return { events: [] }; } },
          sessions: {}, llm: {}, sessionProjections: {}, remoteAccess: {}, workspaceRegistry: {},
          ...(process.argv[4] === 'true' ? {
            agentDefaultModel: { currentSelection() { return selection; } },
            userQuestions: { answer() { calls++; throw new Error('unexpected answer'); } },
            attachments: { async saveImage() { calls++; throw new Error('unexpected image'); } },
          } : {}),
        };
        // Real services are supplied by sibling plugins, not the root: ancestor provisions
        // would mask undeclared direct property reads in Cordis.
        const provider = root.plugin({ apply(ctx) { for (const [name, value] of Object.entries(services)) ctx.provide(name, value); } });
        await provider;
        try {
          plugin = root.plugin({ inject: entry.inject, apply(ctx) { return entry.apply(ctx, { ...defaults, stateDir: dir, sources: [] }); } });
          try { await plugin; runtime = root.get('superagentRuntime'); await runtime.ready; }
          catch (error) { startupError = error.message; }
          console.log(JSON.stringify({ startupError: startupError ?? null, state: runtime ? (await runtime.panelPorts.health()).runtime.state : null, selection: options ?? null, calls }));
        } finally {
          await plugin?.dispose(); await provider.dispose();
          if (resolve(dir) !== dir || !dir.startsWith(join(tmpdir(), 'go-cordis-startup-'))) throw new Error('unexpected fixture cleanup');
          rmSync(dir, { recursive: true, force: true });
        }
      })().catch(error => { console.error(error); process.exitCode = 1; });
    `
    const output = execFileSync(installed.electronExecutable, ['-e', script, installed.installDir, resolve('host.cjs'), resolve('lib/config.js'), String(present)], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', timeout: 10000 })
    const evidence = JSON.parse(output.trim().split('\n').at(-1)!)
    expect(evidence).toEqual({ startupError: null, state: 'ready', selection: present ? { provider: 'fixture-provider', model: 'fixture-model' } : null, calls: 0 })
    // The shipped CJS bootstrap must expose the same prerequisites as the TS entry.
    expect(readFileSync(resolve('host.cjs'), 'utf8')).toContain(`exports.inject = ${JSON.stringify(inject).replaceAll('"', "'").replaceAll(',', ', ')}`)
  })
  it('opens and migrates actual SQLite, emits safe marker, closes exact store on unload', () => {
    const dir = mkdtempSync(join(tmpdir(), 'superagent-plugin-'))
    let close: (() => void | Promise<void>) | undefined
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      apply({ effect: factory => { close = factory() } }, input(dir))
      expect(log.mock.calls).toEqual([['[superagent] loaded']])
      expect(existsSync(join(dir, 'superagent.sqlite'))).toBe(true)
      expect(existsSync(join(dir, 'superagent.sqlite.lock'))).toBe(true)
      expect(() => apply({ effect: () => {} }, input(dir))).toThrow(/store could not open/)
      close?.()
      expect(existsSync(join(dir, 'superagent.sqlite.lock'))).toBe(false)
      apply({ effect: factory => { close = factory() } }, input(dir))
      close?.()
    } finally {
      close?.()
      log.mockRestore()
      // Test-created exact directory, not user state.
      if (!dir.startsWith(join(tmpdir(), 'superagent-plugin-'))) throw new Error('unexpected test directory')
      rmSync(dir, { recursive: true, force: true })
    }
  })
  it('releases DB and lock when lifecycle registration fails', () => {
    const dir = mkdtempSync(join(tmpdir(), 'superagent-plugin-'))
    try {
      expect(() => apply({ effect: () => { throw new Error('test lifecycle failure') } }, input(dir))).toThrow('test lifecycle failure')
      expect(existsSync(join(dir, 'superagent.sqlite.lock'))).toBe(false)
    } finally {
      if (!dir.startsWith(join(tmpdir(), 'superagent-plugin-'))) throw new Error('unexpected test directory')
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
