import { HashRouter, Route, Routes } from 'react-router'

function Placeholder() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-24">
      <h1 className="type-title text-6xl">Console</h1>
      <p className="mt-5 text-lg text-mute">Sign-in arrives with the admin feature.</p>
    </main>
  )
}

export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="*" element={<Placeholder />} />
      </Routes>
    </HashRouter>
  )
}
