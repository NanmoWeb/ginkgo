// Package api 实现 Ginkgo 的 HTTP JSON 接口。
package api

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"ginkgo/internal/auth"
	"ginkgo/internal/model"
	"ginkgo/internal/store"
)

const sessionCookie = "ginkgo_session"

// API 持有所有接口依赖。
type API struct {
	store         *store.Store
	sessions      *auth.SessionManager
	uploadDir     string
	sso           *SSOClient
	secureCookies bool
	cookieDomain  string
	loginLimiter  *rateLimiter
	regLimiter    *rateLimiter
	ticketLimiter *rateLimiter
}

// New 构造 API。
func New(st *store.Store, sessions *auth.SessionManager, dataDir string) (*API, error) {
	uploadDir := filepath.Join(dataDir, "uploads")
	if err := os.MkdirAll(uploadDir, 0o755); err != nil {
		return nil, err
	}
	sso, err := NewSSOClient()
	if err != nil {
		return nil, err
	}
	secure := os.Getenv("GINKGO_ENV") == "production" ||
		strings.EqualFold(os.Getenv("GINKGO_SECURE_COOKIES"), "true")
	return &API{
		store: st, sessions: sessions, uploadDir: uploadDir, sso: sso,
		secureCookies: secure,
		cookieDomain:  strings.TrimSpace(os.Getenv("GINKGO_COOKIE_DOMAIN")),
		loginLimiter:  newRateLimiter(),
		regLimiter:    newRateLimiter(),
		ticketLimiter: newRateLimiter(),
	}, nil
}

func (a *API) cookie(name, value string, maxAge int, expires time.Time) *http.Cookie {
	return &http.Cookie{
		Name: name, Value: value, Path: "/", Domain: a.cookieDomain,
		HttpOnly: true, SameSite: http.SameSiteLaxMode,
		Secure: a.secureCookies, MaxAge: maxAge, Expires: expires,
	}
}

// 昵称/签名/头像本来就是公开展示的，只空掉只读身份字段
func redact(u model.PublicUser) model.PublicUser {
	u.RealName, u.StudentNo = "", ""
	return u
}

func visibleList(list []model.PublicUser, me *model.User) []model.PublicUser {
	if me.IsStaff() {
		return list
	}
	out := make([]model.PublicUser, len(list))
	for i, u := range list {
		if u.ID != me.ID {
			u = redact(u)
		}
		out[i] = u
	}
	return out
}

// Register 把全部 /api 路由挂到 mux。
func (a *API) Register(mux *http.ServeMux) {
	mux.HandleFunc("/api/register", a.handleRegister)
	mux.HandleFunc("/api/login", a.handleLogin)
	mux.HandleFunc("/api/logout", a.handleLogout)
	mux.HandleFunc("/api/ping", a.handlePing)
	mux.HandleFunc("/api/me", a.handleMe)
	mux.HandleFunc("/api/password", a.handlePassword)
	mux.HandleFunc("/api/profile", a.handleProfile)
	mux.HandleFunc("/api/avatar", a.handleAvatar)
	mux.HandleFunc("/api/banner", a.handleBanner)
	mux.HandleFunc("/api/change-requests", a.handleChangeRequests)
	mux.HandleFunc("/api/admin/change-requests", a.handleAdminRequests)
	mux.HandleFunc("/api/admin/change-requests/review", a.handleReviewRequest)
	mux.HandleFunc("/api/users", a.handleUsers)
	mux.HandleFunc("/api/directory", a.handleDirectory)
	mux.HandleFunc("/api/follow", a.handleFollow)
	mux.HandleFunc("/api/follows", a.handleFollows)
	mux.HandleFunc("/api/visits", a.handleVisits)
	mux.HandleFunc("/api/facets", a.handleFacets)
	mux.HandleFunc("/api/dashboard", a.handleDashboard)
	mux.HandleFunc("/api/notices", a.handleNotices)
	mux.HandleFunc("/api/checkin", a.handleCheckIn)
	mux.HandleFunc("/api/xp-log", a.handleXPLog)
	mux.HandleFunc("/api/sessions", a.handleSessions)
	mux.HandleFunc("/api/notifications", a.handleNotifications)
	mux.HandleFunc("/api/tickets", a.handleTickets)
	mux.HandleFunc("/api/tickets/reply", a.handleTicketReply)
	mux.HandleFunc("/api/tickets/status", a.handleTicketStatus)
	mux.HandleFunc("/api/sso/", a.handleSSO)
}

// ---------- 通用响应 ----------

type envelope struct {
	OK   bool        `json:"ok"`
	Data interface{} `json:"data,omitempty"`
	Err  string      `json:"error,omitempty"`
}

func writeJSON(w http.ResponseWriter, code int, v interface{}) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

func ok(w http.ResponseWriter, data interface{}) {
	writeJSON(w, http.StatusOK, envelope{OK: true, Data: data})
}

func fail(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, envelope{OK: false, Err: msg})
}

func decodeJSON(r *http.Request, dst interface{}) error {
	defer r.Body.Close()
	dec := json.NewDecoder(io.LimitReader(r.Body, 1<<20))
	return dec.Decode(dst)
}

func (a *API) currentUser(r *http.Request) *model.User {
	c, err := r.Cookie(sessionCookie)
	if err != nil {
		return nil
	}
	id := a.sessions.UserID(c.Value)
	if id == "" {
		return nil
	}
	return a.store.ByID(id)
}

