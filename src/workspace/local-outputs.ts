import { createHash } from 'node:crypto'
import { constants, closeSync, fstatSync, lstatSync, mkdirSync, openSync, readSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { redact } from '../store/index.js'
import { inspectImageBytes } from './image-bytes.js'

// Reserved, empty at dispatch. Never discover artifacts by walking a project or opening arbitrary report paths.
export const OUTPUT_DIR = 'go-output'
const MAX_BYTES = 128 * 1024
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const identity = (path: string) => {
  const s = lstatSync(path, { bigint: true })
  if (!s.isDirectory() || s.isSymbolicLink() || s.ino <= 0n) throw new Error('artifact_not_directory')
  return `${s.dev}:${s.ino}:${s.birthtimeNs}`
}
export interface OutputFence { readonly root: string; readonly directory: string; readonly assignment: string }
export interface OutputRecord { name: string; type: string; size: number; digest: string; identity: string; ref: string }
export interface OutputBundle { fence: OutputFence; revision: string; entries: OutputRecord[] }
/** No directory is created in a read-only task. Unrecognized write rules fail closed. */
export function outputPathAllowed(brief: { allowWrite: readonly string[]; denyWrite: readonly string[]; scope: { subdirs: readonly string[] } }) {
  const paths = brief.scope.subdirs
  if (paths.length && !paths.some(dir => ['', '.', './', OUTPUT_DIR, OUTPUT_DIR + '/'].includes(dir))) return false
  const explicit = ['**', '**/*', 'go-output/**', 'go-output/*', 'go-output/**/*']
  if (!brief.allowWrite.some(rule => explicit.includes(rule))) return false
  if (brief.denyWrite.length) return false // No partial glob interpretation on the read side.
  return true
}

export function prepareOutputs(dir: string, assignment: string): OutputFence | undefined {
  try {
    const root = identity(dir), path = join(dir, OUTPUT_DIR)
    mkdirSync(path, { mode: 0o700 }) // EEXIST deliberately disables preview of pre-existing inputs.
    return { root, directory: identity(path), assignment }
  } catch { return undefined }
}
/** Owner preview has a narrower budget than a message attachment. */
export function validOutputPng(bytes: Buffer) {
  if (bytes.length > MAX_BYTES || bytes.length < 33) return false
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20)
  if (!width || !height || width > 4096 || height > 4096 || width * height > 4_000_000) return false
  try { inspectImageBytes(bytes, 'image/png'); return true } catch { return false }
}

function inspectOutput(dir: string, fence: OutputFence, name: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._ -]{0,91}[.](txt|md|csv|json|log|png)$/i.test(name) || name.includes('..') || redact(name) !== name) return
  const root = join(dir, OUTPUT_DIR), path = join(root, name)
  const verify = () => identity(dir) === fence.root && identity(root) === fence.directory && realpathSync(path) === path
  if (!verify()) return
  const stat = lstatSync(path, { bigint: true })
  if (!stat.isFile() || stat.nlink !== 1n || stat.size <= 0n || stat.size > BigInt(MAX_BYTES) || (stat.mode & 0o111n) !== 0n) return
  const mark = (s: typeof stat) => `${s.dev}:${s.ino}:${s.ctimeNs}:${s.mtimeNs}:${s.size}:${s.nlink}`
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const snapshot = () => mark(fstatSync(fd, { bigint: true })) === mark(stat) && mark(lstatSync(path, { bigint: true })) === mark(stat) && verify()
    if (!snapshot()) return
    const bytes = Buffer.alloc(Number(stat.size))
    if (readSync(fd, bytes, 0, bytes.length, 0) !== bytes.length || !snapshot()) return
    let type = 'text/plain', text: string | undefined
    if (/[.]png$/i.test(name)) {
      // Apply the same bounded raster checks when registering and reopening a result.
      // Tighten the output dimensions before any inflate, including for forged small files.
      if (!validOutputPng(bytes)) return
      type = 'image/png'
    } else {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      if (/[\x00-\x08\x0b-\x1f\x7f]/.test(text.replaceAll('\r','')) || /BEGIN [^\n]*PRIVATE KEY|(?:password|api[_-]?key|bearer|token|secret)\s*[:= ]/i.test(text) || redact(text) !== text) return
    }
    const sum = digest(bytes)
    const ref = 'output:' + digest(Buffer.from(JSON.stringify([fence.assignment, name, sum, mark(stat)]))).slice(0, 32)
    return { record: { name, type, size: bytes.length, digest: sum, identity: mark(stat), ref }, bytes, text }
  } finally { closeSync(fd) }
}
export function registerOutputs(dir: string, fence: OutputFence, paths: readonly string[]): OutputRecord[] {
  const rows: OutputRecord[] = []
  for (const file of new Set(paths)) {
    if (typeof file !== 'string' || !file.startsWith(OUTPUT_DIR + '/')) continue
    try {
      const result = inspectOutput(dir, fence, file.slice(OUTPUT_DIR.length + 1))
      if (result) rows.push(result.record)
    } catch { /* Unavailable paths are not evidence. */ }
    if (rows.length >= 12) break
  }
  return rows
}
export function previewOutput(dir: string, fence: OutputFence, record: OutputRecord) {
  try {
    const found = inspectOutput(dir, fence, record.name)
    if (!found || found.record.ref !== record.ref || found.record.digest !== record.digest || found.record.identity !== record.identity) return
    return { ref: record.ref, type: found.record.type, size: found.record.size,
      ...(found.text === undefined ? { image: found.bytes.toString('base64') } : { text: found.text }) }
  } catch { return undefined }
}
