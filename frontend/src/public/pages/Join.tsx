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
    <Layout>
      <div className="pt-8">
        <InviteForm initialCode={initialCode} autoSubmit={initialCode.length > 0} />
      </div>
    </Layout>
  )
}