func (a *API) requireAuth(w http.ResponseWriter, r *http.Request) *model.User {
	u := a.currentUser(r)
	if u == nil {
		fail(w, http.StatusUnauthorized, "请先登录")
		return nil
	}
	return u
}

// ---------- 认证 ----------

type registerReq struct {
	Username  string `json:"username"`
	Password  string `json:"password"`
	RealName  string `json:"realName"`
	GradYear  string `json:"gradYear"`
	ClassName string `json:"className"`
	Campus    string `json:"campus"`
	StudentNo string `json:"studentNo"`
}

func (a *API) handleRegister(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		fail(w, http.StatusMethodNotAllowed, "仅支持 POST")
		return
	}
	key := clientIP(r)
	if !a.regLimiter.allow(key, 10, time.Hour) {
		fail(w, http.StatusTooManyRequests, "注册过于频繁，请稍后再试")
		return
	}
	var req registerReq
	if err := decodeJSON(r, &req); err != nil {
		fail(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	req.Username = strings.TrimSpace(req.Username)
	a.regLimiter.hit(key, time.Hour)
	if n := utf8.RuneCountInString(req.Username); n < 3 || n > 20 {
		fail(w, http.StatusBadRequest, "用户名长度需为 3–20 字符")
		return
	}
	if len(req.Password) < 6 {
		fail(w, http.StatusBadRequest, "密码至少 6 位")
		return
	}
	if a.store.ByUsername(req.Username) != nil {
		fail(w, http.StatusConflict, "用户名已存在")
		return
	}
	hash, err := auth.HashPassword(req.Password)
	if err != nil {
		fail(w, http.StatusInternalServerError, "密码处理失败")
		return
	}
	u := &model.User{
		Username:     req.Username,
		RealName:     strings.TrimSpace(req.RealName),
		Nickname:     req.Username,
		GradYear:     strings.TrimSpace(req.GradYear),
		ClassName:    strings.TrimSpace(req.ClassName),
		Campus:       strings.TrimSpace(req.Campus),
		StudentNo:    strings.TrimSpace(req.StudentNo),
		PasswordHash: hash,
		Role:         "user",
	}
	if err := a.store.Add(u); err != nil {
		log.Printf("register add: %v", err)
		fail(w, http.StatusInternalServerError, "保存失败")
		return
	}
	ok(w, a.store.Public(u.ID))
}

type loginReq struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

func (a *API) handleLogin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		fail(w, http.StatusMethodNotAllowed, "仅支持 POST")
		return
	}
	var req loginReq
	if err := decodeJSON(r, &req); err != nil {
		fail(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	key := clientIP(r) + "|" + strings.TrimSpace(req.Username)
	if !a.loginLimiter.allow(key, 5, 10*time.Minute) {
		fail(w, http.StatusTooManyRequests, "尝试过于频繁，请稍后再试")
		return
	}
	u := a.store.ByUsername(strings.TrimSpace(req.Username))
	if u == nil || !auth.VerifyPassword(u.PasswordHash, req.Password) {
		a.loginLimiter.hit(key, 10*time.Minute)
		fail(w, http.StatusUnauthorized, "用户名或密码错误")
		return
	}
	token, err := a.sessions.Create(u.ID, parseDevice(r), sessionIP(r))
	if err != nil {
		fail(w, http.StatusInternalServerError, "创建会话失败")
		return
	}
	a.loginLimiter.reset(key)
	http.SetCookie(w, a.cookie(sessionCookie, token, 0, time.Now().Add(7*24*time.Hour)))
	if err := a.store.Touch(u.ID); err != nil {
		log.Printf("touch on login: %v", err)
	}
	ok(w, a.store.Public(u.ID))
}

func (a *API) handleLogout(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		fail(w, http.StatusMethodNotAllowed, "仅支持 POST")
		return
	}
	// 先标离线，再销毁会话（销毁后无法反查用户）。
	if u := a.currentUser(r); u != nil {
		if err := a.store.Offline(u.ID); err != nil {
			log.Printf("offline on logout: %v", err)
		}
	}
	if c, err := r.Cookie(sessionCookie); err == nil {
		a.sessions.Delete(c.Value)
	}
	http.SetCookie(w, a.cookie(sessionCookie, "", -1, time.Time{}))
	ok(w, nil)
}

func (a *API) handleMe(w http.ResponseWriter, r *http.Request) {
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	ok(w, a.store.Public(u.ID))
}

// 心跳：前端定时打这个接口续命，不刷新页面也能保持在线。
func (a *API) handlePing(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		fail(w, http.StatusMethodNotAllowed, "仅支持 POST")
		return
	}
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	if err := a.store.Touch(u.ID); err != nil {
		fail(w, http.StatusInternalServerError, "心跳失败")
		return
	}
	ok(w, nil)
}

// 签到：每天一次，连续签到额外给经验。
func (a *API) handleCheckIn(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		fail(w, http.StatusMethodNotAllowed, "仅支持 POST")
		return
	}
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	gain, streak, already, err := a.store.CheckIn(u.ID)
	if err != nil {
		fail(w, http.StatusInternalServerError, "签到失败")
		return
	}
	cur := a.store.ByID(u.ID)
	ok(w, map[string]interface{}{
		"gain": gain, "streak": streak, "already": already,
		"xp": cur.XP, "level": model.LevelOf(cur.XP),
	})
}

