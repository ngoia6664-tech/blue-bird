import { Plus } from 'lucide-react'
import { useMemo, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Checklist } from '../components/Checklist'
import { shortWhen } from '../dashboard'
import { useBibleKinds, useFinalCount, useLastChapters, useWorks } from '../data/hooks'
import { estimatePages, formatNumber } from '../format'
import type { ChapterStatus, Work } from '../types'

const STATE: Record<ChapterStatus, [label: string, tone: string]> = { draft: ['bản nháp', ''], revising: ['đang sửa', 'now'], final: ['xong ✓', 'done'] }
const step = (i: number, extra?: CSSProperties) => ({ '--i': i, ...extra }) as CSSProperties

/** Home: where to continue and what is still unwritten. Never loads chapter text. */
export function Dashboard() {
  const { data: works, error } = useWorks()
  if (error) return <p className="page error" role="alert">Không tải được tổng quan: {error.message}</p>
  if (!works) return <p className="page muted">Đang tải…</p>
  const live = works.filter((w) => !w.deletedAt).sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)
  if (!live.length) {
    return (
      <div className="page">
        <section className="card empty in">
          <h2>Trang đầu tiên còn trắng</h2>
          <p>Tạo một tác phẩm để bắt đầu. Tiến độ, tình tiết và canon sẽ hiện ở đây.</p>
          <div className="row center">
            <Link to="/works/new" className="btn primary"><Plus size={16} /> Tạo tác phẩm</Link>
            <Link to="/library" className="btn">Vào kho truyện</Link>
          </div>
        </section>
      </div>
    )
  }
  return <Board works={live} />
}

function Note({ i, r, tone, label, value, children }: { i: number; r: string; tone: string; label: string; value: string; children: ReactNode }) {
  return (
    <div className="note in" style={step(i, { '--r': r, background: `var(--${tone})` } as CSSProperties)}>
      <span>{label}</span>
      <b>{value}</b>
      <small>{children}</small>
    </div>
  )
}

/** `works`: live ones only, most recently opened first. */
function Board({ works }: { works: Work[] }) {
  const ids = works.map((w) => w.id)
  const latest = works[0]
  const recent = works.slice(0, 4)
  const chapters = useLastChapters(recent)
  const finals = useFinalCount(ids)
  const { data: threads, error: threadError } = useBibleKinds(ids, ['thread'])
  // Places and notes are listed under canon, as in the Story Bible.
  const { data: canonAll, error: canonError } = useBibleKinds([latest.id], ['canon', 'place', 'note'])
  const canon = useMemo(() => canonAll?.filter((b) => !b.deletedAt).sort((a, b) => a.order - b.order), [canonAll])

  const live = threads?.filter((t) => !t.deletedAt)
  const unwritten = live?.filter((t) => t.status !== 'resolved')
  const chats = works.filter((w) => w.format === 'chat').length
  const words = works.reduce((n, w) => n + w.wordCount, 0)
  const total = works.reduce((n, w) => n + w.chapterCount, 0)
  const title = new Map(works.map((w) => [w.id, w.title]))
  const progress = works.slice(0, 6)

  return (
    <div className="page dashboard">
      <div className="notes">
        <Note i={0} r="-1.6deg" tone="yellow" label="Tác phẩm" value={formatNumber(works.length)}>{works.length - chats} tiểu thuyết · {chats} truyện chat</Note>
        <Note i={1} r="1deg" tone="pink" label="Tình tiết chờ viết" value={unwritten ? formatNumber(unwritten.length) : '…'}>
          {unwritten ? `${unwritten.filter((t) => t.status === 'developing').length} đang viết dở` : 'đang tải'}
        </Note>
        <Note i={2} r="-.8deg" tone="sky" label="Từ đã viết" value={formatNumber(words)}>~{formatNumber(estimatePages(words))} trang</Note>
        <Note i={3} r="1.4deg" tone="mint" label="Chương hoàn chỉnh" value={`${finals ?? '—'}/${total}`}>
          {finals === null ? 'cần mạng để đếm' : `còn ${formatNumber(Math.max(0, total - finals))} chương/cảnh`}
        </Note>
      </div>

      {(threadError || canonError) && <p className="error" role="alert">Không tải được sổ tay: {(threadError ?? canonError)!.message}</p>}

      <div className="cols">
        <section className="card in" style={step(4)} aria-labelledby="resume-h">
          <h2 id="resume-h">Viết tiếp</h2>
          {recent.map((w) => {
            const c = chapters[w.id]?.deletedAt ? undefined : chapters[w.id]
            const [state, tone] = c ? STATE[c.status] : [w.chapterCount ? '' : 'chưa viết', '']
            return (
              <Link key={w.id} className="entry-row" to={`/write/${w.id}${c ? `/${c.id}` : ''}`}>
                <span className="when">{shortWhen(w.lastOpenedAt)}</span>
                <span className="grow">
                  <strong>{w.title}{c ? ` · ${c.label}` : ''}</strong>
                  <small className="muted">{w.format === 'chat' ? 'Truyện chat' : 'Tiểu thuyết'} · {formatNumber(c ? c.wordCount : w.wordCount)} từ</small>
                </span>
                <span className={`state ${tone}`}>{state}</span>
              </Link>
            )
          })}
        </section>
        <section className="taped in" style={step(5)} aria-labelledby="todo-h">
          <h2 id="todo-h">Tình tiết cần viết</h2>
          {threads ? <Checklist threads={threads} workTitle={works.length > 1 ? (id) => title.get(id) : undefined} /> : <p className="muted">Đang tải…</p>}
        </section>
      </div>

      <div className="cols">
        <section className="card in" style={step(6)} aria-labelledby="progress-h">
          <h2 id="progress-h">Tiến độ đề cương</h2>
          {progress.map((w) => {
            const mine = live?.filter((t) => t.workId === w.id) ?? []
            const done = mine.filter((t) => t.status === 'resolved').length
            const pct = mine.length ? Math.round((done / mine.length) * 100) : 0
            return (
              <Link key={w.id} className="meter-row" to={`/bible/${w.id}?tab=thread`} title={`${done}/${mine.length} tình tiết đã viết`}>
                <span className="clip">{w.title}</span>
                <span className="meter" role="progressbar" aria-label={`Tiến độ ${w.title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                  <i style={{ width: `${pct}%` }} />
                </span>
                <span className="small">{live && !mine.length ? '—' : `${pct}%`}</span>
              </Link>
            )
          })}
        </section>
        <section className="card in" style={step(7)} aria-labelledby="canon-h">
          <h2 id="canon-h" className="red">Canon, đừng viết trái</h2>
          <p className="muted small">{latest.title}</p>
          {canon?.slice(0, 3).map((c) => (
            <p key={c.id} className="canon-line"><b>{c.name}</b>{c.fields.body || c.fields.description ? ` — ${c.fields.body || c.fields.description}` : ''}</p>
          ))}
          {canon && !canon.length && <p className="muted">Chưa có điều nào được chốt.</p>}
          <Link to={`/bible/${latest.id}?tab=canon`} className="link-btn small">→ {canon && canon.length > 3 ? `Xem đủ ${canon.length} điều` : 'Mở canon'} trong Sổ tay</Link>
        </section>
      </div>
    </div>
  )
}
