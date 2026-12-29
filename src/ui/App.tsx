import { Alone } from './Alone.tsx'
import { Example } from './Example.tsx'
import { Interpreter } from './Interpreter.tsx'
import { Meeting } from './Meeting.tsx'
import { follow, usePath } from './router.ts'

const PAGES = [
  ['/', 'Example', 'A yearly review'],
  ['/alone', 'Try it yourself', 'You sign, the app speaks'],
  ['/meeting', 'In a meeting', 'With your interpreter'],
] as const

export function App() {
  const path = usePath()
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
      </nav>
      <main>{path === '/alone' ? <Alone /> : path === '/meeting' ? <Meeting /> : <Example />}</main>
    </div>
  )
}
