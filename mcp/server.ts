// novel-studio-mcp.exe: double-click = sign in + register with the ChatGPT app; "serve" = MCP over stdio.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import * as act from './actions'
import { EMAIL, signIn, withServer } from './lib'
import type { Db } from './store'

// Inlined at build time from ../.env.local. Public identifiers, not secrets.
const apiKey = process.env.VITE_FIREBASE_API_KEY!
const authDomain = process.env.VITE_FIREBASE_AUTH_DOMAIN!
const projectId = process.env.VITE_FIREBASE_PROJECT_ID!

const dataDir = join(process.env.APPDATA ?? homedir(), 'NovelStudio')
// shortcut: refresh token in a plain file in the user's profile (like a browser profile); use Windows Credential Manager if the PC is shared.
const authFile = join(dataDir, 'auth.json')

async function session() {
  if (!existsSync(authFile)) throw new Error('Chưa đăng nhập. Hãy chạy file novel-studio-mcp.exe một lần.')
  return signIn(apiKey, JSON.parse(readFileSync(authFile, 'utf8')).refreshToken)
}

const GUIDE = `Novel Studio là app viết truyện tiếng Việt. Trước khi viết, gọi get_work để đọc đề cương (kind "outline"), tình tiết cần viết ("thread"), canon ("canon", "place", "note"), nhân vật và quy tắc văn phong ("style"). Không viết trái canon.
Nội dung chương là Markdown, mỗi đoạn một dòng. Truyện chat (format "chat"): mỗi dòng là một lời thoại "**Tên nhân vật:** lời thoại", dòng không có tên là lời dẫn.
Muốn sửa chương phải read_chapter trước để lấy rev. Chỉ xóa khi người dùng yêu cầu rõ ràng.`

const STATUS = {
  work: z.enum(['writing', 'paused', 'done']).optional(),
  chapter: z.enum(['draft', 'revising', 'final']).optional(),
}
const id = z.string().regex(/^[A-Za-z0-9_-]+$/)

function db(s: Awaited<ReturnType<typeof session>>): Db {
  return {
    session: s,
    projectId,
    log: (path, before) => appendFileSync(join(dataDir, 'history.jsonl'), JSON.stringify({ at: new Date().toISOString(), path, before }) + '\n'),
  }
}

async function serve() {
  const server = new McpServer({ name: 'novel-studio', version: '0.2.0' }, { instructions: GUIDE })
  const tool = (name: string, description: string, shape: z.ZodRawShape, annotations: object, run: (db: Db, a: any) => Promise<unknown>) =>
    server.registerTool(name, { description, inputSchema: shape, annotations }, async (a: any) => ({
      content: [{ type: 'text' as const, text: JSON.stringify(await run(db(await session()), a)) }],
    }))
  const read = { readOnlyHint: true }
  const write = { readOnlyHint: false, destructiveHint: false }

  tool('list_works', 'Liệt kê các tác phẩm.', {}, read, (d) => act.listWorks(d))
  tool('get_work', `${GUIDE}\n\nTrả về danh sách chương và Sổ tay của một tác phẩm.`, { workId: id }, read, (d, a) => act.getWork(d, a.workId))
  tool('read_chapter', 'Đọc nội dung một chương (hoặc cảnh) và rev của nó.', { workId: id, chapterId: id }, read, (d, a) => act.readChapter(d, a.workId, a.chapterId))
  tool('create_work', 'Tạo tác phẩm mới. format "chat" là truyện chat / kịch bản.', { title: z.string().min(1), format: z.enum(['novel', 'chat']).optional(), description: z.string().optional(), genre: z.string().optional() }, write, (d, a) => act.createWork(d, a))
  tool('update_work', 'Sửa tên, mô tả, thể loại, trạng thái tác phẩm.', { workId: id, title: z.string().min(1).optional(), description: z.string().optional(), genre: z.string().optional(), status: STATUS.work }, write, (d, { workId, ...c }) => act.updateWork(d, workId, c))
  tool('create_chapter', 'Thêm chương (hoặc cảnh) mới vào cuối, kèm nội dung Markdown.', { workId: id, label: z.string().min(1).describe('VD "Chương 5" hoặc "Cảnh 2"'), title: z.string().optional(), content: z.string().optional() }, write, (d, { workId, ...c }) => act.createChapter(d, workId, c))
  tool('update_chapter', 'Viết tiếp (mode "append"), viết lại (mode "replace") hoặc đổi tên, trạng thái, ghi chú của chương. Sửa nội dung cần rev từ read_chapter; bản cũ được lưu vào lịch sử phiên bản.', { workId: id, chapterId: id, content: z.string().optional(), mode: z.enum(['append', 'replace']).optional(), rev: z.number().int().optional(), label: z.string().min(1).optional(), title: z.string().optional(), status: STATUS.chapter, note: z.string().optional() }, { readOnlyHint: false, destructiveHint: true }, (d, { workId, chapterId, ...c }) => act.updateChapter(d, workId, chapterId, c))
  tool('save_item', `Thêm (không có id) hoặc sửa (có id) một mục Sổ tay. Canon chỉ thêm được. Trường hợp lệ: ${Object.entries(act.ITEM_FIELDS).map(([k, f]) => `${k}: ${f.join(', ')}`).join('; ')}. status của thread: open (chưa viết), developing, resolved (đã viết).`, { workId: id, kind: z.enum(['character', 'thread', 'canon', 'outline', 'style']).optional(), id: id.optional(), name: z.string().min(1).optional(), status: z.enum(['open', 'developing', 'resolved']).optional(), fields: z.record(z.string(), z.string()).optional(), relations: z.array(z.object({ targetId: id, label: z.string(), reverse: z.string().optional() })).optional().describe('Chỉ cho nhân vật; thay toàn bộ danh sách quan hệ') }, { readOnlyHint: false, destructiveHint: true }, (d, { workId, ...c }) => act.saveItem(d, workId, c))
  tool('move_to_trash', 'Xóa (chuyển vào thùng rác) tác phẩm, chương hoặc mục Sổ tay; restore: true để khôi phục.', { type: z.enum(['work', 'chapter', 'item']), workId: id, id: id.optional().describe('id chương hoặc mục'), restore: z.boolean().optional() }, { readOnlyHint: false, destructiveHint: true }, (d, a) => act.trash(d, a.type, a.workId, a.id, a.restore))

  await server.connect(new StdioServerTransport())
}

