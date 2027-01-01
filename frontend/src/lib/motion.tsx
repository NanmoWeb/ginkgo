import { useLayoutEffect, useRef } from 'react'

type MotionLib = typeof import('./anime-lite')

/** 系统是否要求减少动态效果：命中的一切动效都直接落到终态，不播帧 */
export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// anime.js 按需加载：只有真的发生数值变化 / 领到经验时才拉这个 chunk，首屏与登录页不背它
let lib: Promise<MotionLib> | null = null
function loadMotion(): Promise<MotionLib> {
  if (!lib) lib = import('./anime-lite')
  return lib
}

/** 空闲时预取动画库，让第一次签到不被网络延迟拖慢；失败静默，动画会退化成直接切值 */
export function prefetchMotion() {
  if (prefersReducedMotion()) return
  const go = () => { loadMotion().catch(() => { lib = null }) }
  if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 2000 })
  else setTimeout(go, 1200)
}

/**
 * 数字滚动：只在数值发生变化时补间（首次挂载直接显示终值，不播动画）。
 * 用于 XP、等级、关注数这类「真实状态变化」——不做循环、不做装饰。
 */
export function Num({ value, duration = 620, className, format }: {
  value: number
  duration?: number
  className?: string
  format?: (n: number) => string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const prev = useRef(value)
  const inited = useRef(false)
  const fmtRef = useRef(format ?? ((n: number) => String(n)))
  fmtRef.current = format ?? ((n: number) => String(n))

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const render = fmtRef.current
    const from = inited.current ? prev.current : value
    prev.current = value
    inited.current = true

    if (from === value || prefersReducedMotion()) {
      el.textContent = render(value)
      return
    }

    let cancelled = false
    let stop: (() => void) | null = null
    const state = { v: from }
    el.textContent = render(from)

    loadMotion().then(({ animate }) => {
      if (cancelled) return
      const anim = animate(state, {
        v: value,
        duration,
        ease: 'outCubic',
        onUpdate: () => { el.textContent = render(Math.round(state.v)) },
        onComplete: () => { el.textContent = render(value) },
      })
      stop = () => { anim.pause() }
    }).catch(() => {
      if (!cancelled) el.textContent = render(value)
    })

    return () => {
      cancelled = true
      stop?.()
      el.textContent = render(value)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, duration])

  return <span ref={ref} className={className} />
}

/**
 * 获得经验时的浮起提示：淡入上浮 → 停留 → 上移淡出，两段用时间轴串起来。
 * 系统要求减少动态效果时不渲染任何东西（直接回调结束）。
 */
export function GainChip({ amount, onDone }: { amount: number; onDone: () => void }) {
  const ref = useRef<HTMLSpanElement>(null)
  const done = useRef(onDone)
  done.current = onDone

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (prefersReducedMotion()) {
      done.current()
      return
    }
    let cancelled = false
    let revert: (() => void) | null = null

    loadMotion().then(({ createTimeline }) => {
      if (cancelled) return
      const tl = createTimeline({
        defaults: { ease: 'outCubic' },
        onComplete: () => done.current(),
      })
      tl.add(el, { opacity: [0, 1], y: [8, -4], scale: [0.92, 1], duration: 260 }, 0)
        .add(el, { y: -28, opacity: [1, 0], duration: 520, ease: 'inQuad' }, 680)
      revert = () => { tl.revert() }
    }).catch(() => { if (!cancelled) done.current() })

    return () => {
      cancelled = true
      revert?.()
    }
  }, [amount])

  return (
    <span ref={ref} className="gain-chip" aria-hidden="true">+{amount} XP</span>
  )
}
