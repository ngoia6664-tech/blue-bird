import { expect, test } from 'bun:test'
import { fields, signIn, withServer } from './lib'

test('Firestore values become plain JS', () => {
  expect(fields({
    title: { stringValue: 'A' }, n: { integerValue: '3' }, d: { nullValue: null },
    tags: { arrayValue: {} }, m: { mapValue: { fields: { ok: { booleanValue: true } } } },
  })).toEqual({ title: 'A', n: 3, d: null, tags: [], m: { ok: true } })
})

test('registering keeps other settings and does not duplicate', () => {
  const other = 'model = "x"\n\n[mcp_servers.other]\ncommand = "o"\n'
  const once = withServer(other, 'C:\\a\\old.exe')
  const twice = withServer(`${once}\n[mcp_servers.novel-studio.env]\nA = "1"\n\n[after]\nk = 1\n`, 'C:\\a\\new.exe')
  const parsed = Bun.TOML.parse(twice) as any
  expect(parsed.model).toBe('x')
  expect(parsed.after.k).toBe(1)
  expect(parsed.mcp_servers.other.command).toBe('o')
  expect(parsed.mcp_servers['novel-studio']).toEqual({ command: 'C:\\a\\new.exe', args: ['serve'] })
})

test('another Google account is refused', async () => {
  const jwt = `x.${Buffer.from(JSON.stringify({ email: 'other@gmail.com', user_id: 'u' })).toString('base64url')}.x`
  const real = globalThis.fetch
  globalThis.fetch = (async () => Response.json({ id_token: jwt })) as any
  await expect(signIn('k', 'r')).rejects.toThrow('Sai tài khoản')
  globalThis.fetch = real
})
