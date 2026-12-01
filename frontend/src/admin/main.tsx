import '@fontsource-variable/inter'
import '@fontsource-variable/unbounded'
import '../shared/styles.css'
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
