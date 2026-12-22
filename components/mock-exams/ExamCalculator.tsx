"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { GripHorizontal, X } from "lucide-react"

import { cn } from "@/lib/utils"

export interface ExamCalculatorProps {
  board: string
  open: boolean
  onClose: () => void
}

type Op = "+" | "-" | "*" | "/" | "^"
type KeyTone = "num" | "op" | "fn" | "danger" | "eq"

interface CalcKey {
  label: string
  tone: KeyTone
  span?: 2
  action: () => void
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "Error"
  const cleaned = Math.abs(value) < 1e-12 ? 0 : Number(value.toPrecision(10))
  return String(cleaned).slice(0, 12)
}

function computeBinary(a: number, b: number, op: Op): number {
  if (op === "+") return a + b
  if (op === "-") return a - b
  if (op === "*") return a * b
  if (op === "/") return b === 0 ? NaN : a / b
  return Math.pow(a, b)
}

const OP_SYMBOL: Record<Op, string> = {
  "+": "+",
  "-": "−",
  "*": "×",
  "/": "÷",
  "^": "^",
}

/**
 * Exam-matched built-in CBT calculator overlay:
 * - JAMB: Basic 8-digit non-scientific CBT calculator (matches real UTME exam screen)
 * - WAEC / NECO: Non-programmable scientific calculator (DEG/RAD, trig, logs, powers, roots, Ans)
 *
 * Floating and draggable on desktop; compact docked bottom sheet on mobile (< 640px).
 */
