import { motion } from 'motion/react'
import { useEffect, useRef, type ReactNode } from 'react'
import { CloseIcon } from './icons'

type Props = { title: string; closeLabel: string; onClose: () => void; children: ReactNode }

export function Modal({ title, closeLabel, onClose, children }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    panel.current?.querySelector<HTMLElement>('input, textarea, select, button:not([data-close])')?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [])

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeRef.current()
      }}
    >
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-rule bg-panel px-5 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:rounded-2xl sm:px-7 sm:pt-6"
      >
        <div className="flex items-start justify-between gap-4 border-b border-rule pb-4">
          <h2 className="type-title pt-1.5 text-2xl">{title}</h2>
          <button
            type="button"
            data-close
            onClick={() => closeRef.current()}
            className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-mute transition hover:bg-white/[0.07] hover:text-ink"
            aria-label={closeLabel}
          >
            <CloseIcon size={20} />
          </button>
        </div>
        <div className="pt-5">{children}</div>
      </motion.div>
    </div>
  )
}
