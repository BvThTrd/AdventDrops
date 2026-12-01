import '@fontsource-variable/inter'
import '@fontsource-variable/unbounded'
import '../shared/styles.css'
import '../shared/i18n'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
