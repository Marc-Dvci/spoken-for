// The site's front door: pages come from the built files, /api goes to the server that holds the keys.
export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (env.ACCESS_CODE && !allowed(request, url, env.ACCESS_CODE))
      return new Response('This page opens soon.', { status: 401, headers: { 'X-Robots-Tag': 'noindex' } })
    if (url.pathname.startsWith('/api/')) return env.API.fetch(request)
    if (/\.(mp4|mp3)$/.test(url.pathname)) return media(request, env)
    const response = await env.ASSETS.fetch(request)
    if (url.pathname.startsWith('/assets/')) return asset(response)
    if (env.ACCESS_CODE && url.searchParams.get('code') === env.ACCESS_CODE && response.status === 200) {
      const opened = new Response(response.body, response)
      opened.headers.append('Set-Cookie', `code=${env.ACCESS_CODE}; Path=/; Secure; SameSite=Lax; Max-Age=604800`)
      return opened
    }
    return response
  },
}

const allowed = (request, url, code) =>
  url.searchParams.get('code') === code || (request.headers.get('Cookie') ?? '').split(/;\s*/).includes(`code=${code}`)

/** Built files carry a fingerprint in their name, so they never change. An unknown one is missing, not a page. */
function asset(response) {
  if ((response.headers.get('Content-Type') ?? '').startsWith('text/html')) return new Response('Not found', { status: 404 })
  const kept = new Response(response.body, response)
  if (response.status === 200) kept.headers.set('Cache-Control', 'public, max-age=31536000, immutable')
  return kept
}

/** Pages sends a file whole or not at all. Browsers jump inside a video by asking for a part of it, and Safari plays none without. */
async function media(request, env) {
  const whole = await env.ASSETS.fetch(new Request(request.url))
  if (whole.status !== 200 || (whole.headers.get('Content-Type') ?? '').startsWith('text/html'))
    return new Response('Not found', { status: 404 })
  const headers = new Headers(whole.headers)
  headers.set('Accept-Ranges', 'bytes')
  const asked = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range') ?? '')
  if (!asked || (!asked[1] && !asked[2])) return new Response(whole.body, { headers })
  const bytes = await whole.arrayBuffer()
  const size = bytes.byteLength
  // "-500" asks for the last 500 bytes, "500-" for everything from there on.
  const from = asked[1] ? Number(asked[1]) : Math.max(0, size - Number(asked[2]))
  const to = asked[1] && asked[2] ? Math.min(Number(asked[2]), size - 1) : size - 1
  if (from >= size || from > to) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
  headers.set('Content-Range', `bytes ${from}-${to}/${size}`)
  headers.set('Content-Length', String(to - from + 1))
  return new Response(bytes.slice(from, to + 1), { status: 206, headers })
}
