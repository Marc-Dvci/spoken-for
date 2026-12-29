import { useSyncExternalStore, type MouseEvent } from 'react'

const listeners = new Set<() => void>()
const changed = () => listeners.forEach((f) => f())
addEventListener('popstate', changed)

export const usePath = (): string =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => location.pathname,
  )

export function go(path: string): void {
  history.pushState(null, '', path)
  changed()
  scrollTo(0, 0)
}

/** Link behaviour that keeps new-tab clicks working. */
export const follow = (path: string) => ({
  href: path,
  onClick: (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return
    e.preventDefault()
    go(path)
  },
})
