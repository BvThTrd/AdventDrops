import { useRef, type KeyboardEvent, type ReactNode } from 'react'
import { panelId, tabId } from './tabIds'

type Tab<T extends string> = { value: T; label: ReactNode }
type Props<T extends string> = {
  id: string
  tabs: readonly Tab<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}

const STEPS: Partial<Record<string, (index: number, count: number) => number>> = {
  ArrowRight: (index, count) => (index + 1) % count,
  ArrowLeft: (index, count) => (index - 1 + count) % count,
  Home: () => 0,
  End: (_index, count) => count - 1,
}

/**
 * Underlined tabs, as on a friend's calendar. Only the selected tab sits in the Tab order; the
 * arrow keys, Home and End move between tabs and select them.
 */
export function Tabs<T extends string>({ id, tabs, value, onChange, className = '' }: Props<T>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([])

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const step = STEPS[event.key]
    if (!step) return
    event.preventDefault()
    const next = step(index, tabs.length)
    const tab = tabs[next]
    if (!tab) return
    onChange(tab.value)
    buttons.current[next]?.focus()
  }

  return (
    <div className={`flex gap-8 border-b border-rule ${className}`} role="tablist">
      {tabs.map((tab, index) => {
        const selected = tab.value === value
        return (
          <button
            key={tab.value}
            ref={(node) => {
              buttons.current[index] = node
            }}
            id={tabId(id, tab.value)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId(id, tab.value)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={`-mb-px min-h-11 border-b-2 pb-1 text-[0.95rem] font-semibold transition ${
              selected ? 'border-white text-ink' : 'border-transparent text-mute hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

/** The content under the selected tab, named by it. */
export function TabPanel({ id, value, className, children }: { id: string; value: string; className?: string; children: ReactNode }) {
  return (
    <div role="tabpanel" id={panelId(id, value)} aria-labelledby={tabId(id, value)} className={className}>
      {children}
    </div>
  )
}
