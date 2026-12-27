import { describe, expect, it, afterEach } from 'vitest'
import { mkdtempSync, realpathSync, mkdirSync, symlinkSync, linkSync, rmSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { outputPathAllowed, prepareOutputs, registerOutputs, previewOutput, OUTPUT_DIR } from '../../src/workspace/local-outputs.js'

const dirs: string[] = []
function setup() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'go-output-probe-'))); dirs.push(dir)
  const folder = join(dir, OUTPUT_DIR), path = join(folder, 'result.txt')
  const fence = prepareOutputs(dir, 'assignment-1')!
  const collect = () => registerOutputs(dir, fence, ['go-output/result.txt'])
  return { dir, folder, path, fence, collect }
}
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) })
describe('owner-managed output snapshots', () => {
  it('requires explicit output scope and refuses implicit task input grants', () => {
    const brief = { scope: { subdirs: [] as string[] }, allowWrite: ['go-output/**'], denyWrite: [] as string[] }
    expect(outputPathAllowed(brief)).toBe(true)
    for (const patch of [{ allowWrite: [] }, { allowWrite: ['src/**'] }, { scope: { subdirs: ['src'] } }, { denyWrite: ['**/*.txt'] }]) {
      expect(outputPathAllowed({ ...brief, ...patch })).toBe(false)
    }
  })
  it('never adopts an input directory and refuses edited contents, substituted identities or a stale work copy', () => {
    const { dir, path, collect, fence } = setup()
    writeFileSync(path, 'original')
    const receipt = collect()[0]!
    writeFileSync(path, 'replaced')
    expect(previewOutput(dir, fence, receipt)).toBeUndefined()
    expect(previewOutput(dir, { ...fence, directory: 'different' }, collect()[0]!)).toBeUndefined()
    const other = setup(); writeFileSync(other.path, 'replaced')
    expect(previewOutput(other.dir, fence, receipt)).toBeUndefined()
    expect(prepareOutputs(dir, 'another')).toBeUndefined()
    expect(previewOutput(dir, fence, { ...receipt, ref: collect()[0]!.ref })).toBeUndefined()
  })
  it('accepts only declared regular files, revokes on same-content replacement and never falls back to the report path', () => {
    const { dir, folder, path, fence, collect } = setup()
    expect(prepareOutputs(dir, 'second')).toBeUndefined()
    writeFileSync(path, '<b>literal, not HTML</b>')
    const row = collect()[0]!
    expect(row).toMatchObject({ type: 'text/plain', name: 'result.txt' })
    expect(JSON.stringify(row)).not.toContain('<b>')
    expect(previewOutput(dir, fence, row)).toMatchObject({ text: '<b>literal, not HTML</b>' })
    expect(previewOutput(dir, { ...fence, assignment: 'other' }, row)).toBeUndefined()
    expect(previewOutput(dir, fence, { ...row, name: '../elsewhere.txt' })).toBeUndefined()
    renameSync(path, join(folder, 'old.txt')); writeFileSync(path, '<b>literal, not HTML</b>')
    expect(previewOutput(dir, fence, row)).toBeUndefined()
    expect(registerOutputs(dir, fence, [path, 'result.txt', 'go-output/../other.txt', 'go-output/child/result.txt', 'go-output/.env', 'go-output/old.txt.link'])).toEqual([])
  })
  it('fails closed on hard links, parent replacement, symlinks and missing access', () => {
    const { dir, folder, path, fence, collect } = setup()
    writeFileSync(path, 'owner evidence'); const row = collect()[0]!
    const privateFile = join(dir, 'private.txt'); writeFileSync(privateFile, 'other input')
    linkSync(path, join(dir, 'alias.txt')); expect(collect()).toEqual([])
    expect(previewOutput(dir, fence, row)).toBeUndefined()
    renameSync(folder, join(dir, 'original')); mkdirSync(folder)
    symlinkSync(privateFile, path); expect(collect()).toEqual([])
    const another = setup(); symlinkSync(privateFile, another.path); expect(another.collect()).toEqual([])
    renameSync(another.folder, join(another.dir, 'old')); symlinkSync(dir, another.folder); expect(another.collect()).toEqual([])
  })
  it('rejects renamed, checksum-broken and truncated rasters even when PNG header, dimensions and end signature survive', () => {
    const { dir, folder, fence } = setup()
    const good = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64')
    const badCrc = Buffer.from(good); badCrc[52] = badCrc[52]! ^ 1
    const invalid = [badCrc, Buffer.concat([good.subarray(0, 33), good.subarray(-12)]), Buffer.concat([good.subarray(0, 33), Buffer.from('fake image body'), good.subarray(-12)])]
    for (const bytes of invalid) {
      writeFileSync(join(folder, 'image.png'), bytes)
      expect(registerOutputs(dir, fence, ['go-output/image.png'])).toEqual([])
    }
    writeFileSync(join(folder, 'image.png'), good)
    const [current] = registerOutputs(dir, fence, ['go-output/image.png'])
    expect(previewOutput(dir, fence, current!)).toMatchObject({ type: 'image/png', image: good.toString('base64') })
    writeFileSync(join(folder, 'image.png'), badCrc)
    expect(previewOutput(dir, fence, current!)).toBeUndefined()
  })
  it('bounds size and rejects malformed image claims, binary text, private keys and untrusted markup images', () => {
    const { dir, folder, fence } = setup()
    const values = [ ['large.txt', Buffer.alloc(131073)], ['n.txt', Buffer.from([0,1])], ['test.png', 'not an image'], ['x.svg', '<svg/>'], ['s.txt', 'token: abc'], ['report.md', 'Bearer abc'] ] as const
    for (const [name, value] of values) writeFileSync(join(folder, name), value)
    expect(registerOutputs(dir, fence, values.map(([name])=>`go-output/${name}`))).toEqual([])
    const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII='
    writeFileSync(join(folder, 'ok.png'), Buffer.from(b64, 'base64'))
    const [row] = registerOutputs(dir, fence, ['go-output/ok.png','go-output/ok.png'])
    expect(previewOutput(dir, fence, row!)).toMatchObject({ type: 'image/png', image: b64 })
  })
})
