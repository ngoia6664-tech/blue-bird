// Real REST + firestore.rules, against the emulators: npm run test:emu
import { expect, test } from 'bun:test'
import * as act from './actions'
import { commit, get, list, patch, type Db } from './store'

const project = 'demo-novel-studio'

test('write, edit, protect canon, trash and restore', async () => {
  // Auth emulator: sign up with the allowed email, mark it verified, sign in again.
  const auth = (path: string, body: object, headers: Record<string, string> = {}) =>
    fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }).then((r) => r.json() as any)
  const creds = { email: 'lquynhnhu9726@gmail.com', password: 'secret123', returnSecureToken: true }
  const { localId } = await auth('accounts:signUp?key=x', creds)
  await auth(`projects/${project}/accounts:update`, { localId, emailVerified: true }, { authorization: 'Bearer owner' })
  const { idToken } = await auth('accounts:signInWithPassword?key=x', creds)
  const logged: string[] = []
  const db: Db = { session: { idToken, uid: localId, email: creds.email }, projectId: project, base: 'http://127.0.0.1:8080/v1', log: (p) => logged.push(p) }

  const { workId } = await act.createWork(db, { title: 'Chat thử', format: 'chat' })
  const { chapterId } = await act.createChapter(db, workId, { label: 'Cảnh 1', content: '**Lan:** Chào em\nTrời mưa.' })
  const first = await act.readChapter(db, workId, chapterId)
  expect(first).toMatchObject({ rev: 1, content: '**Lan:** Chào em\n\nTrời mưa.' })

  await act.updateChapter(db, workId, chapterId, { mode: 'append', rev: 1, content: '**Minh:** Về thôi' })
  expect((await act.readChapter(db, workId, chapterId)).content).toContain('**Minh:** Về thôi')
  await expect(act.updateChapter(db, workId, chapterId, { mode: 'replace', rev: 1, content: 'đè' })).rejects.toThrow('đã thay đổi')
  expect((await list(db, `works/${workId}/chapters/${chapterId}/versions`)).map((v) => v.kind)).toEqual(['pre-replace'])
  expect((await get(db, `works/${workId}`))!.data).toMatchObject({ chapterCount: 1, wordCount: 8, format: 'chat' })

  const { id: canon } = await act.saveItem(db, workId, { kind: 'canon', name: 'Lan mồ côi', fields: { body: 'x' } })
  await expect(act.saveItem(db, workId, { id: canon, fields: { body: 'y' } })).rejects.toThrow('Canon')
  await expect(act.trash(db, 'item', workId, canon)).rejects.toThrow('canon')
  await act.saveItem(db, workId, { kind: 'outline', fields: { body: 'một' } })
  await act.saveItem(db, workId, { kind: 'outline', fields: { body: 'hai' } })
  const { id: person } = await act.saveItem(db, workId, { kind: 'character', name: 'Lan', fields: { role: 'chính' } })
  await act.saveItem(db, workId, { id: person, fields: { age: '20' } })
  const work = await act.getWork(db, workId)
  expect(work.bible.find((b) => b.id === 'outline')!.fields).toEqual({ body: 'hai' })
  expect(work.bible.find((b) => b.id === person)!.fields).toEqual({ role: 'chính', age: '20' })
  expect(logged).toEqual([`works/${workId}/bible/outline`, `works/${workId}/bible/${person}`])

  await act.trash(db, 'chapter', workId, chapterId)
  expect((await act.getWork(db, workId)).chapters).toEqual([])
  expect((await get(db, `works/${workId}`))!.data).toMatchObject({ chapterCount: 0, wordCount: 0 })
  await act.trash(db, 'chapter', workId, chapterId, true)
  expect((await act.getWork(db, workId)).chapters.length).toBe(1)
  await act.trash(db, 'work', workId, undefined)
  expect(await act.listWorks(db)).toEqual([])

  // Rules still apply: another user's library is closed.
  const stranger = { ...db, session: { ...db.session, uid: 'someone-else' } }
  await expect(commit(stranger, [patch(stranger, 'works/x', { title: 'a' })])).rejects.toThrow('403')
}, 30000)
