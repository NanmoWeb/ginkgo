package api

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"ginkgo/internal/model"
)

// SSOClient 是一个 OAuth 2.0 授权码客户端。
// 生产环境对接 Java nm-account（user.nmkangaroo.top）；
// 设置 GINKGO_SSO_MOCK=true 时改用内置 mock IdP，便于本地全流程验证。
//
// 以下默认值已按 NanmoWeb 三个私有库的真实代码对齐（nm-account-plugins/oauth）：
//   - 端点：/oauth/authorize、/oauth/token、/oauth/userinfo（OAuthPlugin.registerRoute）
//   - userinfo 返回：sub / id / username / email / real_name（注意 real_name 是下划线）
//   - token 端点：机密客户端用 client_secret_post（表单带 client_secret），与 PostForm 一致；
//     插件还支持 PKCE（public 客户端强制），Ginkgo 作为机密客户端无需 PKCE。
//   - scope 支持 openid / profile / email / read。
//
// 这些值仍可用环境变量覆盖，便于 IdP 升级后无需改 Go 代码。
type SSOClient struct {
	Enabled       bool
	Mock          bool
	Provider      string // 展示用的提供者名称
	Issuer        string
	ClientID      string
	ClientSecret  string
	RedirectURL   string
	Scope         string
	AuthorizePath string
	TokenPath     string
	UserInfoPath  string
	TokenInQuery  bool
	Claims        ClaimMap
	http          *http.Client
}

// SSOUser 是 IdP 返回的用户信息（经 ClaimMap 映射后的统一结构）。
type SSOUser struct {
	Sub      string `json:"sub"`
	Username string `json:"username"`
	Nickname string `json:"nickname"`
	RealName string `json:"realName"`
}

// ClaimMap 定义 userinfo JSON 字段到本地账户字段的映射。
// 默认值已按 nm-account 的 userinfo 真实返回对齐：sub / username / real_name。
// 真实响应没有 nickname 字段，缺省时 SSO 回调会用 username 兜底昵称。
type ClaimMap struct {
	Username string // 默认 "username"
	Nickname string // 默认 "nickname"（nm-account 不返回，可选）
	RealName string // 默认 "real_name"（nm_user 表列名，下划线）
	Sub      string // 默认 "sub"
}

// NewSSOClient 从环境变量读取配置。
func NewSSOClient() (*SSOClient, error) {
	enabled, _ := strconv.ParseBool(getenv("GINKGO_SSO_ENABLED", "false"))
	mock, _ := strconv.ParseBool(getenv("GINKGO_SSO_MOCK", "false"))
	tokenInQuery, _ := strconv.ParseBool(getenv("GINKGO_SSO_TOKEN_IN_QUERY", "false"))
	c := &SSOClient{
		Enabled:       enabled,
		Mock:          mock,
		Provider:      getenv("GINKGO_SSO_PROVIDER", "nm-account"),
		Issuer:        strings.TrimRight(getenv("GINKGO_SSO_ISSUER", "https://user.nmkangaroo.top"), "/"),
		ClientID:      getenv("GINKGO_SSO_CLIENT_ID", "ginkgo"),
		ClientSecret:  getenv("GINKGO_SSO_CLIENT_SECRET", ""),
		RedirectURL:   getenv("GINKGO_SSO_REDIRECT_URL", "http://localhost:8080/api/sso/callback"),
		Scope:         getenv("GINKGO_SSO_SCOPE", "profile"),
		AuthorizePath: normalizePath(getenv("GINKGO_SSO_AUTH_PATH", "/oauth/authorize")),
		TokenPath:     normalizePath(getenv("GINKGO_SSO_TOKEN_PATH", "/oauth/token")),
		UserInfoPath:  normalizePath(getenv("GINKGO_SSO_USERINFO_PATH", "/oauth/userinfo")),
		TokenInQuery:  tokenInQuery,
		Claims: ClaimMap{
			Username: getenv("GINKGO_SSO_CLAIM_USERNAME", "username"),
			Nickname: getenv("GINKGO_SSO_CLAIM_NICKNAME", "nickname"),
			RealName: getenv("GINKGO_SSO_CLAIM_REALNAME", "real_name"),
			Sub:      getenv("GINKGO_SSO_CLAIM_SUB", "sub"),
		},
		http: &http.Client{Timeout: 10 * time.Second},
	}
	return c, nil
}

