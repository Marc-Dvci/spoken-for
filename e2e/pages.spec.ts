import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { openCallWith } from './call.ts'

const accessible = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
}
/** Moves the example forward: its clock is the picture's own time. */
const jump = (page: Page, to: number) =>
  page
    .locator('.picture video')
    .first()
    .evaluate((v: HTMLVideoElement, t) => void (v.currentTime = t), to)
const row = (page: Page, text: string) => page.locator('.lines tbody tr', { hasText: text })

test('the example marks the four lines that came out differently and leaves the other two alone', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Dana signs in a yearly review')
  await jump(page, 47.5)
  await expect(page.locator('.lines tbody tr')).toHaveCount(6)
  await expect(row(page, '14 weeks')).toContainText('You signed 14 weeks. The room heard 40 weeks.')
  await expect(row(page, 'school program')).toContainText('The room heard “helped with”.')
  await expect(row(page, 'next project')).toContainText('“I guess” was added.')
  await expect(row(page, '5% raise')).toContainText('The room has not heard this.')
  await expect(row(page, 'trained')).toContainText('Heard as signed')
  await expect(row(page, 'another team')).toContainText('Heard as signed')
  await accessible(page)
})

test('a link can open on a moment of the example, with everything before it already read', async ({ page }) => {
  await page.goto('/?at=22')
  await expect(row(page, '14 weeks')).toContainText('The room heard 40 weeks.')
  await expect(row(page, 'school program')).toContainText('helped with')
})

test('nothing jumps while the example loads and plays', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { shift: 0 })
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[])
        if (!e.hadRecentInput) (window as unknown as { shift: number }).shift += e.value
    }).observe({ type: 'layout-shift', buffered: true })
  })
  await page.goto('/')
  await expect(page.locator('.loud')).toContainText('tell me about your year', { timeout: 15_000 })
  expect(await page.evaluate(() => (window as unknown as { shift: number }).shift)).toBeLessThan(0.1)
})

test('words on the strip never run over each other', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.cell.voiced')).toHaveCount(1, { timeout: 15_000 })
  // Looks at both lanes every 0.7 seconds of the scene, from the first words to the fifth line.
  const clashes = await page.evaluate(async () => {
    const seen = new Set<string>()
    const video = document.querySelector<HTMLVideoElement>('.picture video')!
    for (let t = 1.5; t < 32; t += 0.7) {
      video.currentTime = t
      await new Promise((r) => setTimeout(r, 130))
      for (const lane of ['voiced', 'signed']) {
        const boxes = [...document.querySelectorAll(`.cell.${lane} > span`)].map((e) => ({
          r: e.getBoundingClientRect(),
          text: e.textContent ?? '',
        }))
        for (const a of boxes)
          for (const b of boxes) if (a !== b && a.r.left < b.r.left && a.r.right > b.r.left + 2) seen.add(`${a.text} / ${b.text}`)
      }
    }
    return [...seen]
  })
  expect(clashes).toEqual([])
})

test('asking sends the words to the interpreter, and the line clears once the room hears them', async ({ page }) => {
  await page.goto('/')
  await jump(page, 47.5)
  await row(page, '5% raise').getByRole('button', { name: 'Ask to say it again' }).click()
  const phone = page.locator('.phone')
  await expect(phone).toContainText('I asked for a 5% raise.')
  await phone.getByRole('button', { name: 'I’ll say it now' }).click()
  await expect(row(page, '5% raise')).toContainText('Said again, heard as signed', { timeout: 12_000 })
  await expect(phone).toContainText('All said.')
})

test('a browser that blocks autoplay gets a play button', async ({ page }) => {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play
    let pressed = false
    addEventListener('click', () => (pressed = true), true)
    HTMLMediaElement.prototype.play = function () {
      return pressed ? play.call(this) : Promise.reject(new DOMException('no', 'NotAllowedError'))
    }
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toHaveCount(0)
  await expect(page.locator('.loud')).toContainText('Thanks for coming in', { timeout: 10_000 })
})

test('a browser without sound says so on the solo page', async ({ page }) => {
  await page.addInitScript(() => Object.assign(window, { AudioContext: undefined }))
  await page.goto('/alone')
  await page.getByRole('button', { name: 'I finished the report in two weeks.' }).click()
  await page.getByRole('button', { name: 'Sign it' }).click()
  await expect(page.getByRole('alert')).toContainText('cannot play or send sound')
})

