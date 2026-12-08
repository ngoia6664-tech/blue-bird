import { LogIn, LogOut, Moon, RefreshCw, Sun } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { signInWithGoogle, signOutUser, useAuth } from '../auth/AuthProvider'
import { APP_NAME } from '../config'
import { useSyncStatus } from '../sync/engine'
import { useTheme } from '../theme'

export const lastWorkKey = 'novel-studio-last-work'
const today = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })

/** Handwritten heading with the orange stroke under it. */
function Title({ as: Tag, children }: { as: 'h1' | 'p'; children: ReactNode }) {
  return (
    <Tag className="title">
      {children}
      <svg viewBox="0 0 300 10" preserveAspectRatio="none" aria-hidden="true"><path d="M3 6 Q80 1 150 5 T297 4" /></svg>
    </Tag>
  )
}

export function AppLayout() {
  const auth = useAuth()
  const { pathname } = useLocation()

  if (auth.status === 'loading') return <div className="center-screen">Đang tải…</div>
  if (auth.status === 'signedOut') return <LoginScreen />
  if (auth.status === 'denied') {
    return (
      <div className="center-screen">
        <div className="card narrow taped-top">
          <h1>Không có quyền truy cập</h1>
          <p>
            Tài khoản <b>{auth.user.email}</b> không nằm trong danh sách được phép dùng {APP_NAME}.
          </p>
          <button className="btn" onClick={signOutUser}><LogOut size={18} /> Đăng xuất</button>
        </div>
      </div>
    )
  }
  const lastWork = localStorage.getItem(lastWorkKey)
  // Writing and reading screens get a one-line header: the page matters more than the title.
  const compact = /^\/(write|read|bible)(\/|$)/.test(pathname)
  return (
    <div className="app">
      <header className={`topbar ${compact ? 'compact' : ''}`}>
        <div className="brand">
          <p className="dateline small muted">
            <span className="today">{today.format(new Date())} · </span>
            <SyncBadge />
          </p>
          <Title as={pathname === '/' ? 'h1' : 'p'}><Link to="/">Sổ tay truyện của bạn</Link></Title>
        </div>
        <nav className="tabs" aria-label="Điều hướng chính">
          <NavLink className="btn" to="/" end>Tổng quan</NavLink>
          <NavLink className="btn" to="/library">Thư viện</NavLink>
          <NavLink className="btn" to={lastWork ? `/write/${lastWork}` : '/write'}>Viết</NavLink>
          <NavLink className="btn" to={lastWork ? `/bible/${lastWork}` : '/bible'} aria-label="Sổ tay truyện" title="Sổ tay truyện">Sổ tay</NavLink>
          <NavLink className="btn" to="/settings">Cài đặt</NavLink>
          <ThemeButton />
        </nav>
      </header>
      <UpdateBar />
      <main className="main">
        <Outlet />
      </main>
      <ScrollRestoration />
    </div>
  )
}

export function SyncBadge() {
  const s = useSyncStatus()
  const [label, tone] = !s.online
    ? [s.pending ? `Ngoại tuyến · ${s.pending} chưa đồng bộ` : 'Ngoại tuyến', 'warn']
    : s.syncing
      ? ['Đang đồng bộ…', 'busy']
      : s.error
        ? ['Lỗi đồng bộ', 'error']
        : s.pending
          ? [`${s.pending} chưa đồng bộ`, 'warn']
          : ['Đã đồng bộ', 'ok']
  return (
    <span className={`sync-badge ${tone}`} role="status" title={s.error ?? 'Trạng thái đồng bộ bản thảo'}>
      <span className="dot" aria-hidden="true" />
      <span className="sync-text">{label}</span>
    </span>
  )
}

function ThemeButton() {
  const [theme, toggle] = useTheme()
  const label = theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'
  return (
    <button className="btn theme-btn" onClick={toggle} aria-label={label} title={label}>
      {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  )
}

/** A new app version is installed and waiting: reload when the writer chooses, never by surprise. */
function UpdateBar() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null)
  useEffect(() => {
    const on = (e: Event) => setWaiting((e as CustomEvent<ServiceWorker>).detail)
    window.addEventListener('sw-update', on)
    return () => window.removeEventListener('sw-update', on)
  }, [])
  if (!waiting) return null
  return (
    <div className="notice update-bar" role="status">
      Có phiên bản mới của ứng dụng.{' '}
      <button className="link-btn" onClick={() => waiting.postMessage('skip-waiting')}><RefreshCw size={14} /> Tải lại để cập nhật</button>
    </div>
  )
}

function LoginScreen() {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <div className="center-screen">
      <div className="card narrow login taped-top">
        <Title as="h1">{APP_NAME}</Title>
        <p className="muted">Không gian viết truyện riêng của bạn.</p>
        <button
          className="btn primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setError(null)
            try {
              await signInWithGoogle()
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e))
            } finally {
              setBusy(false)
            }
          }}
        >
          <LogIn size={18} /> Đăng nhập bằng Google
        </button>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </div>
  )
}
