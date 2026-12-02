import { useEffect } from 'react'

export const BRAND = 'Advent Drops'
const SEPARATOR = ` ${String.fromCharCode(0xb7)} `

/** "View . Context" for the browser tab; the brand stands in when there is no context. */
export function documentTitle(view: string | null, context: string | null = null): string {
  return [view, context ?? BRAND].filter((part): part is string => Boolean(part?.trim())).join(SEPARATOR)
}

export function useDocumentTitle(view: string | null, context: string | null = null): void {
  const title = documentTitle(view, context)
  useEffect(() => {
    document.title = title
  }, [title])
}