test('the interpreter answers alone if the visitor only watches', async ({ page }) => {
  await page.goto('/')
  await jump(page, 20)
  await row(page, '14 weeks').getByRole('button', { name: 'Ask to say it again' }).click()
  await expect(row(page, '14 weeks')).toContainText('Said again, heard as signed', { timeout: 25_000 })
})

test('Later puts a request off, and the line is still said', async ({ page }) => {
  await page.goto('/')
  await jump(page, 20)
  await row(page, '14 weeks').getByRole('button', { name: 'Ask to say it again' }).click()
  await page.locator('.phone').getByRole('button', { name: 'Later' }).click()
  await expect(row(page, '14 weeks')).toContainText('Your interpreter will say it in a moment.')
  await expect(row(page, '14 weeks')).toContainText('Said again, heard as signed', { timeout: 25_000 })
})

test('a line the signer lets go is not called heard as signed', async ({ page }) => {
  await page.goto('/')
  await jump(page, 47.5)
  await expect(row(page, '5% raise')).toContainText('The room has not heard this.')
  const fine = page.getByRole('button', { name: 'It’s fine' })
  for (let left = 4; left > 0; left--) {
    await expect(fine).toHaveCount(left)
    await fine.first().click()
  }
  await expect(row(page, '14 weeks')).toContainText('You said it’s fine')
  await expect(row(page, '5% raise')).toContainText('Nothing')
  await page
    .locator('.picture video')
    .first()
    .evaluate((v: HTMLVideoElement) => void (v.currentTime = v.duration))
  await expect(page.locator('header.top')).toContainText('Nothing is left to check.')
})

test('starting over in the middle of a correction plays the example from its first line', async ({ page }) => {
  await page.goto('/?at=22')
  await row(page, '14 weeks').getByRole('button', { name: 'Ask to say it again' }).click()
  await page.locator('.phone').getByRole('button', { name: 'I’ll say it now' }).click()
  await expect(page.locator('.resting.on')).toHaveCount(1, { timeout: 15_000 })
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.locator('.resting.on')).toHaveCount(0)
  await expect(page.locator('.loud')).toContainText('tell me about your year', { timeout: 15_000 })
  await expect(page.locator('.lines tbody tr')).toHaveCount(1, { timeout: 15_000 })
  await expect(page.locator('.band .voiced', { hasText: 'not 40' })).toHaveCount(0)
})

test('signed clips open in a dialog and close with the keyboard', async ({ page }) => {
  await page.goto('/')
  await jump(page, 20)
  await row(page, '14 weeks').getByRole('button', { name: 'See it signed' }).click()
  await expect(page.getByRole('dialog', { name: 'What the room heard, signed' })).toContainText('We finished in 40 weeks.')
  await expect(page.getByRole('dialog').locator('mark')).toHaveText(['14 weeks', '40 weeks'])
  await accessible(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'How it works, in ASL' }).click()
  await expect(page.getByRole('dialog')).toContainText('You sign, and your interpreter speaks for you.')
})

const LINE = { id: 'seg_1', start: 0, end: 3, text: 'I finished the report in two weeks.', status: 'final' }
const ALONE: ({ t: number; type: string } & Record<string, unknown>)[] = [
  { t: 0.05, type: 'slr.started' },
  { t: 1000.1, type: 'slr.transcript.done', item_id: 'a', text: LINE.text, segments: [LINE] },
  {
    t: 1001.2,
    type: 'asr.transcript.done',
    item_id: 'b',
    text: 'I finished the report in 4 weeks.',
    segments: [{ id: 'x', start: 1, end: 3, text: 'I finished the report in 4 weeks.' }],
  },
]

test('the solo page asks first, then shows what the voice changed', async ({ page }) => {
  await openCallWith(page, ALONE)
  await page.goto('/alone')
  await accessible(page)
  await page.getByRole('button', { name: 'I finished the report in two weeks.' }).click()
  await page.getByRole('button', { name: 'Sign it' }).click()
  await expect(page.getByText('Watch the signer.')).toBeVisible()
  await expect(page.getByText('Did it say what you signed?')).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('main')).not.toContainText('4 weeks')
  await page.getByRole('button', { name: 'No, something changed' }).click()
  await expect(page.locator('main')).toContainText('You signed two weeks. The room heard 4 weeks.')
  await expect(page.locator('main')).toContainText('You were right.')
})

