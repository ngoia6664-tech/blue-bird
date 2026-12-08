// Firestore over REST with the writer's ID token (firestore.rules apply), including atomic commits.
import { fields, type Session } from './lib'

export interface Db {
  session: Session
  projectId: string
  /** Only tests point this at the emulator. */
  base?: string
  /** Receives a document's old data before it is edited (the app keeps no history for these). */
  log?: (path: string, before: unknown) => void
}

const root = (db: Db) => `projects/${db.projectId}/databases/(default)/documents/users/${db.session.uid}`

async function call(db: Db, url: string, init: RequestInit = {}) {
  return fetch(`${db.base ?? 'https://firestore.googleapis.com/v1'}/${url}`, {
    ...init, headers: { authorization: `Bearer ${db.session.idToken}`, 'content-type': 'application/json' },
  })
}

export async function get(db: Db, path: string) {
  const r = await call(db, `${root(db)}/${path}`)
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`Không đọc được dữ liệu (${r.status}).`)
  const d = (await r.json()) as any
  return { data: fields(d.fields) as Record<string, any>, updateTime: d.updateTime as string }
}

export async function list(db: Db, path: string) {
  const out: Record<string, any>[] = []
  let page = ''
  do {
    const r = await call(db, `${root(db)}/${path}?pageSize=300&pageToken=${page}`)
    if (!r.ok) throw new Error(`Không đọc được dữ liệu (${r.status}).`)
    const body = (await r.json()) as any
    for (const d of body.documents ?? []) out.push({ id: d.name.split('/').pop(), ...fields(d.fields) })
    page = body.nextPageToken ?? ''
  } while (page)
  return out
}

export function value(v: unknown): any {
  if (v === null) return { nullValue: null }
  if (typeof v === 'string') return { stringValue: v }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(value) } }
  return { mapValue: { fields: encode(v as object) } }
}
const encode = (o: object) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, value(v)]))

/** Whole new document (or overwrite, guarded by `updateTime`). */
export const set = (db: Db, path: string, data: object, updateTime?: string) => ({
  update: { name: `${root(db)}/${path}`, fields: encode(data) },
  currentDocument: updateTime ? { updateTime } : { exists: false },
})

/** Change only the given keys ("fields.body" reaches into a map) of an existing document. */
export function patch(db: Db, path: string, data: Record<string, unknown>, add: Record<string, number> = {}) {
  const nested: Record<string, any> = {}
  for (const [key, v] of Object.entries(data)) {
    const [a, b] = key.split('.')
    if (b) (nested[a] ??= {})[b] = v
    else nested[a] = v
  }
  return {
    update: { name: `${root(db)}/${path}`, fields: encode(nested) },
    updateMask: { fieldPaths: Object.keys(data) },
    updateTransforms: Object.entries(add).map(([fieldPath, n]) => ({ fieldPath, increment: value(n) })),
    currentDocument: { exists: true },
  }
}

/** All writes or none. */
export async function commit(db: Db, writes: object[]) {
  const r = await call(db, `${root(db).split('/users/')[0]}:commit`, { method: 'POST', body: JSON.stringify({ writes }) })
  if (r.ok) return
  const error = await r.text()
  if (/FAILED_PRECONDITION|ALREADY_EXISTS|ABORTED/.test(error)) throw new Error('Dữ liệu vừa bị sửa ở nơi khác. Hãy đọc lại rồi thử lại.')
  throw new Error(`Không ghi được dữ liệu (${r.status}): ${error.slice(0, 300)}`)
}
