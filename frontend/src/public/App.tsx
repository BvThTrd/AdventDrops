import { BrowserRouter, Route, Routes } from 'react-router'
import { Backdrop } from '../shared/fx/Backdrop'
import { MyCalendars } from './creator/MyCalendars'
import { NewCalendar } from './creator/NewCalendar'
import { StatsPage } from './creator/StatsPage'
import { Studio } from './creator/Studio'
import { FriendPage, PreviewPage } from './friend/pages'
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
        <Route path="/my" element={<MyCalendars />} />
        <Route path="/new" element={<NewCalendar />} />
        <Route path="/studio/:id" element={<Studio />} />
        <Route path="/studio/:id/preview" element={<PreviewPage />} />
        <Route path="/studio/:id/stats" element={<StatsPage />} />
        <Route path="/c/:slug" element={<FriendPage />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  )
}