test('the solo page never answers for a voice nobody heard', async ({ page }) => {
  await openCallWith(page, ALONE.slice(0, 2))
  await page.goto('/alone')
  await page.getByRole('button', { name: 'I finished the report in two weeks.' }).click()
  await page.getByRole('button', { name: 'Sign it' }).click()
  await page.getByRole('button', { name: 'Yes, the same' }).click({ timeout: 20_000 })
  await expect(page.locator('.loud')).toContainText('writing it down')
  await expect(page.getByRole('alert')).toContainText('heard nothing that time', { timeout: 12_000 })
  await expect(page.getByRole('button', { name: 'Sign it' })).toBeVisible()
})

const GARBLED: typeof ALONE = [{ ...ALONE[2]!, text: 'I finished the recording for the.' }]
for (const [name, heardInCall] of [
  ['no sound', []],
  ['garbled sound', GARBLED],
] as const)
  test(`a browser whose call carries ${name} gets the voice written down another way`, async ({ page }) => {
    await openCallWith(page, [...ALONE.slice(0, 2), ...heardInCall], { heard: 'I finished the report in four weeks.' })
    await page.goto('/alone')
    await page.getByRole('button', { name: 'I finished the report in two weeks.' }).click()
    await page.getByRole('button', { name: 'Sign it' }).click()
    await page.getByRole('button', { name: 'No, something changed' }).click({ timeout: 20_000 })
    await expect(page.locator('main')).toContainText('You signed two weeks. The room heard four weeks.')
  })

test('the call keeps getting sound after the voice, so speech recognition can end its line', async ({ page }) => {
  await openCallWith(page, ALONE)
  await page.goto('/alone')
  await page.getByRole('button', { name: 'I finished the report in two weeks.' }).click()
  await page.getByRole('button', { name: 'Sign it' }).click()
  await expect(page.getByText('Did it say what you signed?')).toBeVisible({ timeout: 20_000 })
  const pieces = await page.evaluate(async () => {
    const w = window as unknown as {
      tracks: MediaStreamTrack[]
      MediaStreamTrackProcessor: new (o: { track: MediaStreamTrack }) => { readable: ReadableStream<{ close: () => void }> }
    }
    const reader = new w.MediaStreamTrackProcessor({ track: w.tracks.find((t) => t.kind === 'audio')! }).readable.getReader()
    let n = 0
    setTimeout(() => void reader.cancel(), 1500)
    for (let r = await reader.read(); !r.done; r = await reader.read(), n++) r.value.close()
    return n
  })
  expect(pieces).toBeGreaterThan(50)
})

test('the solo page says so when the signing could not be read', async ({ page }) => {
  await openCallWith(page, ALONE.slice(0, 1))
  await page.goto('/alone')
  await page.getByRole('button', { name: 'I finished the report in two weeks.' }).click()
  await page.getByRole('button', { name: 'Sign it' }).click()
  await expect(page.getByRole('alert')).toContainText('could not read that one', { timeout: 30_000 })
})

test('a day without live minutes says so in plain words', async ({ page }) => {
  await openCallWith(page, [], { status: 429 })
  await page.goto('/alone')
  await page.getByRole('button', { name: 'I finished the report in two weeks.' }).click()
  await page.getByRole('button', { name: 'Sign it' }).click()
  await expect(page.getByRole('alert')).toContainText("Today's live minutes are used up.")
})

const cameras = (page: Page) =>
  page.evaluate(() => (window as unknown as { opened: MediaStreamTrack[] }).opened.map((t) => t.readyState as string))

test('the camera goes off when the visitor leaves the solo page', async ({ page }) => {
  await openCallWith(page, [])
  await page.goto('/alone')
  await page.getByLabel(/I agree/).check()
  await page.getByRole('button', { name: 'Use my camera' }).click()
  await expect(page.getByRole('button', { name: 'Start signing' })).toBeVisible()
  expect(await cameras(page)).toEqual(['live'])
  await page.getByRole('link', { name: /Example/ }).click()
  await expect.poll(() => cameras(page)).toEqual(['ended'])
})