// normalizePath 确保路径以 / 开头，便于与 Issuer 拼接。
func normalizePath(p string) string {
	if p == "" {
		return "/"
	}
	if !strings.HasPrefix(p, "/") {
		return "/" + p
	}
	return p
}

func getenv(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

// PublicConfig 返回给前端用于决定是否显示 SSO 按钮的最小配置。
func (s *SSOClient) PublicConfig() map[string]interface{} {
	return map[string]interface{}{
		"enabled":       s.Enabled,
		"provider":      s.Provider,
		"authorizePath": "/api/sso/start",
		"mock":          s.Mock,
	}
}

func (s *SSOClient) randomState() (string, error) {
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

// authorizeURL 返回跳转到 IdP 授权页的 URL。
func (s *SSOClient) authorizeURL(state string) string {
	if s.Mock {
		return "/api/sso/mock/authorize?state=" + url.QueryEscape(state)
	}
	q := url.Values{}
	q.Set("response_type", "code")
	q.Set("client_id", s.ClientID)
	q.Set("redirect_uri", s.RedirectURL)
	q.Set("scope", s.Scope)
	q.Set("state", state)
	return s.Issuer + s.AuthorizePath + "?" + q.Encode()
}

// exchange 用授权码换取 access token。
func (s *SSOClient) exchange(code string) (string, error) {
	if s.Mock {
		if code == "" {
			return "", fmt.Errorf("空授权码")
		}
		return "mock-access-token", nil
	}
	form := url.Values{}
	form.Set("grant_type", "authorization_code")
	form.Set("code", code)
	form.Set("redirect_uri", s.RedirectURL)
	form.Set("client_id", s.ClientID)
	form.Set("client_secret", s.ClientSecret)
	resp, err := s.http.PostForm(s.Issuer+s.TokenPath, form)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("token 端点返回 %d", resp.StatusCode)
	}
	var data struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&data); err != nil {
		return "", err
	}
	if data.AccessToken == "" {
		return "", fmt.Errorf("响应缺少 access_token")
	}
	return data.AccessToken, nil
}

// userInfo 用 access token 获取用户信息。
func (s *SSOClient) userInfo(token string) (*SSOUser, error) {
	if s.Mock {
		return &SSOUser{
			Sub:      "mock-sub-001",
			Username: "ssouser",
			Nickname: "SSO 演示用户",
			RealName: "SSO 用户",
		}, nil
	}
	userinfoURL := s.Issuer + s.UserInfoPath
	if s.TokenInQuery {
		q := url.Values{}
		q.Set("access_token", token)
		userinfoURL += "?" + q.Encode()
	}
	req, err := http.NewRequest(http.MethodGet, userinfoURL, nil)
	if err != nil {
		return nil, err
	}
	if !s.TokenInQuery {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := s.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("userinfo 端点返回 %d", resp.StatusCode)
	}
	// 用 map 接收，按 ClaimMap 映射，兼容 nm_user 表不同的 JSON 命名。
	var raw map[string]interface{}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&raw); err != nil {
		return nil, err
	}
	str := func(key string) string {
		if v, ok := raw[key]; ok {
			if s, ok := v.(string); ok {
				return s
			}
		}
		return ""
	}
	u := &SSOUser{
		Sub:      str(s.Claims.Sub),
		Username: str(s.Claims.Username),
		Nickname: str(s.Claims.Nickname),
		RealName: str(s.Claims.RealName),
	}
	if u.Username == "" {
		return nil, fmt.Errorf("userinfo 缺少字段 %q（可用 GINKGO_SSO_CLAIM_USERNAME 调整映射）", s.Claims.Username)
	}
	return u, nil
}

