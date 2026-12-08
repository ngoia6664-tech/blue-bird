import { useState } from 'react'

export type Theme = 'dark' | 'light'
const themeKey = 'novel-studio-theme'

/** Stored choice, else the OS preference. */
export function initialTheme(): Theme {
  const saved = localStorage.getItem(themeKey)
  if (saved === 'dark' || saved === 'light') return saved
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#131a2b' : '#fdfdfb')
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme as Theme) ?? initialTheme())
  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    const commit = () => {
      localStorage.setItem(themeKey, next)
      applyTheme(next)
      setTheme(next)
    }
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) commit()
    else document.startViewTransition(commit)
  }
  return [theme, toggle] as const
}
