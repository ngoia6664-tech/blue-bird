import { FileUp, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { Modal } from '../components/Modal'
import { CHAPTER_SIZE_MAX_BYTES } from '../config'
import { addBibleItems, OUTLINE_ID, saveFixedField } from '../data/bible'
import { utf8Bytes } from '../format'
import type { BibleItem } from '../types'
import { jsonToTxt, outlineItems, toContent } from './convert'
import { parseFile } from './ImportDialog'

export type OutlinePart = 'outline' | 'thread' | 'canon'
const PART_LABEL: Record<OutlinePart, string> = { outline: 'Tổng đề cương', thread: 'Tình tiết cần viết', canon: 'Canon chính thức' }

/** Load a file into one part of the story outline: the long text, or one entry per line. */
export function OutlineImport(p: { workId: string; items: BibleItem[]; start: OutlinePart; onClose: () => void; onDone: (part: OutlinePart) => void }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [part, setPart] = useState(p.start)
  const [file, setFile] = useState<{ name: string; text: string; warnings: string[] } | null>(null)
  const [replace, setReplace] = useState(false)
  /** Lines the user flipped from their default (ticked unless already there). */
  const [flipped, setFlipped] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const outline = p.items.find((b) => b.id === OUTLINE_ID)
  const old = outline?.fields.body?.trim() ?? ''
  const existing = new Set(p.items.filter((b) => b.kind === part && !b.deletedAt).map((b) => b.name))
  const lines = file && part !== 'outline' ? outlineItems(file.text) : []
  const chosen = lines.filter((l, i) => existing.has(l.name) === flipped.has(i))

  async function onFile(f: File | undefined) {
    if (!f) return
    setError('')
    setFile(null)
    setFlipped(new Set())
    try {
      const r = await parseFile(f)
      setFile({ name: r.fileName, text: jsonToTxt(toContent(r.nodes).json), warnings: r.warnings })
    } catch (e) {
      setError(`Không đọc được file: ${(e as Error).message}`)
    }
  }

  async function run() {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      if (part === 'outline') {
        const body = replace || !old ? file.text : `${old}\n\n${file.text}`
        if (utf8Bytes(body) > CHAPTER_SIZE_MAX_BYTES) throw new Error('Đề cương quá dài (giới hạn ~1 MB).')
        await saveFixedField(p.workId, OUTLINE_ID, !!outline, 'body', body)
      } else {
        const order = Math.max(0, ...p.items.filter((b) => b.kind === part).map((b) => b.order))
        await addBibleItems(p.workId, part, chosen, order)
      }
      p.onDone(part)
    } catch (e) {
      setError(`Nhập thất bại: ${(e as Error).message}`)
      setBusy(false)
    }
  }

  return (
    <Modal title="Nhập đề cương từ file" onClose={p.onClose} locked={busy} wide>
      <label className="field">
        <span>Nhập vào</span>
        <select value={part} onChange={(e) => (setPart(e.target.value as OutlinePart), setFlipped(new Set()))}>
          {Object.entries(PART_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <p className="small muted">{part === 'outline' ? 'Toàn bộ chữ trong file vào ô Tổng đề cương.' : 'Mỗi dòng trong file thành một mục.'}</p>
      <input ref={fileRef} type="file" accept=".docx,.txt,.md,.markdown" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
      <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy}><FileUp size={18} /> {file ? 'Chọn file khác' : 'Chọn file (.docx, .txt, .md)'}</button>
      {error && <p className="error" role="alert">{error}</p>}
      {file && (
        <>
          {file.warnings.map((w) => <p key={w} className="notice small">{w}</p>)}
          {part === 'outline' ? (
            <>
              {old && (
                <fieldset className="field">
                  <legend>Đề cương đang có chữ</legend>
                  <label className="choice"><input type="radio" name="how" checked={!replace} onChange={() => setReplace(false)} /> Thêm vào cuối</label>
                  <label className="choice"><input type="radio" name="how" checked={replace} onChange={() => setReplace(true)} /> Thay toàn bộ</label>
                  {replace && <p className="error small">Chữ cũ sẽ mất, Tổng đề cương không có lịch sử phiên bản.</p>}
                </fieldset>
              )}
              <label className="field"><span>Xem trước “{file.name}”</span><textarea rows={8} readOnly value={file.text} /></label>
            </>
          ) : (
            <ol className="import-list">
              {lines.map((l, i) => (
                <li key={i}>
                  <label className="choice">
                    <input
                      type="checkbox"
                      checked={existing.has(l.name) === flipped.has(i)}
                      onChange={() => setFlipped((s) => { const n = new Set(s); n.delete(i) || n.add(i); return n })}
                    />
                    {l.name}
                    {existing.has(l.name) && <span className="muted small"> (đã có)</span>}
                  </label>
                </li>
              ))}
            </ol>
          )}
          <div className="form-actions">
            <button className="btn" onClick={p.onClose} disabled={busy}>Hủy</button>
            <button className="btn primary" disabled={busy || (part !== 'outline' && !chosen.length)} onClick={() => void run()}>
              <Upload size={18} /> {part !== 'outline' ? `Thêm ${chosen.length} mục` : replace ? 'Thay đề cương' : 'Nhập vào đề cương'}
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}
