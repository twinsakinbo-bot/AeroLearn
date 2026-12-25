"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import { Snowflake, X } from "lucide-react"

import { HOLIDAY_PROMO_END_ISO } from "@/lib/holiday-promo"

const STORAGE_KEY = "aerolearn-christmas-off-2026"

const BULB_COLORS = [
  { fill: "#EF4444", glow: "rgba(239, 68, 68, 0.75)" }, // festive red
  { fill: "#FBBF24", glow: "rgba(251, 191, 36, 0.80)" }, // warm gold
  { fill: "#22C55E", glow: "rgba(34, 197, 94, 0.75)" }, // emerald green
  { fill: "#38BDF8", glow: "rgba(56, 189, 248, 0.75)" }, // winter blue
  { fill: "#FEF3C7", glow: "rgba(254, 243, 199, 0.85)" }, // warm white
]

interface Flake {
  x: number
  y: number
  r: number
  vy: number
  vx: number
  wobble: number
  wobbleSpeed: number
  alpha: number
  depth: number
}

interface Puff {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  alpha: number
  life: number
  maxLife: number
}

interface Snowball {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  trail: { x: number; y: number }[]
}

function isSeasonActive(): boolean {
  if (process.env.NEXT_PUBLIC_CHRISTMAS_THEME === "0") return false
  return Date.now() <= Date.parse(HOLIDAY_PROMO_END_ISO)
}

function isExcludedPath(pathname: string | null): boolean {
  if (!pathname) return false
  // Keep timed mock exams and admin dashboards completely distraction-free.
  return pathname.startsWith("/app/mock-exams") || pathname.startsWith("/admin")
}

/**
 * Festive hanging Christmas string lights draped cleanly along the top edge.
 */
function ChristmasLights() {
  const swags = [0, 1, 2, 3, 4]
  const bulbsPerSwag = 6

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-40 overflow-hidden select-none"
      style={{ height: 46 }}
    >
      <div className="flex w-full">
        {swags.map((swagIndex) => (
          <svg
            key={swagIndex}
            viewBox="0 0 240 46"
            preserveAspectRatio="none"
            className="h-[46px] min-w-[20%] flex-1 overflow-visible"
          >
            {/* Dark green wire swooping smoothly */}
            <path
              d="M 0 3 Q 120 34 240 3"
              fill="none"
              stroke="rgba(20, 48, 32, 0.72)"
              strokeWidth="2"
            />
            {Array.from({ length: bulbsPerSwag }).map((_, i) => {
              const t = (i + 0.5) / bulbsPerSwag
              // Quadratic Bezier point along M 0 3 Q 120 34 240 3
              const bx = (1 - t) * (1 - t) * 0 + 2 * (1 - t) * t * 120 + t * t * 240
              const by = (1 - t) * (1 - t) * 3 + 2 * (1 - t) * t * 34 + t * t * 3
              const color = BULB_COLORS[(swagIndex * bulbsPerSwag + i) % BULB_COLORS.length]
              const delay = ((swagIndex * 7 + i * 3) % 10) * 0.28
              const duration = 2.0 + ((swagIndex + i) % 4) * 0.45

              return (
                <g key={i} transform={`translate(${bx.toFixed(1)}, ${by.toFixed(1)})`}>
                  {/* Socket */}
                  <rect x="-2.5" y="-1" width="5" height="5" rx="1" fill="#1F2937" />
                  {/* Bulb glow */}
                  <circle
                    cx="0"
                    cy="8.5"
                    r="11"
                    fill={color.glow}
                    className="christmas-bulb-glow"
                    style={{
                      animationDelay: `${delay.toFixed(2)}s`,
                      animationDuration: `${duration.toFixed(2)}s`,
                    }}
                  />
                  {/* Bulb glass */}
                  <ellipse
                    cx="0"
                    cy="8.5"
                    rx="4.2"
                    ry="5.8"
                    fill={color.fill}
                    className="christmas-bulb"
                    style={{
                      animationDelay: `${delay.toFixed(2)}s`,
                      animationDuration: `${duration.toFixed(2)}s`,
                    }}
                  />
                  {/* Specular glint */}
                  <ellipse cx="-1.3" cy="6.8" rx="1.1" ry="1.8" fill="rgba(255,255,255,0.75)" />
                </g>
              )
            })}
          </svg>
        ))}
      </div>
    </div>
  )
}

/**
 * Interactive falling snow, accumulating ground snowbank, and mouse/touch snowball play.
 *
 * - Snowflakes drift gently down and accumulate into a smooth heightmap bank along the bottom.
 * - Moving the mouse or finger swirls nearby flakes and kicks snow up from the drift.
 * - Clicking/tapping throws a snowball (following your drag direction, or up/across) that arcs
 *   with gravity, splashes into sparkling snow particles on landing, and builds the snowbank.
 * - Completely non-blocking (`pointer-events-none`) so all links and buttons remain clickable.
 */
