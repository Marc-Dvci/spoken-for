// The site's front door: pages come from the built files, /api goes to the server that holds the keys.
export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (env.ACCESS_CODE && !allowed(request, url, env.ACCESS_CODE))
      return new Response('This page opens soon.', { status: 401, headers: { 'X-Robots-Tag': 'noindex' } })
    const response = url.pathname.startsWith('/api/') ? await env.API.fetch(request) : await env.ASSETS.fetch(request)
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
