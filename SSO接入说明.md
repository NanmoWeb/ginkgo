# Ginkgo SSO 接入说明

## 方案

采用**方案 A**：Ginkgo 作为 OAuth 2.0 授权码客户端，对接 Java `nm-account`（部署于 `user.nmkangaroo.top`）。三个 Java 插件仓库（`nm-account`、`nm-account-plugins`、`halo-plugin-oauth-register`）**均不修改**。

## 端到端流程

```
用户点登录页「nm-account 统一登录」
   ↓ GET /api/sso/start（生成 state 写入 Cookie，302 跳转）
user.nmkangaroo.top/oauth/authorize?client_id=...&redirect_uri=...&state=...
   ↓ 用户在 IdP 授权，302 回跳
/api/sso/callback?code=...&state=...
   ↓ 校验 state → 用 code 换 token → 拉 userinfo
查/建本地 Ginkgo 用户 → 建会话 → 302 /dashboard.html
```

## 在 nm-account 侧配置

在 IdP 注册一个 OAuth 客户端：

- **Client ID**：`ginkgo`（或用 `GINKGO_SSO_CLIENT_ID` 覆盖）
- **Client Secret**：生成一个，填到 Ginkgo 的 `GINKGO_SSO_CLIENT_SECRET`
- **Redirect URI**：`https://nymf.top/api/sso/callback`（生产）/ `http://localhost:8080/api/sso/callback`（本地）
- **Scope**：`profile`

IdP 需提供三个端点（相对 `GINKGO_SSO_ISSUER`）。**路径均可配置**，以适配 nm-account 实际的 OAuth 路由：

| 默认端点 | 配置变量 | 方法 | 说明 |
|---|---|---|---|
| `/oauth/authorize` | `GINKGO_SSO_AUTH_PATH` | GET | 授权页，参数 `response_type=code`、`client_id`、`redirect_uri`、`scope`、`state` |
| `/oauth/token` | `GINKGO_SSO_TOKEN_PATH` | POST | 表单参数 `grant_type=authorization_code`、`code`、`redirect_uri`、`client_id`、`client_secret`；返回 `{ "access_token": "..." }` |
| `/oauth/userinfo` | `GINKGO_SSO_USERINFO_PATH` | GET | Header `Authorization: Bearer <token>`（或 query `access_token`，见 `GINKGO_SSO_TOKEN_IN_QUERY`）；返回用户 JSON |

userinfo 的字段名不一定叫 `username`/`nickname`，可通过 `GINKGO_SSO_CLAIM_*` 映射（见下表），以便直接对接 `nm_user` 表返回的字段。

## 在 Ginkgo 侧配置

```bash
export GINKGO_SSO_ENABLED=true
export GINKGO_SSO_ISSUER=https://user.nmkangaroo.top
export GINKGO_SSO_CLIENT_ID=ginkgo
export GINKGO_SSO_CLIENT_SECRET=你的密钥
export GINKGO_SSO_REDIRECT_URL=https://nymf.top/api/sso/callback
go run ./cmd/server
```

前端登录页会自动请求 `/api/sso/config`，仅当 `enabled=true` 时显示 SSO 按钮。

## 本地全流程验证（mock IdP）

无需 Java 服务，用内置 mock IdP 即可跑通整条链路：

```bash
GINKGO_SSO_ENABLED=true GINKGO_SSO_MOCK=true go run ./cmd/server
```

然后浏览器访问 <http://localhost:8080/login.html>，会看到「nm-account 统一登录」按钮。点击后链路：

1. `/api/sso/start` → 302 到 `/api/sso/mock/authorize?state=...`
2. mock authorize → 302 回 `/api/sso/callback?code=mock-code&state=...`
3. callback 校验 state → mock 换 token、拉 userinfo（固定用户 `ssouser`）
4. 创建本地账号 → 建会话 → 302 到 `/dashboard.html`

用 curl 验证：

```bash
# 配置
curl -s http://localhost:8080/api/sso/config

# 查看 302 链路（state 记下来，回调时带上 Cookie 里的 ginkgo_sso_state）
curl -si http://localhost:8080/api/sso/start | grep -i '^set-cookie\|^location'
```

## 实现要点

- `state` 用 `crypto/rand` 生成，写入 HttpOnly Cookie（10 分钟有效），回调时严格比对，防 CSRF。
- 本地账号以 `username` 与 IdP 对齐；首次 SSO 登录自动建档，密码哈希用 `!sso:` 前缀标记（无法通过密码登录，也不提示改密）。
- 会话统一走 `ginkgo_session` Cookie，SSO 与本地登录共用。

## 全部配置项（含三库接入预留）