export function ExamCalculator({ board, open, onClose }: ExamCalculatorProps) {
  const mode: "basic" | "scientific" = board.toUpperCase() === "JAMB" ? "basic" : "scientific"

  const [display, setDisplay] = useState("0")
  const [expr, setExpr] = useState("")
  const [acc, setAcc] = useState<number | null>(null)
  const [op, setOp] = useState<Op | null>(null)
  const [resetNext, setResetNext] = useState(false)
  const [memory, setMemory] = useState(0)
  const [ans, setAns] = useState(0)
  const [angleMode, setAngleMode] = useState<"DEG" | "RAD">("DEG")

  // Desktop floating position (null = default docked top-right)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{
    active: boolean
    startX: number
    startY: number
    origLeft: number
    origTop: number
  }>({ active: false, startX: 0, startY: 0, origLeft: 0, origTop: 0 })

  const currentNum = useCallback(() => {
    const parsed = parseFloat(display)
    return Number.isFinite(parsed) ? parsed : 0
  }, [display])

  const toRad = useCallback(
    (v: number) => (angleMode === "DEG" ? (v * Math.PI) / 180 : v),
    [angleMode],
  )

  const clearAll = useCallback(() => {
    setDisplay("0")
    setExpr("")
    setAcc(null)
    setOp(null)
    setResetNext(false)
  }, [])

  const inputDigit = useCallback(
    (digit: string) => {
      if (resetNext || display === "0" || display === "Error") {
        setDisplay(digit)
        setResetNext(false)
      } else if (display.length < 11) {
        setDisplay((prev) => prev + digit)
      }
    },
    [display, resetNext],
  )

  const inputDot = useCallback(() => {
    if (resetNext || display === "Error") {
      setDisplay("0.")
      setResetNext(false)
    } else if (!display.includes(".")) {
      setDisplay((prev) => prev + ".")
    }
  }, [display, resetNext])

  const backspace = useCallback(() => {
    if (resetNext) return
    setDisplay((prev) => (prev.length > 1 ? prev.slice(0, -1) : "0"))
  }, [resetNext])

  const pushOp = useCallback(
    (nextOp: Op) => {
      const current = currentNum()
      let nextAcc = current
      if (acc !== null && op && !resetNext) {
        nextAcc = computeBinary(acc, current, op)
        setDisplay(formatNumber(nextAcc))
      }
      setAcc(nextAcc)
      setOp(nextOp)
      setExpr(`${formatNumber(nextAcc)} ${OP_SYMBOL[nextOp]}`)
      setResetNext(true)
    },
    [acc, op, resetNext, currentNum],
  )

  const evaluate = useCallback(() => {
    if (acc === null || !op) return
    const right = currentNum()
    const res = computeBinary(acc, right, op)
    setExpr(`${formatNumber(acc)} ${OP_SYMBOL[op]} ${formatNumber(right)} =`)
    setDisplay(formatNumber(res))
    if (Number.isFinite(res)) setAns(res)
    setAcc(null)
    setOp(null)
    setResetNext(true)
  }, [acc, op, currentNum])

  const applyUnary = useCallback(
    (label: string, fn: (x: number) => number) => {
      const x = currentNum()
      const res = fn(x)
      setExpr(`${label}(${formatNumber(x)})`)
      setDisplay(formatNumber(res))
      if (Number.isFinite(res)) setAns(res)
      setResetNext(true)
    },
    [currentNum],
  )

  // Keyboard support while open (ignores keys when user focuses an input elsewhere)
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return
      if (event.key === "Escape") {
        onClose()
      } else if (event.key >= "0" && event.key <= "9") {
        event.preventDefault()
        inputDigit(event.key)
      } else if (event.key === ".") {
        event.preventDefault()
        inputDot()
      } else if (event.key === "Backspace") {
        event.preventDefault()
        backspace()
      } else if (event.key === "+" || event.key === "-" || event.key === "*" || event.key === "/") {
        event.preventDefault()
        pushOp(event.key)
      } else if (event.key === "Enter" || event.key === "=") {
        event.preventDefault()
        evaluate()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open, onClose, inputDigit, inputDot, backspace, pushOp, evaluate])

  if (!open) return null

  const basicRows: CalcKey[][] = [
    [
      { label: "MC", tone: "fn", action: () => setMemory(0) },
      { label: "MR", tone: "fn", action: () => { setDisplay(formatNumber(memory)); setResetNext(true) } },
      { label: "M+", tone: "fn", action: () => { setMemory((m) => m + currentNum()); setResetNext(true) } },
      { label: "M-", tone: "fn", action: () => { setMemory((m) => m - currentNum()); setResetNext(true) } },
    ],
    [
      { label: "C", tone: "danger", action: clearAll },
      { label: "CE", tone: "fn", action: () => setDisplay("0") },
      { label: "⌫", tone: "fn", action: backspace },
      { label: "÷", tone: "op", action: () => pushOp("/") },
    ],
    [
      { label: "7", tone: "num", action: () => inputDigit("7") },
      { label: "8", tone: "num", action: () => inputDigit("8") },
      { label: "9", tone: "num", action: () => inputDigit("9") },
      { label: "×", tone: "op", action: () => pushOp("*") },
    ],
    [
      { label: "4", tone: "num", action: () => inputDigit("4") },
      { label: "5", tone: "num", action: () => inputDigit("5") },
      { label: "6", tone: "num", action: () => inputDigit("6") },
      { label: "−", tone: "op", action: () => pushOp("-") },
    ],
    [
      { label: "1", tone: "num", action: () => inputDigit("1") },
      { label: "2", tone: "num", action: () => inputDigit("2") },
      { label: "3", tone: "num", action: () => inputDigit("3") },
      { label: "+", tone: "op", action: () => pushOp("+") },
    ],
    [
      { label: "±", tone: "fn", action: () => setDisplay(formatNumber(-currentNum())) },
      { label: "0", tone: "num", action: () => inputDigit("0") },
      { label: ".", tone: "num", action: inputDot },
      { label: "=", tone: "eq", action: evaluate },
    ],
    [
      { label: "√", tone: "fn", action: () => applyUnary("√", (x) => (x < 0 ? NaN : Math.sqrt(x))) },
      { label: "%", tone: "fn", action: () => { setDisplay(formatNumber(currentNum() / 100)); setResetNext(true) } },
    ],
  ]

  const scientificRows: CalcKey[][] = [
    [
      { label: "sin", tone: "fn", action: () => applyUnary("sin", (x) => Math.sin(toRad(x))) },
      { label: "cos", tone: "fn", action: () => applyUnary("cos", (x) => Math.cos(toRad(x))) },
      { label: "tan", tone: "fn", action: () => applyUnary("tan", (x) => Math.tan(toRad(x))) },
      { label: "log", tone: "fn", action: () => applyUnary("log", (x) => Math.log10(x)) },
      { label: "ln", tone: "fn", action: () => applyUnary("ln", (x) => Math.log(x)) },
    ],
    [
      { label: "x²", tone: "fn", action: () => applyUnary("sqr", (x) => x * x) },
      { label: "xʸ", tone: "op", action: () => pushOp("^") },
      { label: "√", tone: "fn", action: () => applyUnary("√", (x) => (x < 0 ? NaN : Math.sqrt(x))) },
      { label: "1/x", tone: "fn", action: () => applyUnary("1/", (x) => (x === 0 ? NaN : 1 / x)) },
      { label: "π", tone: "fn", action: () => { setDisplay(formatNumber(Math.PI)); setResetNext(true) } },
    ],
    [
      { label: "e", tone: "fn", action: () => { setDisplay(formatNumber(Math.E)); setResetNext(true) } },
      { label: "Ans", tone: "fn", action: () => { setDisplay(formatNumber(ans)); setResetNext(true) } },
      { label: "C", tone: "danger", action: clearAll },
      { label: "⌫", tone: "fn", action: backspace },
      { label: "÷", tone: "op", action: () => pushOp("/") },
    ],
    [
      { label: "7", tone: "num", action: () => inputDigit("7") },
      { label: "8", tone: "num", action: () => inputDigit("8") },
      { label: "9", tone: "num", action: () => inputDigit("9") },
      { label: "×10ˣ", tone: "fn", action: () => applyUnary("10^", (x) => Math.pow(10, x)) },
      { label: "×", tone: "op", action: () => pushOp("*") },
    ],
    [
      { label: "4", tone: "num", action: () => inputDigit("4") },
      { label: "5", tone: "num", action: () => inputDigit("5") },
      { label: "6", tone: "num", action: () => inputDigit("6") },
      { label: "%", tone: "fn", action: () => { setDisplay(formatNumber(currentNum() / 100)); setResetNext(true) } },
      { label: "−", tone: "op", action: () => pushOp("-") },
    ],
    [
      { label: "1", tone: "num", action: () => inputDigit("1") },
      { label: "2", tone: "num", action: () => inputDigit("2") },
      { label: "3", tone: "num", action: () => inputDigit("3") },
      { label: "±", tone: "fn", action: () => setDisplay(formatNumber(-currentNum())) },
      { label: "+", tone: "op", action: () => pushOp("+") },
    ],
    [
      { label: "0", tone: "num", span: 2, action: () => inputDigit("0") },
      { label: ".", tone: "num", action: inputDot },
      { label: "=", tone: "eq", span: 2, action: evaluate },
    ],
  ]

  const keyClasses = (tone: KeyTone) => {
    if (tone === "eq") return "bg-brand text-white hover:opacity-95"
    if (tone === "op") return "border border-brand/50 bg-brand/[0.08] text-brand hover:bg-brand/[0.14]"
    if (tone === "danger") return "border border-danger/40 bg-danger/[0.08] text-danger hover:bg-danger/[0.14]"
    if (tone === "fn") return "border border-hairline bg-surface-sunken text-muted hover:text-foreground"
    return "border border-hairline bg-surface text-foreground hover:bg-surface-hover"
  }

  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (typeof window === "undefined" || window.innerWidth < 640) return
    if ((event.target as HTMLElement).closest("button")) return
    const rect = panelRef.current?.getBoundingClientRect()
    if (!rect) return
    dragRef.current = {
      active: true,
      startX: event.clientX,
      startY: event.clientY,
      origLeft: rect.left,
      origTop: rect.top,
    }
    setPos({ left: rect.left, top: rect.top })
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || !panelRef.current) return
    const width = panelRef.current.offsetWidth
    const height = panelRef.current.offsetHeight
    const maxLeft = Math.max(8, window.innerWidth - width - 8)
    const maxTop = Math.max(8, window.innerHeight - height - 8)
    const left = Math.min(maxLeft, Math.max(8, dragRef.current.origLeft + (event.clientX - dragRef.current.startX)))
    const top = Math.min(maxTop, Math.max(8, dragRef.current.origTop + (event.clientY - dragRef.current.startY)))
    setPos({ left, top })
  }

  const endDrag = () => {
    dragRef.current.active = false
  }

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={mode === "basic" ? "JAMB CBT calculator" : "WAEC and NECO scientific calculator"}
      style={
        pos
          ? { left: `${pos.left}px`, top: `${pos.top}px` }
          : undefined
      }
      className={cn(
        "fixed z-[80] overflow-hidden border-2 border-brand bg-surface shadow-2xl",
        // Mobile: docked bottom sheet
        "inset-x-0 bottom-0 rounded-t-3xl sm:inset-x-auto sm:bottom-auto sm:rounded-2xl",
        // Desktop default position when not yet dragged
        !pos && "sm:right-6 sm:top-24",
        mode === "scientific" ? "sm:w-[344px]" : "sm:w-[288px]",
      )}
    >
      {/* Header / Drag handle */}
      <div
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        className="flex cursor-move select-none items-center justify-between gap-2 bg-brand px-3.5 py-2.5 text-white"
      >
        <div className="flex min-w-0 items-center gap-2">
          <GripHorizontal size={16} className="hidden shrink-0 opacity-80 sm:block" aria-hidden="true" />
          <span className="truncate text-caption font-bold">
            {mode === "basic" ? "JAMB CBT Calculator" : `${board} Scientific Calculator`}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close calculator"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      {/* Display */}
      <div className="border-b border-hairline bg-surface-sunken px-3.5 py-3">
        <div className="mb-1 flex items-center justify-between gap-2 text-caption text-muted">
          <div className="flex items-center gap-2">
            {memory !== 0 && (
              <span className="rounded bg-brand/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-brand">
                M
              </span>
            )}
            {mode === "scientific" && (
              <button
                type="button"
                onClick={() => setAngleMode((prev) => (prev === "DEG" ? "RAD" : "DEG"))}
                aria-label={`Angle mode: ${angleMode === "DEG" ? "degrees" : "radians"}. Toggle angle mode`}
                className="rounded border border-hairline bg-surface px-2 py-0.5 font-mono text-caption font-bold text-brand"
              >
                {angleMode}
              </button>
            )}
          </div>
          <span className="max-w-[200px] truncate font-mono text-caption">{expr}</span>
        </div>
        <div
          aria-live="polite"
          className="truncate text-right font-mono text-h2 font-extrabold nums-tabular text-foreground"
        >
          {display}
        </div>
      </div>

      {/* Keypad */}
      <div className="space-y-1.5 bg-surface p-3">
        {(mode === "basic" ? basicRows : scientificRows).map((row, rowIdx) => (
          <div
            key={rowIdx}
            className={cn(
              "grid gap-1.5",
              mode === "scientific"
                ? "grid-cols-5"
                : row.length === 2
                  ? "grid-cols-2"
                  : "grid-cols-4",
            )}
          >
            {row.map((key) => (
              <button
                key={`${rowIdx}-${key.label}`}
                type="button"
                onClick={key.action}
                className={cn(
                  "min-h-[40px] rounded-lg text-caption font-bold transition-colors active:scale-[0.98]",
                  key.span === 2 && "col-span-2",
                  keyClasses(key.tone),
                )}
              >
                {key.label}
              </button>
            ))}
          </div>
        ))}
      </div>

      <p className="border-t border-hairline bg-surface-sunken px-3.5 py-2 text-[11px] text-muted">
        {mode === "basic"
          ? "Basic non-scientific CBT calculator matching JAMB UTME rules."
          : "Non-programmable scientific calculator for WAEC & NECO papers."}
      </p>
    </div>
  )
}
