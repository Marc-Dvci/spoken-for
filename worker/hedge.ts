/**
 * Asks once, and asks again when the answer is slow, then takes whichever comes first. One request in a few hangs on the long way to the
 * model, and a second one started right after usually answers in under a second.
 */
export async function hedge<T>(ask: (signal: AbortSignal) => Promise<T>, waits: number[], limit: number): Promise<T> {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(new Error('timeout')), limit)
  const timers: ReturnType<typeof setTimeout>[] = []
  const later = (ms: number) =>
    new Promise<T>((resolve, reject) => {
      stop.signal.addEventListener('abort', () => reject(stop.signal.reason as Error))
      timers.push(setTimeout(() => ask(stop.signal).then(resolve, reject), ms))
    })
  try {
    return await Promise.any([0, ...waits].map(later))
  } finally {
    clearTimeout(timer)
    timers.forEach(clearTimeout)
    stop.abort(new Error('done'))
  }
}
