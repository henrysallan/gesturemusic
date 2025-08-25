import { useEffect, useRef, useState } from 'react'

export default function Knob({ label, min=0, max=1, step=0.01, value, onChange, format }) {
  const [dragging, setDragging] = useState(false)
  const start = useRef({ y: 0, val: value })
  const ref = useRef(null)

  useEffect(() => {
    const onMove = (e) => {
      if (!dragging) return
      const dy = start.current.y - (e.touches?.[0]?.clientY ?? e.clientY)
      const range = max - min
      const delta = (dy / 150) * range
      let next = start.current.val + delta
      next = Math.min(max, Math.max(min, next))
      next = Math.round(next / step) * step
      onChange?.(Number(next))
    }
    const onUp = () => setDragging(false)
    window.addEventListener('mousemove', onMove)
    window.addEventListener('touchmove', onMove, { passive: false })
    window.addEventListener('mouseup', onUp)
    window.addEventListener('touchend', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('touchend', onUp)
    }
  }, [dragging, min, max, step, onChange])

  const startDrag = (e) => {
    setDragging(true)
    start.current = { y: e.touches?.[0]?.clientY ?? e.clientY, val: value }
    e.preventDefault?.()
  }

  const pct = (value - min) / (max - min)
  const angle = -135 + pct * 270

  return (
    <div className="knob" ref={ref}>
      <div className={`dial ${dragging ? 'dragging' : ''}`} onMouseDown={startDrag} onTouchStart={startDrag}>
        <svg width="72" height="72" viewBox="0 0 72 72">
          <defs>
            <linearGradient id="g" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#273244"/>
              <stop offset="100%" stopColor="#101722"/>
            </linearGradient>
          </defs>
          <circle cx="36" cy="36" r="28" fill="url(#g)" stroke="#1f2835" />
          <g transform={`rotate(${angle} 36 36)`}>
            <rect x="34" y="10" width="4" height="10" rx="2" fill="#4cc9f0" />
          </g>
        </svg>
      </div>
      <div className="meta">
        <div className="label">{label}</div>
        <div className="val">{format ? format(value) : value}</div>
      </div>
      <style jsx>{`
        .knob { background:#0e141d; border:1px solid #1f2835; border-radius:8px; padding:8px; display:flex; align-items:center; gap:8px; }
        .dial { cursor: ns-resize; user-select:none; }
        .dial.dragging { filter: drop-shadow(0 0 6px rgba(76,201,240,0.4)); }
        .label { color:#8aa0b6; font-size:12px; }
        .val { font-size:12px; }
      `}</style>
    </div>
  )
}
