// The site's front door: pages come from the built files, /api goes to the server that holds the keys.
export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (env.ACCESS_CODE && !allowed(request, url, env.ACCESS_CODE))
      return new Response('This page opens soon.', { status: 401, headers: { 'X-Robots-Tag': 'noindex' } })
    if (url.pathname.startsWith('/api/')) return env.API.fetch(request)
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
