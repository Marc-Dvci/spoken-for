import { describe, expect, it, vi } from 'vitest'
import door from '../site/_worker.js'

const page = () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } })
const script = () => new Response('js', { headers: { 'Content-Type': 'application/javascript' } })
const site = (files: () => Response, code?: string) => ({
  ACCESS_CODE: code,
  ASSETS: { fetch: vi.fn(async () => files()) },
  API: { fetch: vi.fn(async () => new Response('api')) },
})
const get = (path: string, headers: Record<string, string> = {}) => new Request(`https://example.test${path}`, { headers })

describe('the front door', () => {
  it('sends /api to the server and the rest to the files', async () => {
    const env = site(page)
    expect(await (await door.fetch(get('/api/health'), env)).text()).toBe('api')
    expect(await (await door.fetch(get('/meeting'), env)).text()).toBe('<html>')
    expect(env.ASSETS.fetch).toHaveBeenCalledTimes(1)
  })
  it('says a script is missing instead of answering with a page', async () => {
    expect((await door.fetch(get('/assets/old.js'), site(page))).status).toBe(404)
  })
  it('lets browsers keep a built file, and only those', async () => {
    expect((await door.fetch(get('/assets/new.js'), site(script))).headers.get('Cache-Control')).toContain('immutable')
    expect((await door.fetch(get('/'), site(page))).headers.get('Cache-Control')).toBeNull()
  })
  it('stays shut without the code, for pages, files and the server', async () => {
    for (const path of ['/', '/assets/new.js', '/api/health', '/?code=wrong'])
      expect((await door.fetch(get(path), site(script, 'word'))).status, path).toBe(401)
  })
  it('opens with the code and remembers it', async () => {
    const opened = await door.fetch(get('/?code=word'), site(page, 'word'))
    expect(opened.status).toBe(200)
    expect(opened.headers.get('Set-Cookie')).toContain('code=word')
    expect((await door.fetch(get('/alone', { Cookie: 'a=b; code=word' }), site(page, 'word'))).status).toBe(200)
  })
})
