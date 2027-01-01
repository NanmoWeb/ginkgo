import { useEffect, useLayoutEffect, useRef, type SVGProps } from 'react'
import { createMorph } from '@/vendor/morphicons.dom.js'
import { ICONS, type IconName, type IconNode } from './icons'

const NS = 'http://www.w3.org/2000/svg'

function staticNodes(svg: SVGSVGElement, nodes: IconNode[]) {
  svg.replaceChildren()
  for (const [tag, attrs] of nodes) {
    const el = document.createElementNS(NS, tag)
    for (const k of Object.keys(attrs)) el.setAttribute(k, attrs[k])
    svg.appendChild(el)
  }
}

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName
  size?: number
}

/**
 * 全站唯一图标组件：走 morphicons（stroke 1.8、单色 currentColor、reducedMotion 跟随系统）。
 * SVG 子节点完全由本组件用原生 DOM 管理，不经过 React 子节点 diff——
 * 否则 morphicons 接管后 React 重新渲染时会找不到旧子节点而抛错。
 */
export function Icon({ name, size = 16, className, ...rest }: IconProps) {
  const ref = useRef<SVGSVGElement>(null)
  const instRef = useRef<{ morphTo(nodes: unknown[]): void } | null>(null)
  const nameRef = useRef<IconName>(name)

  useLayoutEffect(() => {
    const svg = ref.current
    if (!svg) return
    try {
      const path = document.createElementNS(NS, 'path')
      const inst = createMorph(path, ICONS[name], { reducedMotion: 'user', strokeWidth: 1.8 })
      svg.replaceChildren(path)
      instRef.current = inst
    } catch {
      instRef.current = null
      staticNodes(svg, ICONS[name])
    }
    nameRef.current = name
    return () => { instRef.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (nameRef.current === name) return
    nameRef.current = name
    try {
      if (instRef.current) instRef.current.morphTo(ICONS[name])
      else if (ref.current) staticNodes(ref.current, ICONS[name])
    } catch {
      if (ref.current) staticNodes(ref.current, ICONS[name])
    }
  }, [name])

  return (
    <svg
      ref={ref}
      data-icon={name}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...rest}
    />
  )
}
