import { useParams, useSearchParams } from 'react-router'
import { FriendView } from './FriendView'

export function FriendPage() {
  const { slug } = useParams()
  return <FriendView key={slug} slug={slug} />
}

export function PreviewPage() {
  const { id } = useParams()
  const [search] = useSearchParams()
  const asOf = search.get('as_of') ?? new Date().toLocaleDateString('en-CA')
  return <FriendView key={`${id}-${asOf}`} preview={{ calendarId: Number(id), asOf }} />
}
