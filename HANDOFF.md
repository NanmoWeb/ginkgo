# Ginkgo 项目交接说明（给接手的 AI）

## 一句话现状
Go 账号中心，按交接文档**从零重建**（原沙箱是空的），代码完整、可编译、已通过冒烟测试；目前**卡在服务器部署**——目标服务器 SSH 登录被锁死，暂时进不去。

## 技术栈
Go 1.21 + 标准库 `net/http`，**零外部依赖**；JSON 文件持久化；PBKDF2-HMAC-SHA256 加盐密码哈希；HttpOnly Cookie 会话。

## 运行
```bash
cd ginkgo && go run ./cmd/server
# 默认 http://localhost:8080
# 可用 -addr / -data / -web 覆盖；data/ 目录运行时自动生成，当前为空
```

演示账号：`admin/admin123`、`linyu/123456`
业务账号（seed 里已建）：

| 用户名 | 学号 | 真实姓名 | 角色 | 密码 |
|---|---|---|---|---|
| `20290766` | 20290766 | 王俊琦 | user | `123456` |
| `20290780` | 20290780 | 赵毓诚 | user | `123456` |
| `nanyuan_official` | — | 南苑银杏官方 | user（handle `nanyuan_official`） | `123456` |

## 目录结构
- `cmd/server/main.go` — 入口、路由注册、静态服务
- `internal/model/model.go` — User / PublicUser / Notice / ChangeRequest / Ticket / TicketReply 模型与白名单
- `internal/auth/auth.go` — PBKDF2 哈希、会话签发与校验
- `internal/store/store.go` — JSON 持久化、seed、资料/密码/头像/横幅/申请审核的写方法
- `internal/api/api.go` — 认证、资料、头像、背景图、改密、申请审核、用户/看板/通知、工单
- `internal/api/sso.go` — OAuth2 授权码客户端（可配置端点/字段映射）+ 内置 mock IdP
- `web/` — 11 个页面 + `assets/app.css` / `tailwind.css`（编译产物）/ `app.js`；`tailwind.config.js` + `assets/tailwind.input.css` 只用于编译 Ant Design 风格骨架屏工具类（关闭 preflight，不冲击现有样式），重编译命令见 `tailwind.config.js` 顶部；现代简约风（浅灰底、白卡、阴影层次），南模红提亮为 `#c0272f`；顶栏导航带内联 SVG 图标（零依赖），首页有 hero 门面；`≤760px` 移动端切底部导航栏 + 单列卡片响应式布局，适配 iPhone 底部安全区；首页首次访问有一次约 5 秒的「写字」过场（用 `assets/intro-maoti.js` 的毛体字形逐字挥毫写出「南苑银杏」，接红线、「Ginkgo」与南模红纯色转圈；退场时遮罩整层化开，顶栏、hero、卡片依次上浮接棒；`localStorage` 记 `ginkgo_intro_seen`，`?intro=1` 可重看，支持点击跳过与 `prefers-reduced-motion`）
- `README.md`、`SSO接入说明.md` — 运行与对接文档

