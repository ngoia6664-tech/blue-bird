import { closeHistory } from '@tiptap/pm/history'
import { DOMSerializer, Fragment, type Node as PMNode } from '@tiptap/pm/model'
import type { Transaction } from '@tiptap/pm/state'
import { useEditorState, type Editor } from '@tiptap/react'
import { ArrowDown, ArrowUp, ListPlus, Plus, Trash2, UserPlus } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Menu } from '../components/Menu'
import { createBibleItem } from '../data/bible'
import { useBible } from '../data/hooks'
import { docFromJson } from '../search/doc'
import type { BibleItem } from '../types'
import { findKey } from './findPlugin'
import { blockPos, lineNode, parseLine, setSpeaker, setText } from './script'

const fold = (s: string) => s.normalize('NFC').trim().toLocaleLowerCase('vi')

/** The work's Story Bible characters, findable by name or alias. */
function useCharacters(workId: string) {
  const { data } = useBible(workId)
  return useMemo(() => {
    const list = (data ?? []).filter((b) => b.kind === 'character' && !b.deletedAt).sort((a, b) => a.name.localeCompare(b.name, 'vi'))
    const byName = new Map<string, BibleItem>()
    for (const c of list) for (const alias of (c.fields.aliases ?? '').split(',')) byName.set(fold(alias), c)
    for (const c of list) byName.set(fold(c.name), c)
    return { list, find: (name: string) => byName.get(fold(name)) }
  }, [data])
}

function Avatar({ name, photo }: { name: string; photo?: string | null }) {
  return <span className="script-avatar" aria-hidden="true">{photo ? <img src={photo} alt="" /> : name.charAt(0).toUpperCase()}</span>
}

/** Stored content drawn by the editor's own schema, formatting included. */
function Rich({ content }: { content: PMNode | Fragment }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = content instanceof Fragment ? content.firstChild : content
    if (!node) return ref.current!.replaceChildren()
    const s = DOMSerializer.fromSchema(node.type.schema)
    ref.current!.replaceChildren(content instanceof Fragment ? s.serializeFragment(content) : s.serializeNode(content))
  }, [content])
  return <div ref={ref} />
}

const blocks = (doc: PMNode) => doc.content.content

/** Colour and side follow the order speakers first appear in the scene: every second one on the right. */
const toneOf = (cast: (string | null)[]) => {
  const names = [...new Set(cast.filter((n) => n !== null))]
  return (speaker: string) => {
    const i = names.indexOf(speaker)
    return `tone-${i % 4}${i % 2 ? ' right' : ''}`
  }
}

