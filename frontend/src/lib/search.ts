import MiniSearch from 'minisearch'
import type { Me } from './auth'

// 浏览器原生中文分词（Baseline 2024，0 KB）；不支持时退回逐字 + 二元组。
const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl
  ? new Intl.Segmenter('zh-CN', { granularity: 'word' })
  : null

const HAN = /\p{Script=Han}/u
const SPLIT = /[\s\p{P}\p{S}]+/u

/** 把一段文本切成索引词：中文词 + 连续汉字串的二元组 + 拉丁词 */
export function tokenize(text: string): string[] {
  const out: string[] = []
  const add = (s: string) => {
    const t = s.toLowerCase()
    if (t) out.push(t)
  }
  for (const part of text.split(SPLIT)) {
    if (!part) continue
    const chars = Array.from(part)
    const hanRuns: string[] = []
    let run = ''
    for (const ch of chars) {
      if (HAN.test(ch)) run += ch
      else if (run) { hanRuns.push(run); run = '' }
    }
    if (run) hanRuns.push(run)

    if (segmenter) {
      for (const seg of segmenter.segment(part)) {
        if (seg.isWordLike) add(seg.segment)
      }
    } else {
      // 老浏览器兜底：非汉字整段作为一个词
      let buf = ''
      for (const ch of chars) {
        if (HAN.test(ch)) { if (buf) { add(buf); buf = '' } }
        else buf += ch
      }
      if (buf) add(buf)
    }
    // 二元组保证「物理竞赛」能命中，也支持任意子串片段
    for (const r of hanRuns) {
      const rc = Array.from(r)
      for (let i = 0; i + 1 < rc.length; i++) add(rc[i] + rc[i + 1])
    }
  }
  return out
}

/** 查询展示词（用于高亮与分词提示）：中文按原生分词取 ≥2 字词，数字/英文保留整段 */
export function queryWords(q: string): string[] {
  const words: string[] = []
  for (const part of q.split(SPLIT)) {
    if (!part) continue
    if (/\d/.test(part) || !Array.from(part).some(c => HAN.test(c))) {
      words.push(part)
    } else if (segmenter) {
      const segs = [...segmenter.segment(part)]
        .filter(s => s.isWordLike && Array.from(s.segment).length >= 2)
        .map(s => s.segment)
      words.push(...(segs.length ? segs : [part]))
    } else {
      words.push(part)
    }
  }
  return [...new Set(words.map(w => w.toLowerCase()))]
}

/** 按命中词把原文切成高亮片段，保留原大小写与顺序 */
export function highlightParts(text: string, words: string[]): { text: string; hit: boolean }[] {
  if (!text || !words.length) return [{ text, hit: false }]
  const lower = text.toLowerCase()
  const ranges: [number, number][] = []
  for (const w of words) {
    if (!w) continue
    let from = 0
    for (;;) {
      const at = lower.indexOf(w, from)
      if (at < 0) break
      ranges.push([at, at + w.length])
      from = at + w.length
    }
  }
  if (!ranges.length) return [{ text, hit: false }]
  ranges.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const r of ranges) {
    const last = merged[merged.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else merged.push([...r])
  }
  const parts: { text: string; hit: boolean }[] = []
  let cursor = 0
  for (const [s, e] of merged) {
    if (s > cursor) parts.push({ text: text.slice(cursor, s), hit: false })
    parts.push({ text: text.slice(s, e), hit: true })
    cursor = e
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), hit: false })
  return parts
}

/** 用户广场本地分词索引：一次拉取目录后即时搜索、按相关度排序、无网络抖动 */
export class UserSearch {
  private index: MiniSearch<Me>

  constructor(users: Me[], admin = false) {
    this.index = new MiniSearch<Me>({
      fields: admin
        ? ['nickname', 'username', 'handle', 'signature', 'gradYear', 'className', 'campus', 'realName', 'studentNo']
        : ['nickname', 'username', 'handle', 'signature', 'gradYear', 'className', 'campus'],
      idField: 'id',
      tokenize,
      processTerm: (t) => t.toLowerCase(),
      searchOptions: {
        prefix: true,
        combineWith: 'AND',
        fuzzy: (term) => /^[a-z0-9]{3,}$/.test(term) ? 0.2 : 0,
        boost: {
          nickname: 5, handle: 4, username: 4, realName: 4, studentNo: 4,
          signature: 1.2, className: 1, gradYear: 1, campus: 1,
        },
      },
    })
    this.index.addAll(users)
  }

  /** 返回按相关度排好的 id 列表；空查询返回 null 表示沿用默认排序 */
  search(q: string): string[] | null {
    const words = queryWords(q)
    if (!words.length) return null
    const hits = this.index.search(q, { combineWith: 'AND' })
    return hits.map(h => String(h.id))
  }
}
