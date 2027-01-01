/// <reference types="vite/client" />
declare module '@/vendor/morphicons.dom.js' {
  export function createMorph(path: SVGPathElement, nodes: unknown[], opts?: { reducedMotion?: string; strokeWidth?: number }): { morphTo(nodes: unknown[]): void }
}
