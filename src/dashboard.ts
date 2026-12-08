import type { BibleItem } from './types'

export type BibleEntry = BibleItem & { workId: string }

/**
 * Plot points shown in a checklist: the first unwritten ones plus the two written last (so a tick can be undone).
 * `kept` are ids toggled on this visit: they stay put instead of vanishing under the pointer.
 * `threads` must already be in display order of their works.
 */
export function pickThreads(threads: BibleEntry[], kept: ReadonlySet<string>, max = 6): BibleEntry[] {
  const live = threads.filter((t) => !t.deletedAt)
  const key = (t: BibleEntry) => `${t.workId}/${t.id}`
  const rank = new Map([...new Set(live.map((t) => t.workId))].map((id, i) => [id, i]))
  const ordered = [...live].sort((a, b) => rank.get(a.workId)! - rank.get(b.workId)! || a.order - b.order)
  const open = ordered.filter((t) => t.status !== 'resolved' || kept.has(key(t))).slice(0, max)
  const done = ordered.filter((t) => t.status === 'resolved' && !kept.has(key(t))).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 2)
  return ordered.filter((t) => open.includes(t) || done.includes(t))
}

/** "21:40" today, "Hôm qua", a weekday within the week, else "08/12". */
export function shortWhen(ms: number, now = Date.now()): string {
  const day = (t: number) => new Date(t).setHours(0, 0, 0, 0)
  const days = Math.round((day(now) - day(ms)) / 86_400_000)
  const d = new Date(ms)
  if (days <= 0) return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
  if (days === 1) return 'Hôm qua'
  if (days < 7) return d.toLocaleDateString('vi-VN', { weekday: 'long' })
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
}