| 环境变量 | 默认值 | 说明 |
|---|---|---|
| `GINKGO_SSO_ENABLED` | false | 是否启用 SSO 登录 |
| `GINKGO_SSO_MOCK` | false | 是否用内置 mock IdP |
| `GINKGO_SSO_PROVIDER` | nm-account | 登录按钮上的提供者名称 |
| `GINKGO_SSO_ISSUER` | https://user.nmkangaroo.top | IdP 根地址 |
| `GINKGO_SSO_CLIENT_ID` | ginkgo | OAuth 客户端 ID |
| `GINKGO_SSO_CLIENT_SECRET` | 空 | OAuth 客户端密钥 |
| `GINKGO_SSO_REDIRECT_URL` | http://localhost:8080/api/sso/callback | 回调地址 |
| `GINKGO_SSO_SCOPE` | profile | 申请的作用域 |
| `GINKGO_SSO_AUTH_PATH` | /oauth/authorize | 授权端点路径 |
| `GINKGO_SSO_TOKEN_PATH` | /oauth/token | 令牌端点路径 |
| `GINKGO_SSO_USERINFO_PATH` | /oauth/userinfo | 用户信息端点路径 |
| `GINKGO_SSO_TOKEN_IN_QUERY` | false | token 放 query 而非 Bearer 头 |
| `GINKGO_SSO_CLAIM_USERNAME` | username | userinfo 中用户名字段 |
| `GINKGO_SSO_CLAIM_NICKNAME` | nickname | userinfo 中昵称字段 |
| `GINKGO_SSO_CLAIM_REALNAME` | real_name | userinfo 中真实姓名 field（已按 nm_user 对齐） |
| `GINKGO_SSO_CLAIM_SUB` | sub | userinfo 中唯一标识字段 |

## 接入 NanmoWeb 三个私有库（已按真实代码核对）

三个库已克隆到 `/workspace/nanmo-repos/`，以下信息来自源码核对（非推测）；Ginkgo 侧的默认值已同步对齐，目标是"零代码改动、只填配置"。

| 仓库 | 角色 | 与 Ginkgo 的关系 |
|---|---|---|
| `nm-account` | Java 17 / Spring Boot 3.5.16 账号站 + OAuth2 授权服务器，库 `nm_account`，表 `nm_user` + `nm_class_roster` | **IdP**：Ginkgo 通过授权码接入，读 userinfo |
| `nm-account-plugins` | 插件集合（`sdk` 契约 + `oauth` 1.2.0 + `register` 1.8.0 + `captcha` 2.0.0） | OAuth 端点的**真实实现**在这里；如要在账号站侧加 Ginkgo 能力，在此扩展 |
| `halo-plugin-oauth-register` | Halo（Gradle）的 OAuth 注册门禁插件 | 参考其 OAuth 客户端写法与回调处理，核对字段映射 |

**源码核对到的真实契约**（`nm-account-plugins/oauth/.../OAuthPlugin.java`）：

- 端点：`GET /oauth/authorize`、`POST /oauth/token`、`GET /oauth/userinfo`（与 Ginkgo 默认值一致，无需改）。
- userinfo 返回字段：`sub`（=用户 id）、`id`、`username`、`email`、`real_name`。**没有 `nickname` 字段**，Ginkgo 会用 `username` 兜底昵称；`real_name` 是下划线，已设为 `GINKGO_SSO_CLAIM_REALNAME` 默认值。
- token 端点：机密客户端用 **client_secret_post**（表单带 `client_secret`），与 Ginkgo 的 `PostForm` 一致；插件另支持 PKCE（`public` 客户端强制），Ginkgo 作为机密客户端无需处理。
- scope 支持：`openid` / `profile` / `email` / `read`（默认 `profile` 可用）。
- 还提供 OIDC 发现文档 `/.well-known/openid-configuration` 与 JWKS，如后续要验 `id_token` 可接入。

**接入步骤：**

1. 在 `nm-account` 管理后台注册 OAuth 客户端：`client_id=ginkgo`、`client_type=confidential`、redirect_uri=`https://nymf.top/api/sso/callback`（多回调逗号分隔、精确匹配），记录生成的 client_secret。
2. 填配置（大部分已是默认值，显式写出便于核对）：
   ```bash
   export GINKGO_SSO_ENABLED=true
   export GINKGO_SSO_ISSUER=https://user.nmkangaroo.top
   export GINKGO_SSO_CLIENT_ID=ginkgo
   export GINKGO_SSO_CLIENT_SECRET=...
   export GINKGO_SSO_AUTH_PATH=/oauth/authorize
   export GINKGO_SSO_TOKEN_PATH=/oauth/token
   export GINKGO_SSO_USERINFO_PATH=/oauth/userinfo
   export GINKGO_SSO_CLAIM_USERNAME=username
   export GINKGO_SSO_CLAIM_REALNAME=real_name
   ```
3. 先 `GINKGO_SSO_MOCK=true` 跑通前端链路，再切真实 IdP 联调。
4. 如需把毕业届/班级/分校从 IdP 的 `nm_class_roster` 同步过来，需扩展 `ssoCallback` 的建档逻辑（当前不自动覆盖，保留注册时值）。

**字段映射到本地 User**：`username`→Username（唯一键）、`sub`→外部身份标识、`real_name`→RealName；昵称缺省用 username。三级/班级/分校保留注册时值。

## 与部署现状的待确认项

`106.14.251.88` 的 443 默认站点当前是五子棋编排站（Express），与 `DEPLOY.md` 记录不符；`nmkangaroo.top` / `user.nmkangaroo.top` 解析到 Cloudflare，源站被 CDN 遮挡。恢复服务器访问后需先确认 nginx 虚拟主机路由，再决定 Ginkgo 与 nm-account 的域名/路径分工。此部分需服务器凭据（VNC / 1Panel / 可用 SSH 密钥）才能推进。
