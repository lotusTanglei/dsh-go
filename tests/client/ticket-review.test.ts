import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { createContext, Script } from 'node:vm'
import ts from 'typescript'

const source = readFileSync('src/client/go-decisions.ts', 'utf8')
const tree = ts.createSourceFile('go-decisions.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
function closure(name: string, globals: Record<string, any> = {}) {
  let init = ''
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name && node.initializer) init = node.initializer.getText(tree)
    node.forEachChild(visit)
  }
  visit(tree)
  if (!init) throw new Error(`Missing initializer: ${name}`)
  const context = createContext(globals)
  new Script(ts.transpileModule(`globalThis.actual = (${init})`, { compilerOptions: { target: ts.ScriptTarget.ES2023 } }).outputText).runInContext(context)
  return context.actual
}

const g: Record<string, any> = {}
g.idValid = closure('idValid', g)
g.hashValid = closure('hashValid', g)
g.plain = closure('plain', g)
g.validReview = closure('validReview', g)
g.ticketReviewPayload = closure('ticketReviewPayload', g)
g.ticketReviewStatusPayload = closure('ticketReviewStatusPayload', g)
g.validTicketReviewStatus = closure('validTicketReviewStatus', g)
const assignmentId = 'assignment-one', revision = 'a'.repeat(64), epoch = 'epoch-one', ticketId = 'ticket-one'
const pending = { state: 'pending', assignmentId, reportRevision: revision }

describe('ticket-review client contract (no backend or visual proof)', () => {
  it('builds status as read-only identity and rejects invalid identities', () => {
    expect(g.ticketReviewStatusPayload(epoch, ticketId)).toEqual({ action: 'status', epoch, ticketId })
    expect(g.ticketReviewStatusPayload('', ticketId)).toBeNull()
    expect(g.ticketReviewStatusPayload(epoch, 'https://evil')).toBeNull()
  })

  it('builds mutation payload only from the pending exact report fence', () => {
    expect(g.ticketReviewPayload('accept', epoch, ticketId, pending)).toEqual({ action: 'accept', epoch, ticketId, assignmentId, reportRevision: revision })
    expect(g.ticketReviewPayload('return', epoch, ticketId, pending, '  scope needs review  ')).toEqual({ action: 'return', epoch, ticketId, assignmentId, reportRevision: revision, reason: 'scope needs review' })
    expect(g.ticketReviewPayload('supplement', epoch, ticketId, { ...pending, reason: 'old' }, '   ')).toEqual({ action: 'supplement', epoch, ticketId, assignmentId, reportRevision: revision })
    expect(g.ticketReviewPayload('status', epoch, ticketId, pending)).toBeNull()
    expect(g.ticketReviewPayload('approve', epoch, ticketId, pending)).toBeNull()
    expect(g.ticketReviewPayload('accept', epoch, ticketId, pending)).toEqual(expect.any(Object))
    expect(g.ticketReviewPayload('return', epoch, ticketId, { ...pending, state: 'returned' })).toBeNull()
    expect(g.ticketReviewPayload('return', epoch, ticketId, { ...pending, reportRevision: 'bad' })).toBeNull()
  })

  it('validates status against the requested ticket and exact review fence', () => {
    const status = { ticketId, ticketState: 'waiting_human', outcome: null, review: pending, report: { state: 'ready', done: ['done'], acceptance: [{ id: 'A1', result: 'passed', evidence: 'fixture' }] }, canAccept: true }
    expect(g.validTicketReviewStatus(status, ticketId)).toBe(true)
    expect(g.validTicketReviewStatus({ ...status, ticketId: 'other-ticket' }, ticketId)).toBe(false)
    expect(g.validTicketReviewStatus({ ...status, review: { ...pending, reportRevision: 'bad' } }, ticketId)).toBe(false)
    expect(g.validTicketReviewStatus({ ...status, review: null, report: null }, ticketId)).toBe(true)
  })

  it('mounts a read-only status request and explicit accept/return/supplement actions', () => {
    expect(source).toContain("request('ticket-review', identity, controller.signal)")
    expect(source).toContain("request('ticket-review', payload, controller.signal)")
    expect(source).toContain("decide('accept')")
    expect(source).toContain("decide('return')")
    expect(source).toContain("decide('supplement')")
    expect(source).toContain('operation.current')
    const workspace = readFileSync('src/client/workspace.ts', 'utf8')
    expect(workspace).toContain('goDecisions.TicketReview')
    expect(workspace).toContain("item?.state === 'waiting_human'")
    expect(workspace).toContain("/^(plan|approval|session|ticket-review):/")
    expect(workspace).toContain("kind: 'ticket-review'")
  })
})
