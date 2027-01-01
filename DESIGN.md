---
version: alpha
name: 南苑银杏 Ginkgo
description: 南模全校账号中心与社区。以南模红为主、银杏金为辅的档案式排版，白底细边框，克制而不趋同于任何现成产品。

colors:
  primary: "#c0272f"
  primary-dark: "#a31f27"
  primary-soft: "#fdf0f1"
  primary-line: "#f4d3d6"
  accent: "#8f6a1e"
  accent-soft: "#faf5e8"
  accent-line: "#ecdfbd"
  ink: "#1f2430"
  muted: "#666e7d"
  faint: "#9aa1af"
  line: "#e7e9ee"
  line-strong: "#d8dbe2"
  line-soft: "#f0f1f5"
  background: "#f6f7f9"
  panel: "#ffffff"
  soft: "#f5f6f8"
  success: "#2fae62"
  success-soft: "#e4f6ec"
  success-ink: "#1a7f37"
  warning-soft: "#fff7e6"
  warning-ink: "#9a5c00"
  on-primary: "#ffffff"

typography:
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: 14px
    lineHeight: 1.6
  h1:
    fontSize: 23px
    fontWeight: 700
    letterSpacing: -0.3px
  h2:
    fontSize: 15px
    fontWeight: 700
    letterSpacing: -0.1px
  stat-value:
    fontSize: 32px
    fontWeight: 700
    letterSpacing: -1px
    lineHeight: 1.2
  label:
    fontSize: 12px
    fontWeight: 500

rounded:
  sm: 6px
  md: 10px
  lg: 14px
  full: 999px

spacing:
  xs: 4px
  sm: 8px
  md: 14px
  lg: 20px
  xl: 32px

components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.sm}"
  button-primary-hover:
    backgroundColor: "{colors.primary-dark}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.sm}"
  button-ghost:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
  nav-active:
    backgroundColor: "{colors.primary-soft}"
    textColor: "{colors.primary}"
  hint-text:
    textColor: "{colors.muted}"
    typography: "{typography.label}"
  card:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
  tag:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.muted}"
    rounded: "{rounded.full}"
  tag-online:
    backgroundColor: "{colors.success-soft}"
    textColor: "{colors.success-ink}"
    rounded: "{rounded.full}"
  tag-warn:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.warning-ink}"
    rounded: "{rounded.full}"
  badge-accent:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
    rounded: "{rounded.full}"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.panel}"
    rounded: "{rounded.md}"
---

# 南苑银杏 Ginkgo — 设计规范

## Overview

南苑银杏是南模（上海南洋模范中学）的全校账号中心与社区，界面要像一份**档案**：安静、整洁、有秩序，而不是一个营销页或一个 SaaS 控制台。

气质基调：**校刊感**。白底、细边框、少量南模红做主色、银杏金做点缀。信息密度可以偏高，但视觉噪音必须低。整体克制——不做大面积色块、不做渐变彩带、不做玻璃拟态、不使用 emoji。动效一律轻（0.18s 缓动），可有可无的动画直接删掉。

参照物：纸质校刊的排版、档案卡片的边框感。反面参照：紫色渐变 SaaS 落地页、圆角卡片套圆角卡片的"AI 生成风"。

## Colors

调色围绕三个角色：**南模红（primary）**、**银杏金（accent）**、**墨色系（ink/muted/line）**（完整令牌见文首 YAML）。

- `primary #c0272f` 南模红：主按钮、当前导航、关键数字、破坏性确认；`primary-dark` 用于 hover 与 banner 渐变深端
- `primary-soft #fdf0f1` 浅红底：导航激活底色、标签底
- `accent #8f6a1e` 银杏金：点缀（等级、徽标），面积必须小（深色主题为 `#d9ad57`）
- `ink #1f2430` 正文与标题；`muted` 次要说明；`faint` 占位、禁用
- `line #e7e9ee` 常规分隔线与卡片边框；`background #f6f7f9` 页面底；`panel #ffffff` 卡片底

用法规则：
- 红是**行动色**，不是装饰色。一屏里红只应该出现在用户要点击或要注意的地方。
- 金只做小面积点缀（等级条、徽标边），永远不和红在同一元素上争抢。
- 语义状态用绿色 `#2fae62`（成功/在线）与警示 `#b26a00`（警告），不用红绿之外的高饱和色。
- 红底上的文字必须用白 `--on-red` 加轻微投影，深色字压深红底禁止。

