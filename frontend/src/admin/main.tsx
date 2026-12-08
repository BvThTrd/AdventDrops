import '@fontsource-variable/mona-sans/wdth.css'
import './admin.css'
import './i18n'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'

const ADMIN_BUNDLE_MARKER = 'advent-drops-admin-bundle'
document.documentElement.dataset.bundle = ADMIN_BUNDLE_MARKER

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