// 经验流水：最近 30 条，供仪表盘「最近记录」展示。
func (a *API) handleXPLog(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		fail(w, http.StatusMethodNotAllowed, "仅支持 GET")
		return
	}
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	target := u.ID
	if vid := strings.TrimSpace(r.URL.Query().Get("id")); vid != "" {
		target = vid
	}
	ok(w, a.store.XPLogs(target, 30))
}

// 登录设备管理：GET 会话列表，DELETE 踢掉指定设备（不能踢当前登录）。
func (a *API) handleSessions(w http.ResponseWriter, r *http.Request) {
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	c, _ := r.Cookie(sessionCookie)
	token := ""
	if c != nil {
		token = c.Value
	}
	switch r.Method {
	case http.MethodGet:
		ok(w, a.sessions.List(u.ID, token))
	case http.MethodDelete:
		id := strings.TrimSpace(r.URL.Query().Get("id"))
		if id == "" {
			fail(w, http.StatusBadRequest, "缺少设备 ID")
			return
		}
		if !a.sessions.DeleteByInfoID(u.ID, id, token) {
			fail(w, http.StatusBadRequest, "设备不存在或不能踢当前设备")
			return
		}
		ok(w, nil)
	default:
		fail(w, http.StatusMethodNotAllowed, "仅支持 GET / DELETE")
	}
}

// 个人通知：GET 列表 + 未读数，POST 全部标已读。
func (a *API) handleNotifications(w http.ResponseWriter, r *http.Request) {
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	switch r.Method {
	case http.MethodGet:
		ok(w, map[string]interface{}{
			"list":   a.store.UserNotices(u.ID),
			"unread": a.store.UnreadUserNotices(u.ID),
		})
	case http.MethodPost:
		if err := a.store.MarkUserNoticesRead(u.ID); err != nil {
			fail(w, http.StatusInternalServerError, "操作失败")
			return
		}
		ok(w, nil)
	default:
		fail(w, http.StatusMethodNotAllowed, "仅支持 GET/POST")
	}
}

// ---------- 修改密码 ----------

type passwordReq struct {
	OldPassword string `json:"oldPassword"`
	NewPassword string `json:"newPassword"`
}

