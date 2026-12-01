import { BrowserRouter, Route, Routes } from 'react-router'
import { Backdrop } from '../shared/fx/Backdrop'
import { EditExchange } from './pages/EditExchange'
import { Join } from './pages/Join'
import { Landing } from './pages/Landing'
import { NotFound } from './pages/NotFound'
import { Privacy } from './pages/Privacy'

export function App() {
  return (
    <BrowserRouter>
      <Backdrop />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/join" element={<Join />} />
        <Route path="/edit" element={<EditExchange />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  )
}