test('a sentence that takes longer than its session can be started again', async ({ page }) => {
  await openCallWith(page, ALONE.slice(0, 1), { seconds: 1 })
  await page.goto('/alone')
  await page.getByLabel(/I agree/).check()
  await page.getByRole('button', { name: 'Use my camera' }).click()
  await page.getByRole('button', { name: 'Start signing' }).click()
  await expect(page.getByRole('alert')).toContainText('The minute for this sentence is over.')
  await page.getByRole('button', { name: 'Start signing' }).click()
  await expect(page.getByText('Sign now.')).toBeVisible()
})

const MEETING = [
  { t: 0.05, type: 'slr.started' },
  {
    t: 1.2,
    type: 'asr.transcript.done',
    item_id: 'v1',
    text: 'We finished in 40 weeks.',
    segments: [{ id: 'x', start: 0.2, end: 0.9, text: 'We finished in 40 weeks.' }],
  },
  {
    t: 1.6,
    type: 'slr.transcript.delta',
    item_id: 's',
    text: '',
    segments: [{ id: 'seg_a1', start: 0, end: 1.4, text: 'We finished in 14 weeks.', status: 'final' }],
  },
]

test('a meeting connects the interpreter, flags a line, and lets the signer correct a misreading', async ({ page }) => {
  await openCallWith(page, MEETING, { meaning: { voiced: ['v1'], differences: [] } })
  let toPhone: Record<string, string>[] = []
  let phone: ((m: object) => void) | undefined
  await page.routeWebSocket(/\/api\/room\//, (ws) => {
    phone = (m) => ws.send(JSON.stringify(m))
    ws.onMessage((m) => void toPhone.push(JSON.parse(String(m)) as Record<string, string>))
    phone({ type: 'here', signer: true, interpreter: false })
  })
  const feedback = page.waitForRequest('**/api/misreading')
  await page.route('**/api/misreading', (r) => r.fulfill({ json: { ok: true } }))
  await page.goto('/meeting')
  await accessible(page)
  await expect(page.getByRole('button', { name: 'Start' })).toBeDisabled()
  await page.getByLabel('Your name').fill('Dana')
  await page.getByLabel(/I agree/).check()
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible()
  await expect(row(page, '14 weeks')).toContainText('The room heard 40 weeks.')
  phone!({ type: 'here', signer: true, interpreter: true })
  await expect(page.getByText('Your interpreter is connected')).toBeVisible()
  await expect.poll(() => toPhone).toContainEqual({ type: 'hello', name: 'Dana' })
  toPhone = []
  await row(page, '14 weeks').getByRole('button', { name: 'Ask to say it again' }).click()
  await expect.poll(() => toPhone).toMatchObject([{ type: 'ask', kind: 'number', say: '14 weeks, not 40 weeks.' }])
  await expect(page.locator('aside')).toContainText('14 weeks, not 40 weeks.')
  await expect(page.locator('aside')).toContainText('Sent to your interpreter.')
  await accessible(page)

  await row(page, '14 weeks').getByRole('button', { name: 'See it signed' }).click()
  await expect(page.getByRole('dialog').locator('video')).toHaveAttribute('src', '/example/signed-heard-1.mp4')
  await page.keyboard.press('Escape')

  await row(page, '14 weeks').getByRole('button', { name: 'I signed something else' }).click()
  await page.getByLabel('What you signed').fill('We finished in 40 weeks.')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('.lines tbody')).toContainText('Heard as signed')
  expect((await feedback).postDataJSON()).toEqual({ segment: 'seg_a1', correction: 'We finished in 40 weeks.' })

  await page.getByRole('button', { name: 'End meeting' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Go over it with your interpreter')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save as text' }).click()
  expect((await download).suggestedFilename()).toBe('spoken-for.txt')
})

const startMeeting = async (page: Page) => {
  await page.goto('/meeting')
  await page.getByLabel('Your name').fill('Dana')
  await page.getByLabel(/I agree/).check()
  await page.getByRole('button', { name: 'Start' }).click()
}

