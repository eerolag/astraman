import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { CaretDown } from '@phosphor-icons/react'
import { session } from './shared.tsx'

export function QuickMenu({
  title,
  trigger,
  className,
  children,
  align = 'right',
}: {
  title: string
  trigger: ReactNode
  className: string
  children: (close: () => void) => ReactNode
  align?: 'left' | 'right'
}) {
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const id = useId()
  const [shown, setShown] = useState(false)
  const keyboard = useRef(false)
  function close() {
    setShown(false)
    button.current?.focus({ preventScroll: true })
  }
  useLayoutEffect(() => {
    if (!shown) return
    const anchor = button.current!,
      list = menu.current!
    function position() {
      const r = anchor.getBoundingClientRect()
      if (!r.width) {
        setShown(false)
        return
      }
      const inset = 10,
        gap = 8
      const width = document.documentElement.clientWidth
      const height = window.visualViewport?.height ?? window.innerHeight
      const below = height - r.bottom - gap - inset,
        above = r.top - gap - inset
      const up = below < list.scrollHeight && above > below
      const edge = anchor.closest('.chatHeader')?.getBoundingClientRect().right ?? width
      const x =
        align === 'left' ? Math.min(r.left, edge - list.offsetWidth - inset) : r.right - list.offsetWidth
      list.style.left = Math.max(inset, Math.min(x, width - list.offsetWidth - inset)) + 'px'
      list.style.maxHeight = Math.max(80, up ? above : below) + 'px'
      list.style.top = Math.max(inset, up ? r.top - gap - list.offsetHeight : r.bottom + gap) + 'px'
    }
    function outside(e: Event) {
      if (e.target instanceof Node && !list.contains(e.target) && !anchor.contains(e.target))
        setShown(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      }
    }
    position()
    if (keyboard.current) {
      const first = list.querySelector<HTMLElement>(
        '[aria-pressed=true]:enabled, button:enabled, select:enabled',
      )
      first?.focus({ preventScroll: true })
    }
    const observer = new ResizeObserver(position)
    observer.observe(list)
    observer.observe(anchor)
    document.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('click', outside, true)
    document.addEventListener('focusin', outside)
    window.addEventListener('scroll', position, true)
    window.addEventListener('resize', position)
    window.visualViewport?.addEventListener('resize', position)
    return () => {
      observer.disconnect()
      document.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('click', outside, true)
      document.removeEventListener('focusin', outside)
      window.removeEventListener('scroll', position, true)
      window.removeEventListener('resize', position)
      window.visualViewport?.removeEventListener('resize', position)
    }
  }, [shown, align])
  return (
    <>
      <button
        className={className}
        title={title}
        aria-expanded={shown}
        aria-controls={shown ? id : undefined}
        ref={button}
        onClick={(e) => {
          keyboard.current = e.detail === 0
          if (!shown) void session.status()
          setShown(!shown)
        }}
      >
        {trigger} <CaretDown size={12} weight="bold" />
      </button>
      {shown && (
        <div className="quickMenu" ref={menu} id={id} role="group" aria-label={title}>
          <h3>{title}</h3>
          {children(close)}
        </div>
      )}
    </>
  )
}