export function ChristmasTheme() {
  const pathname = usePathname()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [mounted, setMounted] = useState(false)
  const [enabled, setEnabled] = useState(true)
  const [reducedMotion, setReducedMotion] = useState(false)

  useEffect(() => {
    setMounted(true)
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === "1") setEnabled(false)
    } catch {
      // Ignore storage errors in private browsing.
    }
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)")
    if (mq) {
      setReducedMotion(mq.matches)
      const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches)
      mq.addEventListener?.("change", onChange)
      return () => mq.removeEventListener?.("change", onChange)
    }
  }, [])

  const active = mounted && enabled && isSeasonActive() && !isExcludedPath(pathname)

  const toggleTheme = () => {
    setEnabled((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "0" : "1")
      } catch {
        // Ignore storage errors.
      }
      return next
    })
  }

  useEffect(() => {
    if (!active || reducedMotion) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    let width = window.innerWidth
    let height = window.innerHeight
    const dpr = Math.min(window.devicePixelRatio || 1, 2)

    const COL_W = 4
    let cols = Math.ceil(width / COL_W) + 1
    let bank = new Float32Array(cols)
    const maxBankHeight = () => (width < 640 ? 44 : 66)

    const seedGentleDrift = () => {
      const base = width < 640 ? 8 : 13
      for (let i = 0; i < cols; i++) {
        const wave =
          Math.sin(i * 0.045) * 4 +
          Math.cos(i * 0.11 + 1.2) * 2.5 +
          Math.sin(i * 0.02 + 2.4) * 3
        bank[i] = Math.max(4, base + wave)
      }
    }

    const resize = () => {
      const prevBank = bank
      const prevCols = cols
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      cols = Math.ceil(width / COL_W) + 1
      bank = new Float32Array(cols)
      if (prevCols > 1 && prevBank.length > 0) {
        for (let i = 0; i < cols; i++) {
          const src = Math.min(prevCols - 1, Math.floor((i / cols) * prevCols))
          bank[i] = prevBank[src]
        }
      } else {
        seedGentleDrift()
      }
    }

    resize()
    if (bank.every((v) => v === 0)) seedGentleDrift()

    const flakeCount = width < 640 ? 75 : 140
    const flakes: Flake[] = Array.from({ length: flakeCount }, () => {
      const depth = Math.random()
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.2 + depth * 3.1,
        vy: 0.55 + depth * 1.45,
        vx: (Math.random() - 0.5) * 0.4,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 0.012 + Math.random() * 0.024,
        alpha: 0.45 + depth * 0.5,
        depth,
      }
    })

    const puffs: Puff[] = []
    const snowballs: Snowball[] = []

    const addSnow = (x: number, amount: number) => {
      const center = Math.round(x / COL_W)
      const cap = maxBankHeight()
      for (let dx = -3; dx <= 3; dx++) {
        const idx = center + dx
        if (idx < 0 || idx >= cols) continue
        const falloff = Math.cos((dx / 4) * (Math.PI / 2))
        bank[idx] = Math.min(cap, bank[idx] + amount * falloff)
      }
    }

    const bankHeightAt = (x: number): number => {
      const idx = Math.max(0, Math.min(cols - 1, Math.round(x / COL_W)))
      return bank[idx] || 0
    }

    const spawnBurst = (x: number, y: number, count: number, power = 1) => {
      for (let i = 0; i < count; i++) {
        if (puffs.length > 260) break
        const angle = -Math.PI * Math.random() * 1.05 - Math.PI * 0.02
        const speed = (1.4 + Math.random() * 3.8) * power
        puffs.push({
          x,
          y,
          vx: Math.cos(angle) * speed * (Math.random() < 0.5 ? 1 : -1) * 0.9,
          vy: Math.sin(angle) * speed - 0.8,
          r: 1.6 + Math.random() * 3.4,
          alpha: 0.75 + Math.random() * 0.25,
          life: 0,
          maxLife: 38 + Math.random() * 36,
        })
      }
    }

    // Pointer tracking for swirling snow, brushing drifts, and throwing snowballs.
    let pointerX = -999
    let pointerY = -999
    let pointerVx = 0
    let pointerVy = 0
    let lastPointerTime = 0
    let downX = 0
    let downY = 0
    let downTime = 0

    const onPointerMove = (event: PointerEvent) => {
      const now = performance.now()
      const dt = Math.max(8, now - (lastPointerTime || now))
      if (pointerX > -500) {
        pointerVx = Math.max(-24, Math.min(24, ((event.clientX - pointerX) / dt) * 16))
        pointerVy = Math.max(-24, Math.min(24, ((event.clientY - pointerY) / dt) * 16))
      }
      pointerX = event.clientX
      pointerY = event.clientY
      lastPointerTime = now

      // If brushing near the accumulated snowbank, scoop/kick snow puffs up!
      const groundY = height - bankHeightAt(pointerX)
      if (pointerY >= groundY - 26 && Math.hypot(pointerVx, pointerVy) > 2.2) {
        const idx = Math.max(0, Math.min(cols - 1, Math.round(pointerX / COL_W)))
        if (bank[idx] > 4) {
          bank[idx] = Math.max(2, bank[idx] - 0.45)
          if (idx > 0) bank[idx - 1] = Math.max(2, bank[idx - 1] - 0.25)
          if (idx + 1 < cols) bank[idx + 1] = Math.max(2, bank[idx + 1] - 0.25)
          spawnBurst(pointerX, groundY, 2, 0.75)
        }
      }
    }

    const onPointerDown = (event: PointerEvent) => {
      downX = event.clientX
      downY = event.clientY
      downTime = performance.now()
    }

    const onPointerUp = (event: PointerEvent) => {
      // Ignore clicks on the toggle button itself.
      const target = event.target as HTMLElement | null
      if (target?.closest?.("[data-christmas-toggle]")) return

      const dx = event.clientX - downX
      const dy = event.clientY - downY
      const dt = Math.max(16, performance.now() - downTime)
      const dist = Math.hypot(dx, dy)

      // Dragging throws along drag direction; clicking tosses a playful snowball arc.
      let vx: number
      let vy: number
      if (dist > 18 && dt < 650) {
        vx = Math.max(-18, Math.min(18, (dx / dt) * 20))
        vy = Math.max(-18, Math.min(-4, (dy / dt) * 20 - 3))
      } else {
        const dir = event.clientX < width / 2 ? 1 : -1
        vx = dir * (2.5 + Math.random() * 4.5) + (Math.random() - 0.5) * 2
        vy = -(5.5 + Math.random() * 4.2)
      }

      if (snowballs.length < 18) {
        snowballs.push({
          x: downX,
          y: downY,
          vx,
          vy,
          r: 6 + Math.random() * 3.5,
          trail: [],
        })
      }
      spawnBurst(downX, downY, 6, 0.7)
    }

    window.addEventListener("resize", resize)
    window.addEventListener("pointermove", onPointerMove, { passive: true })
    window.addEventListener("pointerdown", onPointerDown, { passive: true })
    window.addEventListener("pointerup", onPointerUp, { passive: true })

    let rafId = 0
    let frame = 0

    const tick = () => {
      frame++
      ctx.clearRect(0, 0, width, height)

      // Slowly decay pointer velocity.
      pointerVx *= 0.9
      pointerVy *= 0.9

      // Gentle settling diffusion so snowbanks form natural soft curves.
      if (frame % 3 === 0) {
        for (let i = 1; i < cols - 1; i++) {
          const avg = (bank[i - 1] + bank[i] * 2 + bank[i + 1]) * 0.25
          bank[i] = avg
        }
      }

      // 1. Update & draw falling snowflakes.
      for (const flake of flakes) {
        flake.wobble += flake.wobbleSpeed
        flake.x += flake.vx + Math.sin(flake.wobble) * 0.45
        flake.y += flake.vy

        // Mouse/touch wind push!
        const dx = flake.x - pointerX
        const dy = flake.y - pointerY
        const distSq = dx * dx + dy * dy
        if (distSq < 95 * 95 && distSq > 1) {
          const dist = Math.sqrt(distSq)
          const strength = (1 - dist / 95) * 0.9
          flake.x += (dx / dist) * strength * 3.2 + pointerVx * strength * 0.45
          flake.y += (dy / dist) * strength * 2.2 + pointerVy * strength * 0.25
        }

        if (flake.x < -10) flake.x = width + 10
        if (flake.x > width + 10) flake.x = -10

        const groundY = height - bankHeightAt(flake.x)
        if (flake.y >= groundY) {
          addSnow(flake.x, 0.08 + flake.r * 0.045)
          flake.y = -8 - Math.random() * 24
          flake.x = Math.random() * width
          continue
        }

        ctx.beginPath()
        ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255, 255, 255, ${flake.alpha.toFixed(2)})`
        ctx.shadowColor = "rgba(186, 230, 253, 0.65)"
        ctx.shadowBlur = flake.r > 2.6 ? 5 : 2
        ctx.fill()
      }

      ctx.shadowBlur = 0

      // 2. Update & draw thrown snowballs.
      for (let i = snowballs.length - 1; i >= 0; i--) {
        const ball = snowballs[i]
        ball.trail.push({ x: ball.x, y: ball.y })
        if (ball.trail.length > 10) ball.trail.shift()

        ball.vy += 0.28 // gravity
        ball.x += ball.vx
        ball.y += ball.vy

        // Draw powdery trail
        for (let t = 0; t < ball.trail.length; t++) {
          const pt = ball.trail[t]
          const ratio = (t + 1) / ball.trail.length
          ctx.beginPath()
          ctx.arc(pt.x, pt.y, ball.r * ratio * 0.65, 0, Math.PI * 2)
          ctx.fillStyle = `rgba(255, 255, 255, ${(ratio * 0.35).toFixed(2)})`
          ctx.fill()
        }

        // Draw snowball
        const grad = ctx.createRadialGradient(
          ball.x - ball.r * 0.3,
          ball.y - ball.r * 0.3,
          ball.r * 0.15,
          ball.x,
          ball.y,
          ball.r,
        )
        grad.addColorStop(0, "#FFFFFF")
        grad.addColorStop(1, "#CBD5E1")
        ctx.beginPath()
        ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2)
        ctx.fillStyle = grad
        ctx.shadowColor = "rgba(148, 163, 184, 0.5)"
        ctx.shadowBlur = 6
        ctx.fill()
        ctx.shadowBlur = 0

        const groundY = height - bankHeightAt(ball.x)
        if (ball.y >= groundY || ball.x < -40 || ball.x > width + 40) {
          if (ball.x >= 0 && ball.x <= width) {
            addSnow(ball.x, 2.2)
            spawnBurst(ball.x, groundY, 16, 1.15)
          }
          snowballs.splice(i, 1)
        }
      }

      // 3. Update & draw snow burst puffs.
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i]
        p.life++
        p.vy += 0.12
        p.x += p.vx
        p.y += p.vy
        p.vx *= 0.98

        const fade = Math.max(0, 1 - p.life / p.maxLife)
        const groundY = height - bankHeightAt(p.x)
        if (p.life >= p.maxLife || p.y >= groundY) {
          if (p.y >= groundY) addSnow(p.x, 0.12)
          puffs.splice(i, 1)
          continue
        }

        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r * (0.6 + fade * 0.5), 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255, 255, 255, ${(p.alpha * fade).toFixed(2)})`
        ctx.fill()
      }

      // 4. Draw accumulating snowbank along the bottom.
      ctx.beginPath()
      ctx.moveTo(0, height)
      for (let i = 0; i < cols; i++) {
        const x = i * COL_W
        const y = height - bank[i]
        ctx.lineTo(x, y)
      }
      ctx.lineTo(width, height)
      ctx.closePath()

      const snowGrad = ctx.createLinearGradient(0, height - maxBankHeight(), 0, height)
      snowGrad.addColorStop(0, "rgba(255, 255, 255, 0.96)")
      snowGrad.addColorStop(0.55, "rgba(241, 245, 249, 0.94)")
      snowGrad.addColorStop(1, "rgba(226, 232, 240, 0.96)")
      ctx.fillStyle = snowGrad
      ctx.fill()

      // Soft frosty top rim highlight
      ctx.beginPath()
      for (let i = 0; i < cols; i++) {
        const x = i * COL_W
        const y = height - bank[i]
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.strokeStyle = "rgba(224, 242, 254, 0.9)"
      ctx.lineWidth = 2
      ctx.stroke()

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)

    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener("resize", resize)
      window.removeEventListener("pointermove", onPointerMove)
      window.removeEventListener("pointerdown", onPointerDown)
      window.removeEventListener("pointerup", onPointerUp)
    }
  }, [active, reducedMotion])

  if (!mounted || !isSeasonActive() || isExcludedPath(pathname)) return null

  return (
    <>
      {enabled && <ChristmasLights />}
      {enabled && !reducedMotion && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-30"
        />
      )}
      <button
        type="button"
        data-christmas-toggle="true"
        onClick={toggleTheme}
        aria-label={enabled ? "Turn off Christmas snow and lights" : "Turn on Christmas snow and lights"}
        title={enabled ? "Turn off snow & lights (click anywhere to throw snowballs!)" : "Turn on Christmas snow & lights"}
        className="fixed bottom-20 left-3 z-50 inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface/90 px-3 py-1.5 text-caption font-semibold text-foreground shadow-md backdrop-blur transition hover:border-accent/40 hover:bg-surface sm:bottom-4"
      >
        {enabled ? (
          <>
            <Snowflake className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span className="hidden sm:inline">Snow on</span>
            <X className="h-3 w-3 text-muted" aria-hidden="true" />
          </>
        ) : (
          <>
            <Snowflake className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            <span className="hidden sm:inline">Snow off</span>
          </>
        )}
      </button>
    </>
  )
}
