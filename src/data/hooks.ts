import { getCountFromServer, getDoc, onSnapshot, query, where, type DocumentReference, type Query } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import type { BibleItem, BibleKind, Chapter, Work } from '../types'
import type { BibleEntry } from '../dashboard'
import { bibleCol, chapterDoc, chaptersCol, workDoc, worksCol } from './refs'

interface Live<T> {
  data: T | undefined
  error: Error | null
}

function useLiveQuery<T>(make: () => Query | null, deps: unknown[]): Live<T[]> {
  const [state, setState] = useState<Live<T[]>>({ data: undefined, error: null })
  useEffect(() => {
    const q = make()
    if (!q) return
    setState({ data: undefined, error: null })
    return onSnapshot(
      q,
      (s) => setState({ data: s.docs.map((d) => ({ ...d.data(), id: d.id }) as T), error: null }),
      (error) => setState((p) => ({ ...p, error })),
    )
  }, deps)
  return state
}

function useLiveDoc<T>(make: () => DocumentReference | null, deps: unknown[]): Live<T | null> {
  const [state, setState] = useState<Live<T | null>>({ data: undefined, error: null })
  useEffect(() => {
    const ref = make()
    if (!ref) return
    setState({ data: undefined, error: null })
    return onSnapshot(
      ref,
      (s) => setState({ data: s.exists() ? ({ ...s.data(), id: s.id } as T) : null, error: null }),
      (error) => setState((p) => ({ ...p, error })),
    )
  }, deps)
  return state
}

// shortcut: loads every work's metadata (no paging); fine for a personal library of a few hundred.
export const useWorks = () => useLiveQuery<Work>(() => worksCol(), [])

export const useWork = (workId: string | undefined) =>
  useLiveDoc<Work>(() => (workId ? workDoc(workId) : null), [workId])

/** All chapter metadata of a work (including trashed), sorted by position. */
export function useChapters(workId: string | undefined) {
  const live = useLiveQuery<Chapter>(() => (workId ? chaptersCol(workId) : null), [workId])
  const data = useMemo(() => live.data?.slice().sort((a, b) => a.order - b.order), [live.data])
  return { error: live.error, data }
}

/** Every Story Bible entry of a work (including trashed); small docs, one listener. */
export const useBible = (workId: string | undefined) =>
  useLiveQuery<BibleItem>(() => (workId ? bibleCol(workId) : null), [workId])

/**
 * One live Story Bible query (of the given kinds) per work; collection-group queries would need looser rules.
 * `data` stays undefined until every work has answered.
 */
export function useBibleKinds(workIds: string[], kinds: BibleKind[]) {
  const [byWork, setByWork] = useState<Record<string, BibleEntry[]>>({})
  const [error, setError] = useState<Error | null>(null)
  // Sorted: re-ordering the works must not resubscribe (and re-read) everything.
  const key = [...workIds].sort().join()
  useEffect(() => {
    setByWork({})
    const offs = workIds.map((workId) =>
      onSnapshot(
        query(bibleCol(workId), where('kind', 'in', kinds)),
        (s) => setByWork((m) => ({ ...m, [workId]: s.docs.map((d) => ({ ...(d.data() as BibleItem), id: d.id, workId })) })),
        setError,
      ),
    )
    return () => offs.forEach((off) => off())
  }, [key])
  const data = useMemo(() => (workIds.every((id) => byWork[id]) ? workIds.flatMap((id) => byWork[id]) : undefined), [byWork, workIds.join()])
  return { data, error }
}

/** Finished chapters across works: one aggregation read per work, no chapter downloaded. null = unknown (offline). */
export function useFinalCount(workIds: string[]) {
  const [count, setCount] = useState<number | null>(null)
  const key = [...workIds].sort().join()
  useEffect(() => {
    let live = true
    Promise.all(workIds.map((id) => getCountFromServer(query(chaptersCol(id), where('status', '==', 'final'), where('deletedAt', '==', null)))))
      .then((all) => live && setCount(all.reduce((n, s) => n + s.data().count, 0)))
      .catch(() => live && setCount(null))
    return () => void (live = false)
  }, [key])
  return count
}

/** The chapter last opened in each of these works, by work id. */
export function useLastChapters(works: Work[]) {
  const [chapters, setChapters] = useState<Record<string, Chapter>>({})
  const key = works.map((w) => `${w.id}/${w.lastChapterId}`).join()
  useEffect(() => {
    let live = true
    for (const w of works) {
      if (!w.lastChapterId) continue
      getDoc(chapterDoc(w.id, w.lastChapterId))
        .then((s) => live && s.exists() && setChapters((m) => ({ ...m, [w.id]: { ...(s.data() as Chapter), id: s.id } })))
        .catch(console.error) // offline and never cached: the row just shows the work
    }
    return () => void (live = false)
  }, [key])
  return chapters
}
