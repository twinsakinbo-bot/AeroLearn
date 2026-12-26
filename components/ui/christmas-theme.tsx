"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import { Snowflake, X } from "lucide-react"

import { HOLIDAY_PROMO_END_ISO } from "@/lib/holiday-promo"

const STORAGE_KEY = "aerolearn-christmas-off-2026"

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
 * Gentle falling snow with an accumulating ground snowbank and subtle mouse/touch wind interaction.
 *
 * - Snowflakes drift gently down and accumulate into a smooth heightmap bank along the bottom.
 * - Moving the mouse or finger swirls nearby flakes and kicks snow puffs up from the drift.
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
    /* On low-end phones (<= 4 cores) default the decorative snow off: the
       toggle is still there for anyone who wants it. */
    const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency : undefined
    if (typeof cores === "number" && cores > 0 && cores <= 4) {
      try {
        if (window.localStorage.getItem(STORAGE_KEY) !== "0") setEnabled(false)
      } catch {
        setEnabled(false)
      }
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
    /* Decorative layer: 1x backing store is plenty and cuts fill cost ~4x on
       DPR-2 phones. */
    const dpr = 1

    const COL_W = 4
    let cols = Math.ceil(width / COL_W) + 1
    let bank = new Float32Array(cols)
    const maxBankHeight = () => (width < 640 ? 28 : 42)

    const seedGentleDrift = () => {
      const base = width < 640 ? 5 : 8
      for (let i = 0; i < cols; i++) {
        const wave =
          Math.sin(i * 0.045) * 2.5 +
          Math.cos(i * 0.11 + 1.2) * 1.5 +
          Math.sin(i * 0.02 + 2.4) * 2
        bank[i] = Math.max(3, base + wave)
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

    /* One pre-rendered soft dot, drawn with drawImage. Per-flake shadowBlur was
       the single most expensive call on low-end phones (software blur per
       arc); a sprite gives the same soft look for one blit. */
    const flakeSprite = document.createElement("canvas")
    const spriteSize = 32
    flakeSprite.width = spriteSize
    flakeSprite.height = spriteSize
    const spriteCtx = flakeSprite.getContext("2d")
    if (spriteCtx) {
      const g = spriteCtx.createRadialGradient(16, 16, 0, 16, 16, 16)
      g.addColorStop(0, "rgba(255,255,255,1)")
      g.addColorStop(0.55, "rgba(255,255,255,0.85)")
      g.addColorStop(1, "rgba(255,255,255,0)")
      spriteCtx.fillStyle = g
      spriteCtx.fillRect(0, 0, spriteSize, spriteSize)
    }

    let snowGrad: CanvasGradient | null = null
    const buildSnowGrad = () => {
      snowGrad = ctx.createLinearGradient(0, height - maxBankHeight(), 0, height)
      snowGrad.addColorStop(0, "rgba(255, 255, 255, 0.96)")
      snowGrad.addColorStop(0.55, "rgba(241, 245, 249, 0.94)")
      snowGrad.addColorStop(1, "rgba(226, 232, 240, 0.96)")
    }
    buildSnowGrad()

    const flakeCount = width < 640 ? 45 : 90
    const flakes: Flake[] = Array.from({ length: flakeCount }, () => {
      const depth = Math.random()
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        r: 0.7 + depth * 1.4,
        vy: 0.45 + depth * 1.15,
        vx: (Math.random() - 0.5) * 0.35,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 0.012 + Math.random() * 0.022,
        alpha: 0.4 + depth * 0.5,
        depth,
      }
    })

    const puffs: Puff[] = []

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
        const speed = (1.2 + Math.random() * 3.0) * power
        puffs.push({
          x,
          y,
          vx: Math.cos(angle) * speed * (Math.random() < 0.5 ? 1 : -1) * 0.9,
          vy: Math.sin(angle) * speed - 0.6,
          r: 1.0 + Math.random() * 1.8,
          alpha: 0.7 + Math.random() * 0.25,
          life: 0,
          maxLife: 34 + Math.random() * 30,
        })
      }
    }

    // Pointer tracking for swirling falling snow and brushing drifts.
    let pointerX = -999
    let pointerY = -999
    let pointerVx = 0
    let pointerVy = 0
    let lastPointerTime = 0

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

    const onResize = () => {
      resize()
      snowGrad = null
    }
    window.addEventListener("resize", onResize)
    window.addEventListener("pointermove", onPointerMove, { passive: true })

    let rafId = 0
    let frame = 0
    let lastTick = 0

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick)
      /* Throttle to ~30fps and skip painting while the tab is hidden. */
      if (document.visibilityState !== "visible") return
      if (now - lastTick < 32) return
      lastTick = now
      frame++
      ctx.clearRect(0, 0, width, height)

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

        const size = flake.r * 3.2
        ctx.globalAlpha = flake.alpha
        ctx.drawImage(flakeSprite, flake.x - size / 2, flake.y - size / 2, size, size)
      }

      ctx.globalAlpha = 1

      // 2. Update & draw snow burst puffs from brushing the drift.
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

      // 3. Draw accumulating snowbank along the bottom.
      ctx.beginPath()
      ctx.moveTo(0, height)
      for (let i = 0; i < cols; i++) {
        const x = i * COL_W
        const y = height - bank[i]
        ctx.lineTo(x, y)
      }
      ctx.lineTo(width, height)
      ctx.closePath()

      if (!snowGrad) snowGrad = ctx.createLinearGradient(0, height - maxBankHeight(), 0, height)
      ctx.fillStyle = snowGrad
      ctx.fill()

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
    }

    rafId = window.requestAnimationFrame(tick)

    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener("resize", onResize)
      window.removeEventListener("pointermove", onPointerMove)
    }
  }, [active, reducedMotion])

  if (!mounted || !isSeasonActive() || isExcludedPath(pathname)) return null

  return (
    <>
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
        aria-label={enabled ? "Turn off falling snow" : "Turn on falling snow"}
        title={enabled ? "Turn off falling snow" : "Turn on falling snow"}
        className="fixed bottom-20 left-3 z-50 inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border border-hairline bg-surface/90 px-3 py-1.5 text-caption font-semibold text-foreground shadow-md backdrop-blur transition hover:border-accent/40 hover:bg-surface sm:bottom-4"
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
