// What ChatGPT may do. Document shapes mirror src/data; text conversion is the app's own code.
import { randomUUID } from 'node:crypto'
import { CHAPTER_SIZE_MAX_BYTES } from '../src/config'
import { jsonToMd, mdToNodes, toContent } from '../src/doc/convert'
import { utf8Bytes } from '../src/format'
import { commit, get, list, patch, set, type Db } from './store'

const newId = () => randomUUID().replace(/-/g, '').slice(0, 20)
const alive = (x: { deletedAt?: number | null }) => !x.deletedAt
const byOrder = (a: any, b: any) => a.order - b.order

export const ITEM_FIELDS = {
  character: ['aliases', 'role', 'age', 'appearance', 'personality', 'bio', 'abilities', 'current', 'notes'],
  thread: ['description', 'notes'],
  canon: ['body'],
  outline: ['body'],
  style: ['pov', 'addressing', 'dialogue', 'description', 'personality', 'world', 'invariants', 'continuity'],
}
export type ItemKind = keyof typeof ITEM_FIELDS
// Places and notes are shown as canon in the app, so they are protected like canon.
const CANON = ['canon', 'place', 'note']

async function need(db: Db, path: string, what: string) {
  const d = await get(db, path)
  if (!d) throw new Error(`Không tìm thấy ${what}.`)
  return d
}
async function liveWork(db: Db, workId: string) {
  const w = await need(db, `works/${workId}`, 'tác phẩm')
  if (w.data.deletedAt) throw new Error('Tác phẩm đang ở thùng rác. Hãy khôi phục trước.')
  return w.data
}

export async function listWorks(db: Db) {
  return (await list(db, 'works')).filter(alive)
    .map(({ id, title, format, status, chapterCount, wordCount, description }) => ({ id, title, format: format ?? 'novel', status, chapterCount, wordCount, description }))
}

export async function getWork(db: Db, workId: string) {
  const work = await liveWork(db, workId)
  const chapters = (await list(db, `works/${workId}/chapters`)).filter(alive).sort(byOrder)
    .map(({ id, label, title, status, wordCount, note }) => ({ id, label, title, status, wordCount, note }))
  const bible = (await list(db, `works/${workId}/bible`)).filter(alive).sort(byOrder)
    .map(({ id, kind, name, status, fields, relations }) => ({ id, kind, name, status, fields, ...(relations?.length && { relations }) }))
  return { title: work.title, format: work.format ?? 'novel', description: work.description, chapters, bible }
}

export async function readChapter(db: Db, workId: string, chapterId: string) {
  const ch = (await need(db, `works/${workId}/chapters/${chapterId}`, 'chương')).data
  const content = (await get(db, `works/${workId}/contents/${chapterId}`))?.data
  return { label: ch.label, title: ch.title, status: ch.status, rev: content?.rev ?? 0, content: content ? jsonToMd(content.json) : '' }
}

export async function createWork(db: Db, input: { title: string; format?: 'novel' | 'chat'; description?: string; genre?: string }) {
  const id = newId()
  const now = Date.now()
  await commit(db, [set(db, `works/${id}`, {
    title: input.title, aliases: [], genre: input.genre ?? '', tags: [], status: 'writing', description: input.description ?? '', privateNote: '',
    hasCover: false, chapterCount: 0, wordCount: 0, lastChapterId: null, createdAt: now, updatedAt: now, lastOpenedAt: now, deletedAt: null,
    ...(input.format === 'chat' && { format: 'chat' }),
  })])
  return { workId: id }
}

export async function updateWork(db: Db, workId: string, change: { title?: string; description?: string; genre?: string; status?: string }) {
  const old = await liveWork(db, workId)
  db.log?.(`works/${workId}`, old)
  await commit(db, [patch(db, `works/${workId}`, { ...change, updatedAt: Date.now() })])
  return { ok: true }
}

function checked(content: { json: string; text: string; words: number }) {
  if (utf8Bytes(content.json) + utf8Bytes(content.text) > CHAPTER_SIZE_MAX_BYTES) throw new Error('Chương quá dài (giới hạn ~1 MB). Hãy chia nhỏ.')
  return content
}
const contentData = (c: { json: string; text: string }, rev: number) => ({ json: c.json, text: c.text, rev, updatedAt: Date.now(), deviceId: 'chatgpt' })

export async function createChapter(db: Db, workId: string, input: { label: string; title?: string; content?: string }) {
  await liveWork(db, workId)
  const order = Math.max(0, ...(await list(db, `works/${workId}/chapters`)).map((c) => c.order)) + 1
  const content = input.content?.trim() ? checked(toContent(mdToNodes(input.content))) : null
  const id = newId()
  const now = Date.now()
  await commit(db, [
    set(db, `works/${workId}/chapters/${id}`, {
      label: input.label, title: input.title ?? '', order, status: 'draft', note: '', wordCount: content?.words ?? 0,
      createdAt: now, updatedAt: now, lastSnapshotAt: 0, deletedAt: null,
    }),
    ...(content ? [set(db, `works/${workId}/contents/${id}`, contentData(content, 1))] : []),
    patch(db, `works/${workId}`, { updatedAt: now }, { chapterCount: 1, wordCount: content?.words ?? 0 }),
  ])
  return { chapterId: id, rev: content ? 1 : 0 }
}

