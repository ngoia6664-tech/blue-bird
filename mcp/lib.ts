// Firebase access with the writer's own sign-in over REST, so firestore.rules still apply.

/** The only account whose library this tool may open. Must also be listed in firestore.rules. */
export const EMAIL = 'lquynhnhu9726@gmail.com'

export interface Session { idToken: string; uid: string; email: string }

export async function signIn(apiKey: string, refreshToken: string): Promise<Session> {
  const r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${apiKey}`, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }),
  })
  if (!r.ok) throw new Error('Phiên đăng nhập hết hạn. Hãy chạy lại file novel-studio-mcp.exe để đăng nhập.')
  const { id_token } = (await r.json()) as { id_token: string }
  // Read the identity from the token Google issued, never from what the browser page posted.
  const claims = JSON.parse(Buffer.from(id_token.split('.')[1], 'base64url').toString())
  if (claims.email !== EMAIL) throw new Error(`Sai tài khoản: đang là ${claims.email}, cần ${EMAIL}.`)
  return { idToken: id_token, uid: claims.user_id, email: claims.email }
}

/** Firestore REST value → plain JS. */
export function plain(v: any): any {
  if ('mapValue' in v) return fields(v.mapValue.fields)
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(plain)
  if ('integerValue' in v) return Number(v.integerValue)
  if ('nullValue' in v) return null
  return Object.values(v)[0]
}
export const fields = (f: Record<string, any> = {}) =>
  Object.fromEntries(Object.entries(f).map(([k, v]) => [k, plain(v)]))

/** Adds or replaces our server in Codex's config.toml, leaving every other setting as it was. */
export function withServer(toml: string, exePath: string): string {
  let ours = false
  const kept = toml.split(/\r?\n/).filter((line) => {
    if (line.trimStart().startsWith('[')) ours = /^\s*\[mcp_servers\.("?)novel-studio\1[\].]/.test(line)
    return !ours
  }).join('\n').trimEnd()
  const block = `[mcp_servers.novel-studio]\ncommand = ${JSON.stringify(exePath)}\nargs = ["serve"]\n`
  return kept ? `${kept}\n\n${block}` : block
}
