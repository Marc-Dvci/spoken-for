import '@fontsource-variable/atkinson-hyperlegible-next'
import '@fontsource-variable/playpen-sans'
import { createRoot } from 'react-dom/client'
import { rememberCode } from './ui/api.ts'
import { App } from './ui/App.tsx'
import './ui/style.css'

rememberCode()
createRoot(document.getElementById('root')!).render(<App />)