/** Read-only chat view of a scene. */
export function ScriptReader({ json, workId }: { json: string; workId: string }) {
  const characters = useCharacters(workId)
  const doc = useMemo(() => docFromJson(json), [json])
  const tone = toneOf(blocks(doc).map((n) => (n.type.name === 'paragraph' ? parseLine(n).speaker : null)))
  return (
    <ol className="script reader-prose" aria-label="Nội dung cảnh">
      {blocks(doc).map((node, i) => {
        if (node.type.name !== 'paragraph') return <li key={i} className="script-line other"><Rich content={node} /></li>
        if (!node.content.size) return null
        const { speaker, start } = parseLine(node)
        if (speaker === null) return <li key={i} className="script-line narration"><div className="script-bubble"><Rich content={node.content} /></div></li>
        return (
          <li key={i} className={`script-line dialogue ${tone(speaker)}`}>
            <Avatar name={speaker} photo={characters.find(speaker)?.photo} />
            <div className="script-bubble">
              <b className="script-name">{speaker}</b>
              <Rich content={node.content.cut(start)} />
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/**
 * Chat-style editing of the open scene. It only dispatches transactions on the chapter's Tiptap
 * editor, so saving, history, find, versions and tab locking are the ordinary ones.
 */
export function ScriptEditor({ editor, workId, locked }: { editor: Editor; workId: string; locked: boolean }) {
  const characters = useCharacters(workId)
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const find = findKey.getState(e.state)
      const match = find?.matches[find.current]
      return { doc: e.state.doc, hit: match ? e.state.doc.resolve(match.from).index(0) : -1 }
    },
    equalityFn: (a, b) => a.doc === b?.doc && a.hit === b.hit,
  })
  const root = useRef<HTMLDivElement>(null)
  const [focus, setFocus] = useState<number | null>(null)
  const [newName, setNewName] = useState('')

  useEffect(() => {
    if (focus === null) return
    root.current?.querySelector<HTMLTextAreaElement>(`[data-line="${focus}"]`)?.focus()
    setFocus(null)
  }, [focus])
  useEffect(() => {
    root.current?.querySelector('.script-line.hit')?.scrollIntoView({ block: 'center' })
  }, [s.hit])

  const edit = (fn: (tr: Transaction) => void) => {
    if (!editor.isEditable) return
    const tr = editor.state.tr
    fn(tr)
    editor.view.dispatch(tr)
  }
  const at = (tr: Transaction, i: number) => blockPos(tr.doc, i)
  // Adding, moving, deleting and re-assigning lines are each their own undo step.
  const step = (fn: (tr: Transaction) => void) => edit((tr) => fn(closeHistory(tr)))

  /** Insert before block `index`; without one, at the end (reusing a trailing empty line). */
  function addLine(speaker: string | null, index?: number) {
    const doc = editor.state.doc
    const last = doc.lastChild!
    if (index === undefined && last.type.name === 'paragraph' && !last.content.size) {
      const i = doc.childCount - 1
      if (speaker !== null) step((tr) => setSpeaker(tr, at(tr, i), speaker))
      return setFocus(i)
    }
    const i = index ?? doc.childCount
    step((tr) => tr.insert(at(tr, i), lineNode(tr.doc, speaker)))
    setFocus(i)
  }

  const move = (i: number, dir: -1 | 1) =>
    step((tr) => {
      const node = tr.doc.child(i)
      const from = at(tr, i)
      tr.delete(from, from + node.nodeSize)
      tr.insert(at(tr, i + dir), node)
    })

  const remove = (i: number) => {
    if (editor.state.doc.child(i).textContent.trim() && !confirm('Xóa dòng này? Có thể bấm Hoàn tác để lấy lại.')) return
    step((tr) => tr.delete(at(tr, i), at(tr, i) + tr.doc.child(i).nodeSize))
  }

  function addCharacter(e: FormEvent) {
    e.preventDefault()
    const name = newName.replace(/:/g, ' ').trim()
    if (!name || !editor.isEditable) return
    setNewName('')
    const known = characters.find(name)
    addLine(known?.name ?? name)
    if (!known) {
      createBibleItem(workId, 'character', name, Math.max(0, ...characters.list.map((c) => c.order)) + 1)
        .catch((err) => alert(`Chưa thêm được nhân vật vào Sổ tay: ${err.message}`))
    }
  }

  function onKeyDown(e: KeyboardEvent, speaker: string | null, i: number) {
    if (e.nativeEvent.isComposing) return
    const mod = e.ctrlKey || e.metaKey
    const key = e.key.toLowerCase()
    if (e.key === 'Enter' && !e.shiftKey && !mod) addLine(speaker, i + 1)
    else if (mod && key === 'z' && !e.shiftKey) editor.commands.undo()
    else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) editor.commands.redo()
    else return
    e.preventDefault()
  }

  const parsed = blocks(s.doc).map((node) => (node.type.name === 'paragraph' ? parseLine(node) : null))
  // Names written into the scene stay selectable even if the Story Bible has no such character.
  const names = [...new Set([...characters.list.map((c) => c.name), ...parsed.flatMap((l) => l?.speaker ?? [])])]
  const count = s.doc.childCount
  const tone = toneOf(parsed.map((l) => l?.speaker ?? null))

  return (
    <div className="script" ref={root}>
      <ol aria-label="Các dòng của cảnh">
        {parsed.map((line, i) => {
          const menu = !locked && (
            <Menu
              label={`Thao tác cho dòng ${i + 1}`}
              items={[
                { label: 'Chuyển lên', icon: <ArrowUp size={16} />, onSelect: () => move(i, -1), disabled: i === 0 },
                { label: 'Chuyển xuống', icon: <ArrowDown size={16} />, onSelect: () => move(i, 1), disabled: i === count - 1 },
                { label: 'Thêm dòng bên dưới', icon: <ListPlus size={16} />, onSelect: () => addLine(line?.speaker ?? null, i + 1) },
                { label: 'Xóa dòng', icon: <Trash2 size={16} />, danger: true, onSelect: () => remove(i) },
              ]}
            />
          )
          const hit = i === s.hit ? 'hit' : ''
          if (!line) {
            return (
              <li key={i} className={`script-line other ${hit}`}>
                <div className="script-bubble">
                  <span className="muted small">Đoạn định dạng (giữ nguyên)</span>
                  <Rich content={s.doc.child(i)} />
                </div>
                {menu}
              </li>
            )
          }
          const { speaker, text } = line
          return (
            <li key={i} className={`script-line ${speaker === null ? 'narration' : `dialogue ${tone(speaker)}`} ${hit}`}>
              {speaker !== null && <Avatar name={speaker} photo={characters.find(speaker)?.photo} />}
              <div className="script-bubble">
                <select
                  className="script-name"
                  aria-label={`Người nói dòng ${i + 1}`}
                  title="Chọn người nói"
                  value={speaker ?? ''}
                  disabled={locked}
                  onChange={(e) => step((tr) => setSpeaker(tr, at(tr, i), e.target.value || null))}
                >
                  <option value="">Lời dẫn</option>
                  {names.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
                <div className="script-grow" data-value={text}>
                  <textarea
                    rows={1}
                    data-line={i}
                    aria-label={`Dòng ${i + 1}`}
                    placeholder={speaker === null ? 'Lời dẫn…' : 'Lời thoại…'}
                    value={text}
                    readOnly={locked}
                    onChange={(e) => edit((tr) => setText(tr, at(tr, i), e.target.value))}
                    onKeyDown={(e) => onKeyDown(e, speaker, i)}
                  />
                </div>
              </div>
              {menu}
            </li>
          )
        })}
      </ol>
      {!locked && (
        <div className="script-add" role="group" aria-label="Thêm dòng mới">
          <button type="button" className="btn small" onClick={() => addLine(null)}><Plus size={16} /> Lời dẫn</button>
          {names.map((n) => (
            <button key={n} type="button" className="btn small" onClick={() => addLine(n)}>
              <Avatar name={n} photo={characters.find(n)?.photo} /> {n}
            </button>
          ))}
          <form onSubmit={addCharacter}>
            <input aria-label="Tên nhân vật mới" placeholder="Nhân vật mới…" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <button type="submit" className="icon-btn" aria-label="Thêm nhân vật mới" title="Thêm nhân vật mới" disabled={!newName.trim()}><UserPlus size={18} /></button>
          </form>
        </div>
      )}
    </div>
  )
}
