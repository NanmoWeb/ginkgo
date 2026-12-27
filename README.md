# 南苑银杏 / Ginkgo

南洋模范中学学生自营网站的账号与个人资料中心。从零原创重做，替代旧南模通项目。

- **技术栈**：Go 标准库 `net/http`，零外部依赖，JSON 文件持久化
- **风格**：克制工具风——白底、细边框、南模红 `#a8232c`
- **域名**：`nymf.top`（规划）
- **SSO**：方案 A——作为 OAuth 2.0 客户端对接 Java `nm-account`，详见 [SSO接入说明.md](./SSO接入说明.md)

## 快速开始

```bash
cd /workspace/ginkgo
go run ./cmd/server
# 默认监听 :8080，可用 -addr 或 PORT 环境变量覆盖
# 数据目录默认 ./data，静态目录默认 ./web
```

打开 <http://localhost:8080/>。

演示账号（首次启动自动写入 `data/users.json`）：

| 用户名 | 密码 | 角色 |
|---|---|---|
| admin | admin123 | 管理员 |
| linyu | 123456 | 用户 |

## 目录结构

```
ginkgo/
├── go.mod                    # module ginkgo，无依赖
├── cmd/server/main.go        # 入口，默认 :8080
├── internal/
│   ├── api/api.go            # 核心路由（认证/资料/头像/用户/看板/通知）
│   ├── api/sso.go            # OAuth 2.0 客户端 + 内置 mock IdP
│   ├── auth/auth.go          # PBKDF2-HMAC-SHA256 密码哈希、会话管理
│   ├── model/model.go        # User / PublicUser / Notice
│   └── store/store.go        # JSON 持久化与演示用户
├── web/                      # 9 个页面 + assets
│   ├── index.html dashboard.html users.html profile.html
│   ├── settings.html login.html register.html admin.html files.html
│   └── assets/app.css app.js
├── data/                     # 运行时生成 users.json / notices.json / uploads/
├── README.md
└── SSO接入说明.md
```

## 功能

### 账号
注册、登录、登出、当前用户。会话用 HttpOnly Cookie 承载，密码用 PBKDF2-HMAC-SHA256（12 万次迭代）加盐存储。

### 个性化（入口 `settings.html`）

| 项目 | 规则 |
|---|---|
| 头像 | PNG/JPG/GIF/WebP，≤10MB，文件头嗅探防伪装；可移除恢复默认色块 |
| 昵称 | 1–20 字符，不能为空 |
| @handle | ≤30 字符，全局唯一，可留空 |
| 个性签名 | ≤80 字符 |
| 个人主页背景图 | PNG/JPG/GIF/WebP，≤10MB；展示在个人页顶部横幅，可移除恢复默认渐变 |

改完头像/昵称后，顶栏、个人页、用户广场同步更新。

**只读**：用户名、真实姓名、毕业届、班级、分校（注册时填）。如需变更，在设置页提交申请（`POST /api/change-requests`），管理员审核通过后自动应用。
**账号安全**：修改密码（`PUT /api/password`，校验原密码 + 新密码 ≥6 位）；SSO 账号由统一登录托管，不设本地密码。
**系统维护**：等级/经验/在线状态。

### 站内
仪表盘（用户数/在线数/最近加入/通知）、用户广场、个人页、管理员页、文件页。

## API 一览

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/register` | 注册 |
| POST | `/api/login` | 登录 |
| POST | `/api/logout` | 登出 |
| GET | `/api/me` | 当前用户 |
| PUT | `/api/profile` | 改资料（nickname/signature/handle） |
| PUT | `/api/password` | 修改密码（oldPassword/newPassword） |
| POST | `/api/avatar` | 上传头像（multipart，字段 `avatar`） |
| DELETE | `/api/avatar` | 移除头像 |
| POST | `/api/banner` | 上传背景图（multipart，字段 `banner`） |
| DELETE | `/api/banner` | 移除背景图 |
| POST | `/api/change-requests` | 提交只读字段修改申请 |
| GET | `/api/change-requests` | 查看自己的申请 |
| GET | `/api/admin/change-requests` | 管理员查看全部申请 |
| POST | `/api/admin/change-requests/review` | 管理员审核（approve/reject） |
| GET | `/api/users` | 用户列表 |
| GET | `/api/dashboard` | 仪表盘数据 |
| GET | `/api/notices` | 通知列表 |
| GET | `/api/sso/config` | SSO 配置（前端据此显示登录按钮） |
| GET | `/api/sso/start` | 发起 OAuth 授权 |
| GET | `/api/sso/callback` | OAuth 回调 |

响应统一为 `{ "ok": bool, "data": ..., "error": "..." }`。

## 配置

| 环境变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | 8080 | 监听端口（未显式传 `-addr` 时生效） |
| `GINKGO_SSO_ENABLED` | false | 是否启用 SSO 登录按钮 |
| `GINKGO_SSO_MOCK` | false | 是否用内置 mock IdP（本地验证用） |
| `GINKGO_SSO_ISSUER` | https://user.nmkangaroo.top | IdP 地址 |
| `GINKGO_SSO_CLIENT_ID` | ginkgo | OAuth 客户端 ID |
| `GINKGO_SSO_CLIENT_SECRET` | 空 | OAuth 客户端密钥 |
| `GINKGO_SSO_REDIRECT_URL` | http://localhost:8080/api/sso/callback | 回调地址 |
| `GINKGO_SSO_SCOPE` | profile | 申请的作用域 |
| `GINKGO_ENV` | dev | 设为 `production` 启用安全模式：不写演示账号、Cookie 带 Secure、拒绝演示弱口令 |
| `GINKGO_ADMIN_PASSWORD` | 空 | 生产模式必填（≥12 位），用于首次创建管理员账号 |
| `GINKGO_SEED_PASSWORD` | 空 | 覆盖演示账号的默认口令，本地联调时可设 |
| `GINKGO_SECURE_COOKIES` | false | 显式让会话 Cookie 带 `Secure`（需 HTTPS，否则登录会失效） |
| `GINKGO_COOKIE_DOMAIN` | 空 | 会话 Cookie 域，设为 `.nymf.top` 可让主域与 `ticket.nymf.top` 等子域共享登录态；留空则该主机专用 |

> 为接入 NanmoWeb 三个私有库预留的端点路径、字段映射等更多配置项，见 [SSO接入说明.md](./SSO接入说明.md) 的「全部配置项」与「接入三个私有库的预留设计」两节。

## 验证

```bash
go build ./...
go vet ./...
```
