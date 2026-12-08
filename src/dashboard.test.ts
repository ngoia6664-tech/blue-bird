import { expect, test } from 'vitest'
import { pickThreads, shortWhen, type BibleEntry } from './dashboard'

const thread = (id: string, status: string, order: number, extra: Partial<BibleEntry> = {}) =>
  ({ id, workId: 'w', status, order, updatedAt: order, deletedAt: null, ...extra }) as BibleEntry
const ids = (list: BibleEntry[]) => list.map((t) => t.id)

test('checklist: unwritten in order, the two written last, no trash', () => {
  const all = [
    thread('b', 'developing', 2), thread('a', '', 1), thread('x', 'open', 0, { deletedAt: 1 }),
    thread('old', 'resolved', 3), thread('r1', 'resolved', 4), thread('r2', 'resolved', 5),
  ]
  expect(ids(pickThreads(all, new Set()))).toEqual(['a', 'b', 'r1', 'r2'])
  expect(ids(pickThreads(all, new Set(), 1))).toEqual(['a', 'r1', 'r2'])
})

test('checklist: a line ticked on this visit stays where it was', () => {
  const all = [thread('a', 'resolved', 1, { updatedAt: 99 }), thread('b', 'open', 2), thread('c', 'open', 3)]
  expect(ids(pickThreads(all, new Set(['w/a']), 2))).toEqual(['a', 'b'])
})

test('shortWhen: yesterday is by calendar day, not by 24 hours', () => {
  const now = new Date(2026, 11, 8, 0, 10).getTime()
  expect(shortWhen(new Date(2026, 11, 7, 23, 50).getTime(), now)).toBe('Hôm qua')
  expect(shortWhen(now - 60_000, now)).toMatch(/^00:09$/)
  expect(shortWhen(new Date(2026, 10, 1).getTime(), now)).toBe('01/11')
})
