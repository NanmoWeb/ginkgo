// 只导出真正用到的两个能力：数字补间（animate）与两段编排（createTimeline）。
// 用子路径导入，避免把 draggable / svg / text / waapi 等整包拖进 chunk。
export { animate } from 'animejs/animation'
export { createTimeline } from 'animejs/timeline'
