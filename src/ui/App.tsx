import { useState } from 'react'
import { Alone } from './Alone.tsx'
import { Clip } from './Clip.tsx'
import { Example } from './Example.tsx'
import { Interpreter } from './Interpreter.tsx'
import { Meeting } from './Meeting.tsx'
import { follow, usePath } from './router.ts'

const PAGES = [
  ['/', 'Example', 'A yearly review'],
  ['/alone', 'Try it yourself', 'You sign, the app speaks'],
  ['/meeting', 'In a meeting', 'With your interpreter'],
] as const

const HOW = {
  title: 'How it works',
  caption:
    'Sign to the camera. Your interpreter speaks for you. You see what your interpreter said. If something is different, press the button, and your interpreter says it again.',
  src: '/samples/how.mp4',
}

export function App() {
  const path = usePath()
  const [clip, setClip] = useState(false)
  if (path.startsWith('/i/')) return <Interpreter code={path.slice(3).toUpperCase()} />
  return (
    <div className="app">
      <nav aria-label="Main">
        <a className="mark" {...follow('/')}>
          <span className="hand">Spoken</span>
          <span>For</span>
        </a>
        <ul>
          {PAGES.map(([to, name, about]) => (
            <li key={to}>
              <a {...follow(to)} aria-current={path === to || (to === '/' && !['/alone', '/meeting'].includes(path)) ? 'page' : undefined}>
                {name}
                <small>{about}</small>
              </a>
            </li>
          ))}
        </ul>
        <button className="soft how" onClick={() => setClip(true)}>
          How it works, in ASL
        </button>
      </nav>
      {clip && <Clip clip={HOW} onClose={() => setClip(false)} />}
      <main>{path === '/alone' ? <Alone /> : path === '/meeting' ? <Meeting /> : <Example />}</main>
    </div>
  )
}