func (a *API) handlePassword(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPut {
		fail(w, http.StatusMethodNotAllowed, "仅支持 PUT")
		return
	}
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	// SSO 账号用随机密码占位，无法通过密码修改
	if strings.HasPrefix(u.PasswordHash, "!sso:") {
		fail(w, http.StatusBadRequest, "统一账号请在账号中心修改密码")
		return
	}
	var req passwordReq
	if err := decodeJSON(r, &req); err != nil {
		fail(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	if !auth.VerifyPassword(u.PasswordHash, req.OldPassword) {
		fail(w, http.StatusUnauthorized, "原密码错误")
		return
	}
	if len(req.NewPassword) < 6 {
		fail(w, http.StatusBadRequest, "新密码至少 6 位")
		return
	}
	if req.NewPassword == req.OldPassword {
		fail(w, http.StatusBadRequest, "新密码不能与原密码相同")
		return
	}
	hash, err := auth.HashPassword(req.NewPassword)
	if err != nil {
		fail(w, http.StatusInternalServerError, "密码处理失败")
		return
	}
	if err := a.store.SetPassword(u.ID, hash); err != nil {
		fail(w, http.StatusInternalServerError, "保存失败")
		return
	}
	ok(w, nil)
}

// ---------- 资料修改（白名单） ----------

type profileReq struct {
	Nickname  string `json:"nickname"`
	Signature string `json:"signature"`
	Handle    string `json:"handle"`
}

func (a *API) handleProfile(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPut {
		fail(w, http.StatusMethodNotAllowed, "仅支持 PUT")
		return
	}
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	var req profileReq
	if err := decodeJSON(r, &req); err != nil {
		fail(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	req.Nickname = strings.TrimSpace(req.Nickname)
	req.Handle = strings.TrimSpace(strings.TrimPrefix(req.Handle, "@"))
	req.Signature = strings.TrimSpace(req.Signature)

	if n := utf8.RuneCountInString(req.Nickname); n < 1 || n > 20 {
		fail(w, http.StatusBadRequest, "昵称长度需为 1–20 字符")
		return
	}
	if utf8.RuneCountInString(req.Handle) > 30 {
		fail(w, http.StatusBadRequest, "@handle 不能超过 30 字符")
		return
	}
	if utf8.RuneCountInString(req.Signature) > 80 {
		fail(w, http.StatusBadRequest, "个性签名不能超过 80 字符")
		return
	}
	firstSig, firstHandle := u.Signature == "", u.Handle == ""
	if err := a.store.UpdateProfile(u.ID, req.Nickname, req.Signature, req.Handle); err != nil {
		if errors.Is(err, store.ErrHandleTaken) {
			fail(w, http.StatusConflict, "该 @handle 已被占用")
			return
		}
		fail(w, http.StatusInternalServerError, "保存失败")
		return
	}
	if firstSig && req.Signature != "" {
		a.store.RewardProfile(u.ID, "signature", req.Signature)
	}
	if firstHandle && req.Handle != "" {
		a.store.RewardProfile(u.ID, "handle", req.Handle)
	}
	ok(w, a.store.Public(u.ID))
}

// ---------- 图片上传（头像 / 背景图共用） ----------

const maxImageBytes = 10 << 20 // 10MB

var imageExts = map[string]string{
	".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
	".gif": "image/gif", ".webp": "image/webp",
}

// saveImage 校验并保存一张上传图片，返回落在 uploadDir 中的文件名。
// field 为表单字段名，prefix 为文件名前缀（如 avatar / banner）。
func (a *API) saveImage(w http.ResponseWriter, r *http.Request, field, prefix string) (string, bool) {
	r.Body = http.MaxBytesReader(w, r.Body, maxImageBytes+1<<20)
	if err := r.ParseMultipartForm(maxImageBytes); err != nil {
		fail(w, http.StatusBadRequest, "上传过大或格式错误（≤10MB）")
		return "", false
	}
	file, header, err := r.FormFile(field)
	if err != nil {
		fail(w, http.StatusBadRequest, "缺少 "+field+" 文件字段")
		return "", false
	}
	defer file.Close()

	ext := strings.ToLower(filepath.Ext(header.Filename))
	if _, allowed := imageExts[ext]; !allowed {
		fail(w, http.StatusBadRequest, "仅支持 PNG/JPG/GIF/WebP")
		return "", false
	}
	data, err := io.ReadAll(io.LimitReader(file, maxImageBytes+1))
	if err != nil {
		fail(w, http.StatusInternalServerError, "读取失败")
		return "", false
	}
	if len(data) > maxImageBytes {
		fail(w, http.StatusBadRequest, "上传过大或格式错误（≤10MB）")
		return "", false
	}
	n := 512
	if len(data) < n {
		n = len(data)
	}
	if http.DetectContentType(data[:n]) != imageExts[ext] {
		fail(w, http.StatusBadRequest, "文件扩展名与内容不符")
		return "", false
	}
	// 文件名随内容变，长缓存才安全
	sum := sha256.Sum256(data)
	name := prefix + "_" + hex.EncodeToString(sum[:8]) + ext
	if err := os.WriteFile(filepath.Join(a.uploadDir, name), data, 0o644); err != nil {
		fail(w, http.StatusInternalServerError, "写入失败")
		return "", false
	}
	return name, true
}

// removeImage 删除 uploadDir 中由本系统保存的文件（用 Base 防路径穿越）。
func (a *API) removeImage(name string) {
	if name != "" {
		os.Remove(filepath.Join(a.uploadDir, filepath.Base(name)))
	}
}

func (a *API) handleAvatar(w http.ResponseWriter, r *http.Request) {
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	switch r.Method {
	case http.MethodPost:
		name, okFlag := a.saveImage(w, r, "avatar", u.ID+"_avatar")
		if !okFlag {
			return
		}
		// 若替换的是已存在文件，先删旧文件（前缀一致，避免误删）。
		firstAvatar := u.Avatar == ""
		if u.Avatar != "" && u.Avatar != name {
			a.removeImage(u.Avatar)
		}
		if err := a.store.SetAvatar(u.ID, name); err != nil {
			fail(w, http.StatusInternalServerError, "更新失败")
			return
		}
		if firstAvatar {
			a.store.RewardProfile(u.ID, "avatar", name)
		}
		ok(w, a.store.Public(u.ID))

	case http.MethodDelete:
		a.removeImage(u.Avatar)
		if err := a.store.SetAvatar(u.ID, ""); err != nil {
			fail(w, http.StatusInternalServerError, "更新失败")
			return
		}
		ok(w, a.store.Public(u.ID))

	default:
		fail(w, http.StatusMethodNotAllowed, "仅支持 POST/DELETE")
	}
}

func (a *API) handleBanner(w http.ResponseWriter, r *http.Request) {
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	switch r.Method {
	case http.MethodPost:
		name, okFlag := a.saveImage(w, r, "banner", u.ID+"_banner")
		if !okFlag {
			return
		}
		firstBanner := u.Banner == ""
		if u.Banner != "" && u.Banner != name {
			a.removeImage(u.Banner)
		}
		if err := a.store.SetBanner(u.ID, name); err != nil {
			fail(w, http.StatusInternalServerError, "更新失败")
			return
		}
		if firstBanner {
			a.store.RewardProfile(u.ID, "banner", name)
		}
		ok(w, a.store.Public(u.ID))

	case http.MethodDelete:
		a.removeImage(u.Banner)
		if err := a.store.SetBanner(u.ID, ""); err != nil {
			fail(w, http.StatusInternalServerError, "更新失败")
			return
		}
		ok(w, a.store.Public(u.ID))

	default:
		fail(w, http.StatusMethodNotAllowed, "仅支持 POST/DELETE")
	}
}

// ---------- 资料字段修改申请 ----------

type changeRequestReq struct {
	Field  string `json:"field"`
	Value  string `json:"value"`
	Reason string `json:"reason"`
}

// handleChangeRequests: POST 提交申请 / GET 查看自己的申请。
func (a *API) handleChangeRequests(w http.ResponseWriter, r *http.Request) {
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	switch r.Method {
	case http.MethodPost:
		var req changeRequestReq
		if err := decodeJSON(r, &req); err != nil {
			fail(w, http.StatusBadRequest, "请求格式错误")
			return
		}
		req.Field = strings.TrimSpace(req.Field)
		req.Value = strings.TrimSpace(req.Value)
		req.Reason = strings.TrimSpace(req.Reason)
		if !model.EditableReadOnlyFields[req.Field] {
			fail(w, http.StatusBadRequest, "该字段不支持申请修改")
			return
		}
		if req.Value == "" {
			fail(w, http.StatusBadRequest, "新值不能为空")
			return
		}
		if utf8.RuneCountInString(req.Value) > 40 {
			fail(w, http.StatusBadRequest, "新值不能超过 40 字符")
			return
		}
		if utf8.RuneCountInString(req.Reason) > 200 {
			fail(w, http.StatusBadRequest, "申请理由不能超过 200 字符")
			return
		}
		cr := &model.ChangeRequest{
			UserID: u.ID, Username: u.Username, Field: req.Field,
			OldValue: currentFieldValue(u, req.Field), NewValue: req.Value, Reason: req.Reason,
		}
		if err := a.store.AddRequest(cr); err != nil {
			fail(w, http.StatusInternalServerError, "提交失败")
			return
		}
		ok(w, cr)

	case http.MethodGet:
		ok(w, a.store.RequestsForUser(u.ID))

	default:
		fail(w, http.StatusMethodNotAllowed, "仅支持 GET/POST")
	}
}

// handleAdminRequests: 管理员查看全部申请。
func (a *API) handleAdminRequests(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		fail(w, http.StatusMethodNotAllowed, "仅支持 GET")
		return
	}
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	if !u.IsStaff() {
		fail(w, http.StatusForbidden, "需要教职工权限")
		return
	}
	ok(w, a.store.AllRequests())
}

type reviewReq struct {
	ID     string `json:"id"`
	Action string `json:"action"` // approve | reject
	Note   string `json:"note"`
}

// handleReviewRequest: 管理员审核申请。
func (a *API) handleReviewRequest(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		fail(w, http.StatusMethodNotAllowed, "仅支持 POST")
		return
	}
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	if !u.IsStaff() {
		fail(w, http.StatusForbidden, "需要教职工权限")
		return
	}
	var req reviewReq
	if err := decodeJSON(r, &req); err != nil {
		fail(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	cr, found := a.store.RequestByID(req.ID)
	if !found {
		fail(w, http.StatusNotFound, "申请不存在")
		return
	}
	if cr.Status != "pending" {
		fail(w, http.StatusConflict, "该申请已处理")
		return
	}
	approve := false
	status := ""
	switch req.Action {
	case "approve":
		approve, status = true, "approved"
	case "reject":
		status = "rejected"
	default:
		fail(w, http.StatusBadRequest, "action 须为 approve 或 reject")
		return
	}
	if err := a.store.ReviewRequest(req.ID, status, strings.TrimSpace(req.Note), approve); err != nil {
		fail(w, http.StatusInternalServerError, "审核失败: "+err.Error())
		return
	}
	ok(w, nil)
}

// currentFieldValue 读取用户某个只读字段的当前值。
func currentFieldValue(u *model.User, field string) string {
	switch field {
	case "realName":
		return u.RealName
	case "gradYear":
		return u.GradYear
	case "className":
		return u.ClassName
	case "campus":
		return u.Campus
	case "studentNo":
		return u.StudentNo
	default:
		return ""
	}
}

// ---------- 用户 / 看板 / 通知 ----------

func (a *API) handleUsers(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		fail(w, http.StatusMethodNotAllowed, "仅支持 GET")
		return
	}
	me := a.requireAuth(w, r)
	if me == nil {
		return
	}
	list := a.store.All()
	id := strings.TrimSpace(r.URL.Query().Get("id"))
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	grad := strings.TrimSpace(r.URL.Query().Get("grad"))
	class := strings.TrimSpace(r.URL.Query().Get("class"))
	campus := strings.TrimSpace(r.URL.Query().Get("campus"))
	onlineOnly := r.URL.Query().Get("online") == "1"
	sortBy := strings.TrimSpace(r.URL.Query().Get("sort"))
	if id != "" {
		one := make([]model.PublicUser, 0, 1)
		for _, u := range list {
			if u.ID == id {
				one = append(one, u)
				break
			}
		}
		list = one
	}
	if q != "" || grad != "" || class != "" || campus != "" || onlineOnly {
		filtered := make([]model.PublicUser, 0, len(list))
		for _, u := range list {
			if grad != "" && u.GradYear != grad {
				continue
			}
			if class != "" && u.ClassName != class {
				continue
			}
			if campus != "" && u.Campus != campus {
				continue
			}
			if onlineOnly && !u.Online {
				continue
			}
			if q != "" && !matchUser(u, q, me.IsStaff()) {
				continue
			}
			filtered = append(filtered, u)
		}
		list = filtered
	}
	switch sortBy {
	case "level":
		sort.SliceStable(list, func(i, j int) bool {
			if list[i].XP != list[j].XP {
				return list[i].XP > list[j].XP
			}
			return list[i].CreatedAt < list[j].CreatedAt
		})
	case "active":
		sort.SliceStable(list, func(i, j int) bool {
			if list[i].LastSeen != list[j].LastSeen {
				return list[i].LastSeen > list[j].LastSeen
			}
			return list[i].CreatedAt < list[j].CreatedAt
		})
	default: // latest：最新加入优先
		sort.SliceStable(list, func(i, j int) bool {
			if list[i].CreatedAt != list[j].CreatedAt {
				return list[i].CreatedAt > list[j].CreatedAt
			}
			return list[i].Username < list[j].Username
		})
	}
	total := len(list)
	page, size := 1, 12
	if v := r.URL.Query().Get("page"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			page = n
		}
	}
	if v := r.URL.Query().Get("size"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			size = min(n, 50)
		}
	}
	start := (page - 1) * size
	end := min(start+size, total)
	if start > total {
		start = total
	}
	items := visibleList(list[start:end], me)
	ok(w, map[string]interface{}{
		"list":  items,
		"total": total,
		"page":  page,
		"size":  size,
		"pages": (total + size - 1) / size,
	})
}

// handleFacets 返回筛选下拉用的去重选项，只给登录用户，不含个体身份信息。
func (a *API) handleFacets(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		fail(w, http.StatusMethodNotAllowed, "仅支持 GET")
		return
	}
	if a.requireAuth(w, r) == nil {
		return
	}
	users := a.store.All()
	grads, classes, campuses := map[string]bool{}, map[string]bool{}, map[string]bool{}
	for _, u := range users {
		if u.GradYear != "" {
			grads[u.GradYear] = true
		}
		if u.ClassName != "" {
			classes[u.ClassName] = true
		}
		if u.Campus != "" {
			campuses[u.Campus] = true
		}
	}
	keys := func(m map[string]bool) []string {
		out := make([]string, 0, len(m))
		for k := range m {
			out = append(out, k)
		}
		sort.Strings(out)
		return out
	}
	ok(w, map[string]interface{}{
		"grads": keys(grads), "classes": keys(classes), "campuses": keys(campuses),
	})
}