深色模式沿用同一套变量名整体翻转（primary 变 `#e05b63`，panel 变 `#1d2129`），组件层不写死颜色值，一律引用变量。

## Typography

系统字体栈，不引入外部字体。正文 14px 是基准，整体密度偏高但不拥挤。

- 页面标题 23px / 700，轻微负字距。
- 卡片标题 15px / 700，不做大标题堆叠。
- 正文 14px，次要说明 12px。
- 大数字（统计卡）32px / 700，字距 -1px。
- 禁止细字重（200/300）大字号排版的"杂志风"。

## Layout

- 内容宽度约 1100px 居中，两侧留白随视口伸缩。
- 页面结构：页头（标题 + 主操作）→ 卡片分节。每个卡片只讲一件事。
- 表单：label 在上、控件在下，必填用控件自带校验，错误就地提示。
- 移动端（≤ 720px）：卡片全宽、导航折叠、操作按钮加大触点。

## Elevation & Depth

层级靠**边框 + 极轻阴影**表达，不靠大阴影：

```yaml
shadow: "0 1px 2px rgba(16,24,40,.03), 0 1px 3px rgba(16,24,40,.04)"
shadow-md: "0 4px 12px rgba(16,24,40,.06), 0 2px 4px rgba(16,24,40,.04)"
shadow-lg: "0 20px 50px rgba(16,24,40,.18)"  # 仅弹窗遮罩层使用
```

卡片：1px `--line` 边框 + `--shadow`。弹窗：遮罩 `rgba(20,24,34,.42)` + `--shadow-lg`。

## Shapes

圆角令牌：按钮/输入框/标签 `sm 6px`，卡片/面板 `md 10px`，弹窗 `lg 14px`，头像与状态点 `full 999px`。圆角统一，禁止嵌套异形圆角（卡片内再套一个圆角差异很大的元素）。

## Components

- **按钮**：主按钮红底白字，次要按钮白底细边框，危险操作（不可逆）用红色确认弹窗二次确认，且写明后果与下一步。按钮提交中进入 busy 态：转圈图标 + 锁定点击 + 恢复原文案。
- **弹窗**：统一走公共 `openModal`——Esc 关闭、点遮罩关闭、焦点圈定、autofocus。禁止每页自制弹窗样式。
- **空态**：统一 `.empty-box` 虚线卡——一句话说明为什么空 + 一个行动按钮。禁止只有一行灰字。
- **失败态**：统一 `.error-box` 红边卡——中文说明原因（`friendlyError` 映射）+ 重试按钮。禁止把浏览器原始报错（Failed to fetch）直接给用户。
- **标签 tag**：小圆角胶囊，状态用绿/灰，连击与计数为空时隐藏而不是留空胶囊。
- **反馈**：操作成功用底部 toast，简短一句话；不弹alert。
- **图标**：全站唯一来源是 `app.js` 的 `ICONS` 表（IconNode 数组，与 morphicons 同构）。生成图标一律用 `Ginkgo.icon(name)`，不手写内联 `<svg>`；新增图标先改 `ICONS` 表。图标不要加 `fill`（默认 stroke 体系）。
- **形变**：静态图标由 `hydrateIcons()` 自动接管为 morphicons 实例。只有**用户操作引发状态切换**时才调 `Ginkgo.morphIcon(el, 目标名)` 形变（主题 sun/moon、通知铃铛未读/已读、签到 zap/check、密码 eye/eyeOff），不做常驻装饰动画；`reducedMotion: 'user'` 跟随系统减少动态偏好，加载失败保持静态图标不报错。

## Do's and Don'ts

Do：
- 新页面上线前跑一遍双主题 × 1280px/375px 检查溢出与点击目标
- 文案说人话：按钮写「提交申请」不写「确认操作」；错误写原因和下一步
- 长文本容器一律 `overflow-wrap: anywhere`，防撑破
- 键盘可直达：`:focus-visible` 红色描边全站统一

Don't：
- 禁止 emoji 进任何界面与文案
- 禁止绕开 `ICONS` 表与 `Ginkgo.icon()` 手写散落 SVG 图标
- 禁止把形变动画当装饰常驻播放、或给形变图标加 `fill`
- 禁止紫色/蓝紫渐变、玻璃拟态、大面积毛玻璃
- 禁止把技术路径（如 /uploads/）暴露给普通用户
- 禁止不可逆操作不做确认、提交不做防重复
- 禁止骨架屏与真实内容结构不一致导致替换时跳动
