import { HashRouter, Route, Routes } from 'react-router'

function Placeholder() {
  return (
    <main className="mx-auto max-w-md px-6 py-24 text-center">
      <h1 className="font-display text-2xl font-bold">Console</h1>
      <p className="mt-3 text-mute">Sign-in arrives with the admin feature.</p>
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
