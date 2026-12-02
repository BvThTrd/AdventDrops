import { useEffect, useState } from 'react'
import { InviteForm } from '../components/InviteForm'
import { Layout } from '../Layout'

export function Join() {
  const [initialCode] = useState(() => decodeURIComponent(window.location.hash.slice(1)))

  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname)
    }
  }, [])

  return (
    <Layout stage="join">
      <div className="relative pt-12 sm:pt-20">
        <div className="relative max-w-xl">
          <InviteForm initialCode={initialCode} autoSubmit={initialCode.length > 0} />
        </div>
      </div>
    </Layout>
  )
}
