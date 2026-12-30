"use client"

import { useEffect, useRef } from "react"

// Project deformed latitude rings onto a disc, with a different highlight on each face.
export function Orb({ speaking, level }: { speaking: boolean; level: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const power = useRef(0)
  useEffect(() => {
    power.current = speaking ? 0.65 : Math.min(1, level * 12)
  }, [speaking, level])
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)")
    const scale = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = 300 * scale
    canvas.height = 246 * scale
    ctx.scale(scale, scale)
    let frame = 0,
      previous = -100,
      vol = 0
    function draw(now: number) {
      if (!ctx) return
      if (!reduce.matches) frame = requestAnimationFrame(draw)
      if (now - previous < 1000 / 26 || (document.hidden && !reduce.matches)) return
      previous = now
      const t = reduce.matches ? 0.75 : now / 3600
      vol += (power.current - vol) * 0.13
      const intensity = vol * (0.5 + 0.5 * Math.sin(t * 31))
      ctx.clearRect(0, 0, 300, 246)
      ctx.save()
      ctx.translate(150, 121)
      ctx.rotate(-0.36 + Math.sin(t * 0.8) * 0.1)
      const gradient = ctx.createLinearGradient(-90, -68, 90, 65)
      gradient.addColorStop(0, "#7788ff")
      gradient.addColorStop(0.24, "#a9edf7")
      gradient.addColorStop(0.5, "#7972fa")
      gradient.addColorStop(0.78, "#bb8afa")
      gradient.addColorStop(1, "#f0d2ff")
      ctx.lineJoin = "round"
      ctx.globalCompositeOperation = "lighter"
      const tilt = 0.43 + Math.sin(t * 1.5) * 0.19
      const co = Math.cos(tilt),
        si = Math.sin(tilt)
      for (let ring = 0; ring < 73; ring++) {
        const phi = (ring / 72 - 0.5) * Math.PI
        const cp = Math.cos(phi),
          sp = Math.sin(phi)
        ctx.beginPath()
        for (let p = 0; p <= 128; p++) {
          const theta = (Math.PI * 2 * p) / 128
          const wave = Math.sin(3 * theta - 2 * t + phi * 4) + 0.57 * Math.sin(4 * theta + t * 3 - phi * 5)
          const rad = 91 + Math.sin(t * 2.1) * 2.1 + (6 + intensity * 7) * wave * cp
          const x = cp * rad * Math.cos(theta),
            z = cp * rad * Math.sin(theta)
          const y = sp * rad + (11 + intensity * 6) * cp * Math.sin(2 * theta + phi * 4 + t * 2.3)
          const projection = 485 / (505 + z * co - y * si)
          const tx = projection * x,
            ty = projection * (co * y + si * z)
          if (p === 0) ctx.moveTo(tx, ty)
          else ctx.lineTo(tx, ty)
        }
        ctx.strokeStyle = gradient
        ctx.globalAlpha = 0.18 + 0.23 * cp + 0.12 * Math.sin(phi * 8 + t * 1.7) + vol * 0.11
        ctx.lineWidth = 0.85 + 0.34 * Math.cos(phi * 6 + t) + 0.22 * vol
        ctx.stroke()
      }
      ctx.restore()
    }
    draw(2500)
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <div className="orb" aria-hidden="true">
      <canvas ref={ref} />
    </div>
  )
}