const page = (nonce: string) => `<!doctype html><meta charset="utf-8"><title>Đăng nhập Novel Studio</title>
<body style="font:18px system-ui;max-width:32rem;margin:4rem auto;text-align:center">
<p>Đăng nhập bằng <b>${EMAIL}</b></p><button style="font:inherit;padding:.6em 1.2em">Đăng nhập Google</button><p id="m"></p>
<script type="module">
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-app.js'
import { getAuth, GoogleAuthProvider, signInWithPopup, inMemoryPersistence, setPersistence } from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js'
const auth = getAuth(initializeApp(${JSON.stringify({ apiKey, authDomain, projectId })}))
await setPersistence(auth, inMemoryPersistence)
document.querySelector('button').onclick = async () => {
  const m = document.getElementById('m')
  try {
    const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account', login_hint: ${JSON.stringify(EMAIL)} })
    const { user } = await signInWithPopup(auth, p)
    const r = await fetch('/done', { method: 'POST', body: JSON.stringify({ nonce: ${JSON.stringify(nonce)}, refreshToken: user.refreshToken }) })
    m.textContent = await r.text()
  } catch (e) { m.textContent = 'Lỗi: ' + e.message }
}
</script>`

/** Opens a one-off local page ("localhost" is an authorized Firebase domain) and waits for the sign-in. */
function login(): Promise<void> {
  const nonce = randomUUID()
  return new Promise((resolve, reject) => {
    const http = createServer(async (req, res) => {
      res.setHeader('content-type', 'text/html; charset=utf-8')
      if (req.method === 'GET' && req.url === `/?s=${nonce}`) return res.end(page(nonce))
      if (req.method !== 'POST' || req.url !== '/done') return res.writeHead(404).end()
      try {
        let body = ''
        for await (const c of req) body += c
        const data = JSON.parse(body)
        if (data.nonce !== nonce) return res.writeHead(403).end()
        await signIn(apiKey, data.refreshToken)
        mkdirSync(dataDir, { recursive: true })
        writeFileSync(authFile, JSON.stringify({ refreshToken: data.refreshToken }), { mode: 0o600 })
        res.end('Đăng nhập xong. Đóng tab này được rồi.')
        http.close()
        http.closeAllConnections()
        resolve()
      } catch (e) {
        res.writeHead(400).end((e as Error).message) // wrong account: the page stays open to retry
      }
    })
    http.on('error', reject)
    http.listen(0, 'localhost', () => {
      const url = `http://localhost:${(http.address() as { port: number }).port}/?s=${nonce}`
      console.log(`Đang mở trình duyệt. Nếu không thấy, dán địa chỉ này vào Chrome:\n${url}`)
      spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore' })
    })
  })
}

async function setup() {
  await login()
  const codexDir = process.env.CODEX_HOME ?? join(homedir(), '.codex')
  const config = join(codexDir, 'config.toml')
  mkdirSync(codexDir, { recursive: true })
  const old = existsSync(config) ? readFileSync(config, 'utf8') : ''
  if (old) writeFileSync(`${config}.bak`, old)
  writeFileSync(config, withServer(old, process.execPath))
  console.log('\nXong. Tắt hẳn app ChatGPT rồi mở lại, vào Codex và gõ: liệt kê truyện của tôi')
  console.log('Đừng di chuyển hay đổi tên file .exe này. Nếu di chuyển, chạy lại nó một lần.')
}

if (process.argv[2] === 'serve') await serve()
else {
  await setup().catch((e) => console.error(`Lỗi: ${e.message}`))
  console.log('\nNhấn Enter để đóng.')
  process.stdin.once('data', () => process.exit(0))
}