// queryTokens 把查询切成匹配词：空白/标点分词；中文连续串再补二元组，
// 这样「物理竞赛」能命中签名里的「物理竞赛摸鱼中」，「物理 竞赛」也能命中分别出现的两句。
func queryTokens(q string) []string {
	parts := strings.FieldsFunc(strings.ToLower(q), func(r rune) bool {
		return unicode.IsSpace(r) || unicode.IsPunct(r) || unicode.IsSymbol(r)
	})
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		runes := []rune(p)
		if len(runes) < 2 {
			if len(runes) == 1 {
				out = append(out, p)
			}
			continue
		}
		cjk := false
		for _, r := range runes {
			if unicode.Is(unicode.Han, r) {
				cjk = true
				break
			}
		}
		if cjk {
			for i := 0; i+1 < len(runes); i++ {
				out = append(out, string(runes[i:i+2]))
			}
		} else {
			out = append(out, p)
		}
	}
	return out
}

// matchUser 让搜索框按昵称 / 用户名 / handle / 签名 / 届别班级分词匹配；
// 学号和真实姓名仅管理员可搜，避免用它枚举别人身份。
func matchUser(u model.PublicUser, q string, admin bool) bool {
	tokens := queryTokens(q)
	if len(tokens) == 0 {
		return true
	}
	fields := []string{u.Nickname, u.Username, u.Handle, u.Signature, u.GradYear, u.ClassName, u.Campus}
	if admin {
		fields = append(fields, u.StudentNo, u.RealName)
	}
	lower := make([]string, len(fields))
	for i, f := range fields {
		lower[i] = strings.ToLower(f)
	}
	for _, tok := range tokens {
		hit := false
		for _, f := range lower {
			if strings.Contains(f, tok) {
				hit = true
				break
			}
		}
		if !hit {
			return false
		}
	}
	return true
}