test('a meeting that reaches its time says so and switches the camera and the microphone off', async ({ page }) => {
  await openCallWith(page, MEETING, { meaning: { voiced: ['v1'], differences: [] }, seconds: 4 })
  await page.routeWebSocket(/\/api\/room\//, () => undefined)
  await startMeeting(page)
  await expect(page.locator('header.top')).toContainText(
    'Six minutes are up, the length of one session on this site. One line is still open.',
    {
      timeout: 10_000,
    },
  )
  await expect.poll(() => cameras(page)).toEqual(['ended', 'ended'])
})

test('a meeting ended while it was still opening stays ended', async ({ page }) => {
  await openCallWith(page, MEETING, { opensAfter: 1500 })
  await page.routeWebSocket(/\/api\/room\//, () => undefined)
  await startMeeting(page)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Opening the session')
  const handedBack = page.waitForRequest('**/api/session/end')
  await page.getByRole('button', { name: 'End meeting' }).click()
  await handedBack
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible()
  expect(await cameras(page)).toEqual(['ended', 'ended'])
})

test('a request can be taken back, and leaves the interpreter’s phone', async ({ page }) => {
  await openCallWith(page, MEETING, { meaning: { voiced: ['v1'], differences: [] } })
  const toPhone: object[] = []
  await page.routeWebSocket(/\/api\/room\//, (ws) => ws.onMessage((m) => void toPhone.push(JSON.parse(String(m)) as object)))
  await startMeeting(page)
  await row(page, '14 weeks').getByRole('button', { name: 'Ask to say it again' }).click()
  await accessible(page)
  await row(page, '14 weeks').getByRole('button', { name: 'Take it back' }).click()
  await expect(row(page, '14 weeks')).toContainText('You said it’s fine')
  await expect.poll(() => toPhone.at(-1)).toMatchObject({ type: 'done' })
})

for (const [picturesPerSecond, shown] of [
  [8, 1],
  [30, 0],
] as const)
  test(`a computer that sends ${picturesPerSecond} pictures a second ${shown ? 'gets' : 'does not get'} the notice`, async ({ page }) => {
    await openCallWith(page, MEETING, { meaning: { voiced: ['v1'], differences: [] }, picturesPerSecond })
    await page.routeWebSocket(/\/api\/room\//, () => undefined)
    await page.goto('/meeting')
    await page.getByLabel('Your name').fill('Dana')
    await page.getByLabel(/I agree/).check()
    await page.getByRole('button', { name: 'Start' }).click()
    await expect(row(page, '14 weeks')).toBeVisible()
    await page.waitForTimeout(4500)
    await expect(page.getByText('too few pictures a second')).toHaveCount(shown)
  })

test('the interpreter’s phone shows one request at a time and answers it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 })
  const sent: object[] = []
  await page.routeWebSocket(/\/api\/room\/BCDFGH/, (ws) => {
    ws.onMessage((m) => void sent.push(JSON.parse(String(m)) as object))
    for (const m of [
      { type: 'here', signer: true, interpreter: true },
      { type: 'hello', name: 'Dana' },
      { type: 'ask', id: 'a', kind: 'number', say: '14 weeks, not 40 weeks.', heard: 'We finished in 40 weeks.' },
      { type: 'ask', id: 'b', kind: 'missing', say: 'I asked for a 5% raise.', heard: '' },
    ])
      ws.send(JSON.stringify(m))
  })
  await page.goto('/i/BCDFGH')
  await expect(page.locator('.phone')).toContainText('Interpreting for Dana')
  await expect(page.locator('.say')).toHaveText('14 weeks, not 40 weeks.')
  await expect(page.locator('.more')).toHaveText('1 more after this one')
  await accessible(page)
  await page.getByRole('button', { name: 'Later' }).click()
  await expect(page.locator('.say')).toHaveText('I asked for a 5% raise.')
  await page.getByRole('button', { name: 'I’ll say it now' }).click()
  expect(sent).toEqual([
    { type: 'later', id: 'a' },
    { type: 'saying', id: 'b' },
  ])
})

test('a link with a broken code says what to do', async ({ page }) => {
  await page.goto('/i/AEIOU1')
  await expect(page.getByRole('heading')).toContainText('Ask for the link again')
})

for (const [width, height] of [
  [1366, 650],
  [1280, 720],
  [1180, 820],
  [1440, 900],
  [1920, 1080],
  [390, 844],
] as const)
  test(`nothing spills sideways and the main button is in the window at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await jump(page, 20)
    const ask = page.getByRole('button', { name: 'Ask to say it again' }).first()
    await expect(ask).toBeVisible()
    if (width > 700) await expect(ask).toBeInViewport()
    if (width > 700) expect(await page.locator('.stage').evaluate((e: HTMLElement) => e.offsetHeight)).toBeLessThan(260)
    for (const path of ['/', '/alone', '/meeting']) {
      if (path !== '/') await page.goto(path)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    }
  })
