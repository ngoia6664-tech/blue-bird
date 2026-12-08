import { useState } from 'react'
import { pickThreads, type BibleEntry } from '../dashboard'
import { updateBibleItem } from '../data/bible'

/** Plot points as a paper to-do list. Ticking writes "Đã viết", unticking "Chưa viết". */
export function Checklist({ threads, workTitle }: { threads: BibleEntry[]; workTitle?: (workId: string) => string | undefined }) {
  const [kept, setKept] = useState<Set<string>>(new Set())
  // The tick shows at once; the saved status takes over when the write is done.
  const [pending, setPending] = useState<Record<string, boolean>>({})
  const [error, setError] = useState('')
  const shown = pickThreads(threads, kept)
  const toggle = (t: BibleEntry, done: boolean) => {
    const key = `${t.workId}/${t.id}`
    setKept((k) => new Set(k).add(key))
    setPending((p) => ({ ...p, [key]: done }))
    setError('')
    updateBibleItem(t.workId, t.id, { status: done ? 'resolved' : 'open' })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setPending(({ [key]: _done, ...rest }) => rest))
  }
  if (!shown.length) return <p className="muted">Chưa có tình tiết nào. Thêm trong Sổ tay, mục Đề cương cốt truyện.</p>
  return (
    <ul className="todo">
      {shown.map((t) => (
        <li key={`${t.workId}/${t.id}`}>
          <label>
            <input type="checkbox" checked={pending[`${t.workId}/${t.id}`] ?? t.status === 'resolved'} onChange={(e) => toggle(t, e.target.checked)} />
            <span className="todo-text">{t.name || '(chưa đặt tên)'}</span>
          </label>
          {(workTitle?.(t.workId) || t.status === 'developing') && (
            <small className="muted">{[workTitle?.(t.workId), t.status === 'developing' && 'đang viết'].filter(Boolean).join(' · ')}</small>
          )}
        </li>
      ))}
      {error && <li className="error" role="alert">Chưa lưu được: {error}</li>}
    </ul>
  )
}