// handleDirectory 返回全量公开用户的最小索引，供前端做本地分词搜索与高亮。
func (a *API) handleDirectory(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		fail(w, http.StatusMethodNotAllowed, "仅支持 GET")
		return
	}
	me := a.requireAuth(w, r)
	if me == nil {
		return
	}
	ok(w, map[string]interface{}{"list": visibleList(a.store.All(), me)})
}

// handleFollow 关注 / 取关（单向，不允许关注自己）。
func (a *API) handleFollow(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		fail(w, http.StatusMethodNotAllowed, "仅支持 POST")
		return
	}
	me := a.requireAuth(w, r)
	if me == nil {
		return
	}
	var req struct {
		ID     string `json:"id"`
		Action string `json:"action"`
	}
	if err := decodeJSON(r, &req); err != nil {
		fail(w, http.StatusBadRequest, "请求格式有误")
		return
	}
	req.ID = strings.TrimSpace(req.ID)
	if req.ID == "" || req.ID == me.ID {
		fail(w, http.StatusBadRequest, "不能关注自己")
		return
	}
	if a.store.ByID(req.ID) == nil {
		fail(w, http.StatusNotFound, "用户不存在")
		return
	}
	var err error
	switch req.Action {
	case "follow":
		err = a.store.Follow(me.ID, req.ID)
	case "unfollow":
		err = a.store.Unfollow(me.ID, req.ID)
	default:
		fail(w, http.StatusBadRequest, "未知操作")
		return
	}
	if err != nil {
		fail(w, http.StatusInternalServerError, "操作失败")
		return
	}
	_, _, isFollowing, followsMe := a.store.FollowInfo(me.ID, req.ID)
	following, followers := a.store.FollowCounts(req.ID)
	ok(w, map[string]interface{}{
		"isFollowing": isFollowing, "followsMe": followsMe,
		"following": following, "followers": followers,
	})
}

