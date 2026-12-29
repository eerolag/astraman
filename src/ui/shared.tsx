import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react'
import { X } from '@phosphor-icons/react'
import { Session } from '../session.ts'
import { textFor } from '../i18n.ts'

export const session = new Session()
export const useStudio = () => useSyncExternalStore(session.subscribe, session.snapshot)
export const useText = () => textFor(useStudio().language)
export type Panel = 'help' | 'settings' | 'reset' | 'live' | 'title' | 'code' | 'key'
export type Open = (panel: Panel) => void

export function IconButton({
  label,
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" className={'icon ' + className} title={label} aria-label={label} {...props}>
      {children}
    </button>
  )
}
export function Range({
  value,
  set,
  label,
}: {
  value: number
  set: (value: number) => void
  label: string
}) {
  return (
    <input
      type="range"
      min="0"
      max="100"
      step="1"
      value={Math.round(value * 100)}
      aria-label={label}
      aria-valuetext={Math.round(value * 100) + ' %'}
      title={label + ' · ' + Math.round(value * 100) + ' %'}
      style={{ '--fill': value * 100 + '%' } as CSSProperties}
      onChange={(event) => set(event.target.valueAsNumber / 100)}
    />
  )
}
export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialogBody">
        <header>
          <h2>{title}</h2>
          <IconButton label={session.t('Close', 'Sulje')} onClick={close}>
            <X size={21} />
          </IconButton>
        </header>
        {children}
      </div>
    </dialog>
  )
}
