import { Fragment, type Node as PMNode } from '@tiptap/pm/model'
import type { Transform } from '@tiptap/pm/transform'

// Chat stories keep the ordinary chapter document: one paragraph per line. A dialogue line starts
// with a bold "Tên:" run (markdown "**Tên:** lời thoại"); any other paragraph is narration.
// Edits touch only the characters that changed, so formatting and other blocks are never rewritten.

export interface Line {
  /** null: narration. */
  speaker: string | null
  /** Hard breaks read as '\n', one position each. */
  text: string
  /** Where `text` begins inside the paragraph (after "Tên: "). */
  start: number
}

export function parseLine(p: PMNode): Line {
  const all = p.textBetween(0, p.content.size, '', '\n')
  const first = p.firstChild
  const name = first?.isText && first.marks.some((m) => m.type.name === 'bold') ? /^\s*([^:]*[^:\s])\s*:\s*$/.exec(first.text!)?.[1] : undefined
  if (!name) return { speaker: null, text: all, start: 0 }
  const start = first!.nodeSize + (all[first!.nodeSize] === ' ' ? 1 : 0)
  return { speaker: name, text: all.slice(start), start }
}

function inline(p: PMNode, text: string, marks: PMNode['marks']) {
  const { schema } = p.type
  const out: PMNode[] = []
  text.split('\n').forEach((part, i) => {
    if (i) out.push(schema.nodes.hardBreak.create())
    if (part) out.push(schema.text(part, marks))
  })
  return out
}

const prefix = (p: PMNode, speaker: string) =>
  p.type.schema.text(`${speaker.replace(/[:\n]/g, ' ').trim()}:`, [p.type.schema.marks.bold.create()])

/** Change the words of the line whose paragraph starts at `pos`. */
export function setText(tr: Transform, pos: number, value: string) {
  const p = tr.doc.nodeAt(pos)!
  const { speaker, text, start } = parseLine(p)
  let a = 0
  while (a < text.length && a < value.length && text[a] === value[a]) a++
  let b = 0
  while (b < text.length - a && b < value.length - a && text[text.length - 1 - b] === value[value.length - 1 - b]) b++
  const from = pos + 1 + start + a
  const to = pos + 1 + start + text.length - b
  let insert = value.slice(a, value.length - b)
  // The speech must not run into "Tên:" (nor inherit its bold).
  const needsGap = speaker !== null && a === 0 && insert && start === p.firstChild!.nodeSize && !/\s$/.test(p.firstChild!.text!)
  if (needsGap) insert = ` ${insert}`
  const marks = speaker !== null && a === 0 ? [] : tr.doc.resolve(from).marks()
  tr.replaceWith(from, to, Fragment.from(inline(p, insert, marks)))
  return tr
}

/** Give the line at `pos` another speaker, or make it narration (null). */
export function setSpeaker(tr: Transform, pos: number, speaker: string | null) {
  const p = tr.doc.nodeAt(pos)!
  const { start } = parseLine(p)
  const head = speaker === null ? [] : [prefix(p, speaker), p.type.schema.text(' ')]
  tr.replaceWith(pos + 1, pos + 1 + start, Fragment.from(head))
  return tr
}

/** A new paragraph for `speaker` (null: narration). */
export function lineNode(doc: PMNode, speaker: string | null, text = '') {
  const { paragraph } = doc.type.schema.nodes
  const empty = paragraph.create()
  const content = speaker === null ? inline(empty, text, []) : [prefix(empty, speaker), ...inline(empty, text && ` ${text}`, [])]
  return paragraph.create(null, content)
}

/** Position of the n-th top-level block. */
export function blockPos(doc: PMNode, index: number) {
  let pos = 0
  for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize
  return pos
}