// handleFollows 查询关注关系与列表。
func (a *API) handleFollows(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		fail(w, http.StatusMethodNotAllowed, "仅支持 GET")
		return
	}
	me := a.requireAuth(w, r)
	if me == nil {
		return
	}
	id := strings.TrimSpace(r.URL.Query().Get("id"))
	if id == "" {
		id = me.ID
	}
	target := a.store.ByID(id)
	if target == nil {
		fail(w, http.StatusNotFound, "用户不存在")
		return
	}
	_, _, isFollowing, followsMe := a.store.FollowInfo(me.ID, id)
	following, followers := a.store.FollowCounts(id)
	kind := r.URL.Query().Get("list")
	list := []model.PublicUser{}
	if kind == "following" || kind == "followers" {
		byID := map[string]model.PublicUser{}
		for _, u := range a.store.All() {
			byID[u.ID] = u
		}
		for _, uid := range a.store.FollowIDs(id, kind) {
			if u, exists := byID[uid]; exists {
				list = append(list, u)
			}
		}
		list = visibleList(list, me)
	}
	ok(w, map[string]interface{}{
		"following": following, "followers": followers,
		"isFollowing": isFollowing, "followsMe": followsMe,
		"list": list,
	})
}

// handleVisits 最近访客：GET 仅本人可读；POST 记录一次对他人空间的访问。
func (a *API) handleVisits(w http.ResponseWriter, r *http.Request) {
	me := a.requireAuth(w, r)
	if me == nil {
		return
	}
	switch r.Method {
	case http.MethodGet:
		byID := map[string]model.PublicUser{}
		for _, u := range a.store.All() {
			byID[u.ID] = u
		}
		type visitItem struct {
			User model.PublicUser `json:"user"`
			At   string           `json:"at"`
		}
		items := []visitItem{}
		for _, v := range a.store.VisitsFor(me.ID) {
			if u, exists := byID[v.Visitor]; exists {
				items = append(items, visitItem{User: u, At: v.At})
			}
		}
		if items == nil {
			items = []visitItem{}
		}
		ok(w, map[string]interface{}{"list": items})
	case http.MethodPost:
		var req struct {
			Owner string `json:"owner"`
		}
		if err := decodeJSON(r, &req); err != nil {
			fail(w, http.StatusBadRequest, "请求格式有误")
			return
		}
		if err := a.store.AddVisit(strings.TrimSpace(req.Owner), me.ID); err != nil {
			fail(w, http.StatusBadRequest, "记录失败")
			return
		}
		ok(w, map[string]interface{}{"ok": true})
	default:
		fail(w, http.StatusMethodNotAllowed, "仅支持 GET/POST")
	}
}

func (a *API) handleDashboard(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		fail(w, http.StatusMethodNotAllowed, "仅支持 GET")
		return
	}
	me := a.requireAuth(w, r)
	if me == nil {
		return
	}
	users := a.store.All()
	onlineList := make([]model.PublicUser, 0)
	for _, u := range users {
		if u.Online {
			onlineList = append(onlineList, u)
		}
	}
	recent := users[:min(5, len(users))]
	ok(w, map[string]interface{}{
		"totalUsers":  len(users),
		"onlineUsers": len(onlineList),
		"onlineList":  visibleList(onlineList, me),
		"recentUsers": visibleList(recent, me),
		"notices":     a.store.Notices(),
		"unread":      a.store.UnreadUserNotices(me.ID),
	})
}

type noticeReq struct {
	Title string `json:"title"`
	Body  string `json:"body"`
}

func (a *API) handleNotices(w http.ResponseWriter, r *http.Request) {
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	switch r.Method {
	case http.MethodGet:
		ok(w, a.store.Notices())
	case http.MethodPost:
		if !u.IsStaff() {
			fail(w, http.StatusForbidden, "需要教职工权限")
			return
		}
		var req noticeReq
		if err := decodeJSON(r, &req); err != nil {
			fail(w, http.StatusBadRequest, "请求格式错误")
			return
		}
		req.Title, req.Body = strings.TrimSpace(req.Title), strings.TrimSpace(req.Body)
		if n := utf8.RuneCountInString(req.Title); n < 1 || n > 60 {
			fail(w, http.StatusBadRequest, "标题长度需为 1–60 字符")
			return
		}
		if n := utf8.RuneCountInString(req.Body); n < 1 || n > 500 {
			fail(w, http.StatusBadRequest, "正文长度需为 1–500 字符")
			return
		}
		n, err := a.store.AddNotice(req.Title, req.Body)
		if err != nil {
			fail(w, http.StatusInternalServerError, "发布失败")
			return
		}
		ok(w, n)
	default:
		fail(w, http.StatusMethodNotAllowed, "仅支持 GET/POST")
	}
}

// ---------- 工单 ----------

type ticketReq struct {
	Category string `json:"category"`
	Content  string `json:"content"`
}

type ticketActionReq struct {
	ID      string `json:"id"`
	Content string `json:"content"`
	Status  string `json:"status"`
}