// ---------- 路由分发 ----------

func (a *API) handleSSO(w http.ResponseWriter, r *http.Request) {
	p := r.URL.Path
	switch {
	case p == "/api/sso/config":
		ok(w, a.sso.PublicConfig())
	case p == "/api/sso/start":
		a.ssoStart(w, r)
	case p == "/api/sso/callback":
		a.ssoCallback(w, r)
	case p == "/api/sso/mock/authorize":
		a.ssoMockAuthorize(w, r)
	default:
		fail(w, http.StatusNotFound, "未知 SSO 接口")
	}
}

func (a *API) ssoStart(w http.ResponseWriter, r *http.Request) {
	if !a.sso.Enabled {
		fail(w, http.StatusNotFound, "SSO 未启用")
		return
	}
	state, err := a.sso.randomState()
	if err != nil {
		fail(w, http.StatusInternalServerError, "生成 state 失败")
		return
	}
	http.SetCookie(w, a.cookie("ginkgo_sso_state", state, 600, time.Time{}))
	http.Redirect(w, r, a.sso.authorizeURL(state), http.StatusFound)
}

func (a *API) ssoCallback(w http.ResponseWriter, r *http.Request) {
	if !a.sso.Enabled {
		fail(w, http.StatusNotFound, "SSO 未启用")
		return
	}
	state := r.URL.Query().Get("state")
	c, err := r.Cookie("ginkgo_sso_state")
	if err != nil || c.Value != state || state == "" {
		fail(w, http.StatusBadRequest, "state 校验失败")
		return
	}
	http.SetCookie(w, a.cookie("ginkgo_sso_state", "", -1, time.Time{}))

	code := r.URL.Query().Get("code")
	token, err := a.sso.exchange(code)
	if err != nil {
		fail(w, http.StatusBadGateway, "换取令牌失败: "+err.Error())
		return
	}
	info, err := a.sso.userInfo(token)
	if err != nil {
		fail(w, http.StatusBadGateway, "获取用户信息失败: "+err.Error())
		return
	}

	// 查找或创建本地账号。本地账号以用户名与 IdP 对齐；
	// 密码哈希用 !sso: 标记占位，表示该账号由统一登录托管、不设本地密码。
	u := a.store.ByUsername(info.Username)
	if u == nil {
		nick := info.Nickname
		if nick == "" {
			nick = info.Username
		}
		u = &model.User{
			Username: info.Username, RealName: info.RealName, Nickname: nick,
			PasswordHash: "!sso:" + randomPassword(), Role: "user",
		}
		if err := a.store.Add(u); err != nil {
			fail(w, http.StatusInternalServerError, "保存账号失败")
			return
		}
	}

	sid, err := a.sessions.Create(u.ID, parseDevice(r), clientIP(r))
	if err != nil {
		fail(w, http.StatusInternalServerError, "创建会话失败")
		return
	}
	http.SetCookie(w, a.cookie(sessionCookie, sid, 0, time.Now().Add(7*24*time.Hour)))
	http.Redirect(w, r, "/dashboard", http.StatusFound)
}

func (a *API) ssoMockAuthorize(w http.ResponseWriter, r *http.Request) {
	if !a.sso.Mock {
		fail(w, http.StatusNotFound, "mock IdP 未启用")
		return
	}
	state := r.URL.Query().Get("state")
	scheme := "http"
	if r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https") {
		scheme = "https"
	}
	callback := scheme + "://" + r.Host + "/api/sso/callback"
	q := url.Values{}
	q.Set("code", "mock-code")
	q.Set("state", state)
	http.Redirect(w, r, callback+"?"+q.Encode(), http.StatusFound)
}

func randomPassword() string {
	b := make([]byte, 16)
	rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}