## 已完成功能
- 注册/登录/登出、会话、`/api/me`
- 资料修改（白名单 nickname/signature/handle）、头像上传、个人主页背景图上传
- 修改密码（校验原密码 + 新密码 ≥6 位）
- 只读字段（真实姓名/毕业届/班级/分校/**学号**）的申请-审核流程，管理员通过后写回用户
- 用户列表、看板、广播通知（管理员可在管理页发布站内公告，最新排最前）
- SSO OAuth2 客户端 + mock IdP，可本地跑通全流程
- 前端 10 页，改头像/昵称后顶栏、个人页、用户广场同步
- **在线状态**：`LastSeen` + 心跳 + 2 分钟窗口判定，看板在线具体到人；心跳写盘节流（60 秒一次），前端 `visibilitychange` 切回前台补心跳
- **等级成长**：Lv1 起步、封顶 Lv100，每级 40 XP（满级 3960，连续签到约 36 天到顶）；等级由 XP 统一派生，不单独存字段；签到每日 +40、连续额外 +10/天封顶 7 天、首填资料各 +20、资料申请通过 +50；个人页/看板显示等级进度条
- **个人通知**：审核结果推给本人（区别于全局广播通知），顶栏未读角标，`/notifications` 查看/标已读
- **用户广场筛选**：按届/班级/分校/在线筛，按昵称/用户名/handle/签名搜（真实姓名、学号仅管理员可搜）；筛选项走 `/api/facets`
- **持久化**：各 json 均原子写（临时文件 + rename），会话持久化且重启保活
- **经验流水**：签到/首填资料/审核通过记入 `xp_logs.json`，`/api/xp-log` 取最近 30 条，仪表盘「最近记录」展示
- **登录设备管理**：会话存 UA 解析的设备、IP、登录时间；`/api/sessions` 列出并可按公开 ID 踢下线（不能踢当前设备），仪表盘「登录记录」展示
- **头像下拉菜单**：顶栏右侧头像点开收拢个人页/设置/通知/文件/管理/退出，替代平铺退出按钮
- **用户广场分页**：`/api/users` 支持 `page/size`，返回 `list/total/page/size/pages`，前端每页 12 条带翻页控件；另支持 `id` 精确直取，个人页看他人不受分页上限影响，脱敏规则照旧
- **校徽**：左上角及登录/注册页品牌标识换成南模校徽矢量图 `web/assets/nanmo-crest.svg`（南模红 `#c0272f`）
- **独立工单站 `ticket.nymf.top`**：页面 `/ticket` 是独立站点外观（自带页头、未登录引导卡片），不套 Ginkgo 顶栏；后端仍共用 Ginkgo 的 `:8088`，靠 `GINKGO_COOKIE_DOMAIN=.nymf.top` 让 `nymf.top` 与 `ticket.nymf.top` 共享登录态，无需二次登录；`/login?next=/ticket` 登录后回跳（仅允许站内单斜杠路径）。分类：问题反馈/功能建议/账号申诉/举报/其他；状态 `open/closed/locked`（锁定后仅管理员可回复和改状态）；搜索（标题/内容/编号/回复）+ 分类/状态筛选 + 分页（每页 12 条）；系统事件时间线（创建/关闭/重开/锁定/解锁）；列表双列大圆角小卡片（hover 轻抬），点卡片弹详情弹窗，新建工单也走弹窗，移动端弹窗贴底、ESC/点遮罩关闭；管理员可切「我的/全部」并锁定解锁。新建工单通知管理员、管理员回复或改状态通知提交人（个人通知 `kind=ticket`）；提交限流每人每小时 10 条，内容 5–1000 字符；头像下拉菜单与管理员页有入口。上线需在 DNS 加 `ticket.nymf.top` A 记录指向 `47.239.28.46`、certbot 扩证书、OpenResty 加 `server_name ticket.nymf.top` 反代到 `:8088`
- **加载态**：全部异步页面用 Ant Design 结构化骨架屏（头像圆 + 标题 + 段落灰块，柔和扫光激活），灰块与扫光由 Tailwind 编译的 `tailwind.css` 提供，布局容器在 `app.css`，`app.js` 暴露 `skeletonHTML(kind, n)`（`profile/stats/cards/list/row/people/blocks/table` 与默认行模式）；`.spinner` 南模红细圆环保留给按钮等操作态；首页 5 秒毛体开场不动
- **Clean URL**：全站页面地址不带 `.html`（`/dashboard`、`/users` 等），后端 `cleanPageServer`（`cmd/server/main.go`）把无扩展名路径映射到 `web/<name>.html`，旧 `/xxx.html` 地址 301 到干净地址（保留 query），`/index.html` 跳 `/`；前端所有链接、跳转与 `renderTopbar` 参数同步去掉后缀

## 主要 API
`POST /api/register`、`/api/login`、`/api/logout`、`/api/ping`、`/api/checkin`；
`GET /api/me`、`/api/users`（支持 `id` 直取与 `q/grad/class/campus/online` 筛选、`page/size` 分页，返回 `list/total/page/pages`）、`/api/facets`、`/api/dashboard`、`/api/notices`（`POST` 仅管理员发广播）、`/api/xp-log`、`/api/sessions`（`DELETE /api/sessions?id=` 踢设备）；
`GET|POST /api/notifications`（个人通知，POST 标已读）；
`GET|POST /api/tickets`（`?id=` 看单条；`?all=1` 管理员看全部；`?status=&category=&q=&page=&size=` 筛选分页，返回 `{list,total,page,size}`；POST 新建）、`POST /api/tickets/reply`、`POST /api/tickets/status`（`status` 为 `open/closed/locked`）；
`PUT /api/profile`、`/api/password`；`POST|DELETE /api/avatar`、`/api/banner`；
`POST|GET /api/change-requests`；`GET /api/admin/change-requests`、`POST /api/admin/change-requests/review`；
`GET /api/sso/config`、`/api/sso/start`、`/api/sso/callback`、`/api/sso/mock/authorize`。

数据文件：`users.json`、`notices.json`、`user_notices.json`、`requests.json`、`sessions.json`、`xp_logs.json`、`tickets.json`（均在 `data/`，均原子写）。

## SSO 对接的关键事实（已按真实 Java 源码核对）
方向：**方案 A — Ginkgo 作 OAuth 客户端接 Java `nm-account`，三个 Java 库不改**。
- 端点：`/oauth/authorize`、`/oauth/token`、`/oauth/userinfo`（与 Ginkgo 默认值一致）
- userinfo 返回 `sub / id / username / email / real_name`；**`real_name` 是下划线且无 `nickname` 字段**，昵称缺省用 username 兜底
- token 端点 `client_secret_post`（表单带 secret），与 `PostForm` 一致；插件支持 PKCE（仅 public 客户端强制），Ginkgo 作机密客户端无需处理
- 全部可通过环境变量配置（`GINKGO_SSO_*`），接入时原则上只填配置不改 Go 代码

三个 Java 私有库（**只读参考，未改动**），位于同级 `../nanmo-repos/`：
- `nm-account` — Java 17 / Spring Boot 3.5.16 + PostgreSQL，账号站 + OAuth2 授权服务器（库 `nm_account`，表 `nm_user`）
- `nm-account-plugins` — SDK + oauth 1.2.0 + register 1.8.0 + captcha 2.0.0，OAuth 端点真实实现在此
- `halo-plugin-oauth-register` — Halo 的 OAuth 注册门禁插件

## 部署现状（已上线）
- **两台服务器分工**：
  - `106.14.251.88`（班级 2907 基地）：跑 `NMAccount`（真 SSO 身份源，`:6666`）+ PostgreSQL(`nm_account`) + Halo 等；ssd 是编译版 OpenSSH 10.6p2，仅公钥登录，接受 `ssh-mldsa44-ed25519` 等新算法
  - `47.239.28.46`（全校 `nymf.top`）：**Ginkgo 正式入口 `https://nymf.top`**，已彻底下线原「南模通」
- **Ginkgo 部署**：`/opt/ginkgo` 静态二进制 + `web/`，systemd 托管，跑 `127.0.0.1:8088`，数据 `/opt/ginkgo/data`；OpenResty 配置 `/usr/local/openresty/nginx/conf/nymf.conf` 把 `nymf.top` 及南模通各子域反代到 8088，保留 `panel.nymf.top`（1Panel）、`blog.nymf.top`（Halo 博客，不动）
- **真 SSO**：`nm_account.oauth_client` 注册 `ginkgo`（confidential，回调 `https://nymf.top/api/sso/callback`）；`/opt/ginkgo/env` 配 `GINKGO_SSO_ISSUER=https://user.nmkangaroo.top`、`mock=false`、`GINKGO_SECURE_COOKIES=true`。`/oauth/*` 与 `/.well-known/*` 由 106.14.251.88 的 nginx 反代到 NMAccount
- **回滚备份**：`/opt/nanmo-backups/ginkgo-takeover-*` 下有原南模通 nginx 配置、前端、`nanmo.sql`、各 `deploy-*` 容器 inspect；`deploy-*` 容器已停止并关自启但未删，可随时起回

## 待办 / 卡点
1. **账号数据**：真 SSO 走 `nm_account`，目前仅少量测试用户；正式面向全校前需导入真实名单，并设强管理员密码、开 `GINKGO_ENV=production`
2. **未做的可扩展项**：主题色 / 头像框（交接文档里列的最后一个个性化方向）
3. **安全**：用户曾把 classic PAT、服务器私钥、root 密码明文贴在对话里，部署稳定后建议轮换密钥与密码；接手者不要复用

## 验证状态
`go build ./...`、`go vet ./...`、`go test ./...` 通过；注册/登录/资料/头像/背景图/改密/申请审核/10 页面/SSO mock 全流程冒烟测试均通过。线上已发布（WorkBuddy 临时应用，复用固定链接），高亮场景验证通过。背景图曾因 `profile.html` 里 `JSON.stringify` 生成双引号塞进 `style="..."` 导致属性提前闭合、图不显示，已改用单引号包裹 url 修复。