export async function updateChapter(db: Db, workId: string, chapterId: string, change: {
  content?: string; mode?: 'append' | 'replace'; rev?: number; label?: string; title?: string; status?: string; note?: string
}) {
  await liveWork(db, workId)
  const chPath = `works/${workId}/chapters/${chapterId}`
  const ch = (await need(db, chPath, 'chương')).data
  if (ch.deletedAt) throw new Error('Chương đang ở thùng rác. Hãy khôi phục trước.')
  const { content: md, mode, rev, ...meta } = change
  const now = Date.now()
  if (md === undefined) {
    db.log?.(chPath, ch)
    await commit(db, [patch(db, chPath, { ...meta, updatedAt: now })])
    return { ok: true }
  }
  if (!mode) throw new Error('Thiếu mode: "append" (viết tiếp) hoặc "replace" (viết lại cả chương).')
  const cur = await get(db, `works/${workId}/contents/${chapterId}`)
  if ((cur?.data.rev ?? 0) !== rev) throw new Error('Chương đã thay đổi so với lúc đọc. Hãy gọi read_chapter lại.')
  let nodes = mdToNodes(md)
  if (!nodes.length) throw new Error('Nội dung trống.')
  // Appending keeps the existing blocks as they are (alignment, lists), not a markdown round-trip.
  if (mode === 'append' && cur) {
    const old: any[] = JSON.parse(cur.data.json).content ?? []
    const blank = old.length === 1 && old[0].type === 'paragraph' && !old[0].content
    if (!blank) nodes = [...old, ...nodes]
  }
  const next = checked(toContent(nodes))
  const nextRev = (cur?.data.rev ?? 0) + 1
  await commit(db, [
    ...(cur ? [set(db, `${chPath}/versions/${newId()}`, { json: cur.data.json, kind: 'pre-replace', label: 'Trước khi ChatGPT sửa', createdAt: now })] : []),
    set(db, `works/${workId}/contents/${chapterId}`, contentData(next, nextRev), cur?.updateTime),
    patch(db, chPath, { ...meta, wordCount: next.words, updatedAt: now }),
    patch(db, `works/${workId}`, { updatedAt: now }, { wordCount: next.words - (ch.wordCount ?? 0) }),
  ])
  return { ok: true, rev: nextRev, words: next.words }
}

export async function saveItem(db: Db, workId: string, input: {
  kind?: ItemKind; id?: string; name?: string; status?: string; fields?: Record<string, string>
  relations?: { targetId: string; label: string; reverse?: string }[]
}) {
  await liveWork(db, workId)
  const dir = `works/${workId}/bible`
  const fixed = input.kind === 'outline' || input.kind === 'style' ? input.kind : undefined
  const id = input.id ?? fixed
  const old = id ? await get(db, `${dir}/${id}`) : null
  if (id && !old && !fixed) throw new Error('Không tìm thấy mục.')
  const kind = (old?.data.kind ?? input.kind) as ItemKind
  if (old && CANON.includes(kind)) throw new Error('Canon đã chốt: chỉ được thêm mục mới, không được sửa.')
  if (!ITEM_FIELDS[kind]) throw new Error('Không sửa được loại mục này.')
  const unknown = Object.keys(input.fields ?? {}).filter((k) => !ITEM_FIELDS[kind].includes(k))
  if (unknown.length) throw new Error(`Trường không hợp lệ: ${unknown.join(', ')}. Hợp lệ: ${ITEM_FIELDS[kind].join(', ')}.`)
  const now = Date.now()
  const status = input.status ?? (kind === 'thread' && !old ? 'open' : undefined)
  if (old) {
    db.log?.(`${dir}/${id}`, old.data)
    await commit(db, [patch(db, `${dir}/${id}`, {
      ...(input.name && { name: input.name }), ...(status !== undefined && { status }), ...(input.relations && { relations: input.relations }),
      ...Object.fromEntries(Object.entries(input.fields ?? {}).map(([k, v]) => [`fields.${k}`, v])), updatedAt: now,
    })])
    return { id }
  }
  const name = input.name ?? (fixed === 'outline' ? 'Tổng đề cương' : fixed === 'style' ? 'Quy tắc văn phong' : '')
  if (!name) throw new Error('Thiếu tên.')
  const newItem = id ?? newId()
  const order = fixed ? 0 : Math.max(0, ...(await list(db, dir)).filter((b) => b.kind === kind).map((b) => b.order)) + 1
  await commit(db, [set(db, `${dir}/${newItem}`, {
    kind, name, fields: input.fields ?? {}, status: status ?? '', order, tags: [], links: { characters: [], places: [], events: [], chapters: [] },
    relations: input.relations ?? [], createdAt: now, updatedAt: now, deletedAt: null,
  })])
  return { id: newItem }
}

/** Moves to the app's trash (restorable). Nothing is ever deleted for good. */
export async function trash(db: Db, type: 'work' | 'chapter' | 'item', workId: string, id: string | undefined, restore = false) {
  const now = Date.now()
  const deletedAt = restore ? null : now
  if (type === 'work') {
    await need(db, `works/${workId}`, 'tác phẩm')
    await commit(db, [patch(db, `works/${workId}`, { deletedAt })])
    return { ok: true }
  }
  if (!id) throw new Error('Thiếu id.')
  const path = `works/${workId}/${type === 'chapter' ? 'chapters' : 'bible'}/${id}`
  const old = (await need(db, path, type === 'chapter' ? 'chương' : 'mục')).data
  if (type === 'item' && (CANON.includes(old.kind) || old.kind === 'outline' || old.kind === 'style')) {
    throw new Error('Không được xóa canon, tổng đề cương hay quy tắc văn phong. Hãy tự xóa trong app nếu cần.')
  }
  if (!!old.deletedAt === !restore) return { ok: true }
  const sign = restore ? 1 : -1
  await commit(db, [
    patch(db, path, { deletedAt, updatedAt: now }),
    ...(type === 'chapter' ? [patch(db, `works/${workId}`, { updatedAt: now }, { chapterCount: sign, wordCount: sign * (old.wordCount ?? 0) })] : []),
  ])
  return { ok: true }
}