// handleTickets: GET 列表（?all=1 管理员看全部，?id= 看单条）/ POST 新建工单。
func (a *API) handleTickets(w http.ResponseWriter, r *http.Request) {
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	switch r.Method {
	case http.MethodGet:
		if id := strings.TrimSpace(r.URL.Query().Get("id")); id != "" {
			t, found := a.store.TicketByID(id)
			if !found || (t.UserID != u.ID && !u.IsStaff()) {
				fail(w, http.StatusNotFound, "工单不存在")
				return
			}
			ok(w, t)
			return
		}
		q := r.URL.Query()
		userID := u.ID
		if q.Get("all") == "1" && u.IsStaff() {
			userID = ""
		}
		page, _ := strconv.Atoi(q.Get("page"))
		size, _ := strconv.Atoi(q.Get("size"))
		if size > 50 {
			size = 50
		}
		list, total := a.store.FilterTickets(userID, q.Get("status"), q.Get("category"), q.Get("q"), page, size)
		ok(w, map[string]interface{}{
			"list": list, "total": total, "page": max(1, page), "size": firstPositive(size, 12),
		})

	case http.MethodPost:
		key := u.ID
		if !a.ticketLimiter.allow(key, 10, time.Hour) {
			fail(w, http.StatusTooManyRequests, "提交过于频繁，请稍后再试")
			return
		}
		var req ticketReq
		if err := decodeJSON(r, &req); err != nil {
			fail(w, http.StatusBadRequest, "请求格式错误")
			return
		}
		req.Category = strings.TrimSpace(req.Category)
		req.Content = strings.TrimSpace(req.Content)
		if !model.TicketCategories[req.Category] {
			fail(w, http.StatusBadRequest, "请选择工单分类")
			return
		}
		if n := utf8.RuneCountInString(req.Content); n < 5 || n > 1000 {
			fail(w, http.StatusBadRequest, "内容长度需为 5–1000 字符")
			return
		}
		a.ticketLimiter.hit(key, time.Hour)
		t, err := a.store.AddTicket(u, req.Category, req.Content)
		if err != nil {
			log.Printf("add ticket: %v", err)
			fail(w, http.StatusInternalServerError, "提交失败")
			return
		}
		ok(w, t)

	default:
		fail(w, http.StatusMethodNotAllowed, "仅支持 GET/POST")
	}
}

// handleTicketReply: 提交人或管理员回复工单。
func (a *API) handleTicketReply(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		fail(w, http.StatusMethodNotAllowed, "仅支持 POST")
		return
	}
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	var req ticketActionReq
	if err := decodeJSON(r, &req); err != nil {
		fail(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	req.ID = strings.TrimSpace(req.ID)
	req.Content = strings.TrimSpace(req.Content)
	if n := utf8.RuneCountInString(req.Content); n < 1 || n > 1000 {
		fail(w, http.StatusBadRequest, "回复长度需为 1–1000 字符")
		return
	}
	t, found := a.store.TicketByID(req.ID)
	if !found || (t.UserID != u.ID && !u.IsStaff()) {
		fail(w, http.StatusNotFound, "工单不存在")
		return
	}
	if t.Status == "closed" {
		fail(w, http.StatusConflict, "工单已关闭，请先重新打开")
		return
	}
	if t.Status == "locked" && u.Role != "admin" {
		fail(w, http.StatusConflict, "工单已锁定，仅管理员可回复")
		return
	}
	updated, err := a.store.AddTicketReply(req.ID, u, req.Content)
	if err != nil {
		log.Printf("ticket reply: %v", err)
		fail(w, http.StatusInternalServerError, "回复失败")
		return
	}
	ok(w, updated)
}

// handleTicketStatus: 提交人或管理员变更工单状态（open / closed / locked）。
func (a *API) handleTicketStatus(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		fail(w, http.StatusMethodNotAllowed, "仅支持 POST")
		return
	}
	u := a.requireAuth(w, r)
	if u == nil {
		return
	}
	var req ticketActionReq
	if err := decodeJSON(r, &req); err != nil {
		fail(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	req.ID = strings.TrimSpace(req.ID)
	if req.Status != "open" && req.Status != "closed" && req.Status != "locked" {
		fail(w, http.StatusBadRequest, "status 须为 open、closed 或 locked")
		return
	}
	t, found := a.store.TicketByID(req.ID)
	if !found || (t.UserID != u.ID && !u.IsStaff()) {
		fail(w, http.StatusNotFound, "工单不存在")
		return
	}
	if req.Status == "locked" && u.Role != "admin" {
		fail(w, http.StatusForbidden, "仅管理员可锁定工单")
		return
	}
	if t.Status == "locked" && u.Role != "admin" {
		fail(w, http.StatusForbidden, "工单已锁定，仅管理员可变更状态")
		return
	}
	updated, err := a.store.SetTicketStatus(req.ID, req.Status, u.Nickname)
	if err != nil {
		log.Printf("ticket status: %v", err)
		fail(w, http.StatusInternalServerError, "操作失败")
		return
	}
	ok(w, updated)
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func max(a, b int) int {
	if a > b {
		return a
	}
	return b
}

func firstPositive(v, fallback int) int {
	if v > 0 {
		return v
	}
	return fallback
}
