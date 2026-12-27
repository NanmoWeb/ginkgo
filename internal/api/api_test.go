package api

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"ginkgo/internal/auth"
	"ginkgo/internal/model"
	"ginkgo/internal/store"
)

func newTestAPI(t *testing.T) (*API, http.Handler) {
	t.Helper()
	t.Setenv("GINKGO_ENV", "dev")
	dataDir := filepath.Join(t.TempDir(), "data")
	st, err := store.New(dataDir)
	if err != nil {
		t.Fatal(err)
	}
	a, err := New(st, auth.NewSessionManager(time.Hour), dataDir)
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	a.Register(mux)
	return a, mux
}

func login(t *testing.T, h http.Handler, user, pass string) *http.Cookie {
	t.Helper()
	body, _ := json.Marshal(map[string]string{"username": user, "password": pass})
	req := httptest.NewRequest(http.MethodPost, "/api/login", bytes.NewReader(body))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("登录失败 %d: %s", rec.Code, rec.Body.String())
	}
	for _, c := range rec.Result().Cookies() {
		if c.Name == sessionCookie {
			return c
		}
	}
	t.Fatal("未拿到会话 Cookie")
	return nil
}

func getJSON(t *testing.T, h http.Handler, path string, c *http.Cookie, dst interface{}) int {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, path, nil)
	if c != nil {
		req.AddCookie(c)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if dst != nil && rec.Code == http.StatusOK {
		if err := json.Unmarshal(rec.Body.Bytes(), dst); err != nil {
			t.Fatalf("解析响应失败: %v (%s)", err, rec.Body.String())
		}
	}
	return rec.Code
}

// 匿名 curl /api/users 曾能直接拉到全班名单
func TestAnonCannotReadUserList(t *testing.T) {
	_, h := newTestAPI(t)
	for _, p := range []string{"/api/users", "/api/dashboard", "/api/notices"} {
		if code := getJSON(t, h, p, nil, nil); code != http.StatusUnauthorized {
			t.Errorf("%s 未登录应 401, got %d", p, code)
		}
	}
}

// 学号和真实姓名只对本人和管理员可见
func TestOthersRealNameHidden(t *testing.T) {
	_, h := newTestAPI(t)
	c := login(t, h, "20290766", "123456")
	var resp struct {
		Data struct {
			List []model.PublicUser `json:"list"`
		} `json:"data"`
	}
	if code := getJSON(t, h, "/api/users?size=50", c, &resp); code != http.StatusOK {
		t.Fatalf("status %d", code)
	}
	var self, other int
	for _, u := range resp.Data.List {
		if u.Username == "20290766" {
			self++
			if u.StudentNo != "20290766" || u.RealName != "王俊琦" {
				t.Errorf("本人信息被脱敏: %+v", u)
			}
		} else {
			other++
			if u.RealName != "" || u.StudentNo != "" || u.GradYear != "" || u.Campus != "" {
				t.Errorf("他人敏感字段泄露: %+v", u)
			}
		}
	}
	if self != 1 || other == 0 {
		t.Fatalf("列表异常 self=%d other=%d", self, other)
	}
}

// 仪表盘在线数只增不减那次
func TestLogoutClearsOnlineFlag(t *testing.T) {
	a, h := newTestAPI(t)
	c := login(t, h, "linyu", "123456")
	u := a.store.ByUsername("linyu")
	if !a.store.ByID(u.ID).Online() {
		t.Fatal("登录后未置在线")
	}
	req := httptest.NewRequest(http.MethodPost, "/api/logout", nil)
	req.AddCookie(c)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("登出失败: %s", rec.Body.String())
	}
	if a.store.ByID(u.ID).Online() {
		t.Fatal("登出后仍显示在线")
	}
}

// 心跳能把快过期的人续活
func TestPingRefreshesOnline(t *testing.T) {
	a, h := newTestAPI(t)
	c := login(t, h, "chenmo", "123456")
	u := a.store.ByUsername("chenmo")
	// 手动把活跃时间推到窗口外
	stale := time.Now().Add(-model.OnlineWindow - time.Minute).Format(time.RFC3339)
	a.store.ByID(u.ID).LastSeen = stale
	if a.store.ByID(u.ID).Online() {
		t.Fatal("构造过期状态失败")
	}
	req := httptest.NewRequest(http.MethodPost, "/api/ping", nil)
	req.AddCookie(c)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("心跳失败 %d: %s", rec.Code, rec.Body.String())
	}
	if !a.store.ByID(u.ID).Online() {
		t.Fatal("心跳后未恢复在线")
	}
}

// 看板在线名单具体到人，且对普通用户脱敏
func TestDashboardOnlineList(t *testing.T) {
	_, h := newTestAPI(t)
	c := login(t, h, "20290766", "123456")
	var resp struct {
		Data struct {
			OnlineUsers int                `json:"onlineUsers"`
			OnlineList  []model.PublicUser `json:"onlineList"`
		} `json:"data"`
	}
	getJSON(t, h, "/api/dashboard", c, &resp)
	if resp.Data.OnlineUsers != len(resp.Data.OnlineList) {
		t.Fatalf("在线数与名单不一致: %d vs %d", resp.Data.OnlineUsers, len(resp.Data.OnlineList))
	}
	foundSelf := false
	for _, u := range resp.Data.OnlineList {
		if u.Username == "20290766" {
			foundSelf = true
			continue
		}
		if u.RealName != "" || u.StudentNo != "" {
			t.Errorf("在线名单泄露他人身份: %+v", u)
		}
	}
	if !foundSelf {
		t.Error("刚登录的本人不在在线名单里")
	}
}

// 签到：每天一次，经验到账，重复签到不再加
func TestCheckIn(t *testing.T) {
	a, h := newTestAPI(t)
	c := login(t, h, "linyu", "123456")
	u := a.store.ByUsername("linyu")
	before := u.XP
	req := httptest.NewRequest(http.MethodPost, "/api/checkin", nil)
	req.AddCookie(c)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("签到失败 %d: %s", rec.Code, rec.Body.String())
	}
	var r struct {
		Data struct {
			Gain    int  `json:"gain"`
			Streak  int  `json:"streak"`
			Already bool `json:"already"`
		} `json:"data"`
	}
	json.Unmarshal(rec.Body.Bytes(), &r)
	if r.Data.Gain != model.XPCheckIn || r.Data.Streak != 1 || r.Data.Already {
		t.Fatalf("首次签到结果异常: %+v", r.Data)
	}
	if a.store.ByID(u.ID).XP != before+model.XPCheckIn {
		t.Fatalf("经验未到账: before=%d now=%d", before, a.store.ByID(u.ID).XP)
	}
	// 同日再签
	rec2 := httptest.NewRecorder()
	h.ServeHTTP(rec2, req.Clone(req.Context()))
	var r2 struct {
		Data struct {
			Gain    int  `json:"gain"`
			Already bool `json:"already"`
		} `json:"data"`
	}
	json.Unmarshal(rec2.Body.Bytes(), &r2)
	if !r2.Data.Already || r2.Data.Gain != 0 {
		t.Fatalf("重复签到应被拒: %+v", r2.Data)
	}
	if a.store.ByID(u.ID).XP != before+model.XPCheckIn {
		t.Fatal("重复签到多加了经验")
	}
}

// 审核通过给申请人发个人通知并加经验
func TestReviewNotifiesAndRewards(t *testing.T) {
	a, h := newTestAPI(t)
	admin := login(t, h, "admin", "admin123")
	applicant := login(t, h, "chenmo", "123456")
	u := a.store.ByUsername("chenmo")
	// 提交申请
	body, _ := json.Marshal(map[string]string{"field": "realName", "value": "陈默新", "reason": "改名"})
	req := httptest.NewRequest(http.MethodPost, "/api/change-requests", bytes.NewReader(body))
	req.AddCookie(applicant)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("提交申请失败: %s", rec.Body.String())
	}
	var cr struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	json.Unmarshal(rec.Body.Bytes(), &cr)
	beforeXP := u.XP
	// 管理员通过
	review, _ := json.Marshal(map[string]string{"id": cr.Data.ID, "action": "approve"})
	rreq := httptest.NewRequest(http.MethodPost, "/api/admin/change-requests/review", bytes.NewReader(review))
	rreq.AddCookie(admin)
	rrec := httptest.NewRecorder()
	h.ServeHTTP(rrec, rreq)
	if rrec.Code != http.StatusOK {
		t.Fatalf("审核失败: %s", rrec.Body.String())
	}
	if a.store.ByID(u.ID).RealName != "陈默新" {
		t.Fatal("字段未写回")
	}
	if a.store.ByID(u.ID).XP != beforeXP+model.XPRequestPass {
		t.Fatal("审核通过未给经验")
	}
	notes := a.store.UserNotices(u.ID)
	if len(notes) != 1 || notes[0].Kind != "review" || notes[0].Read {
		t.Fatalf("个人通知异常: %+v", notes)
	}
	if a.store.UnreadUserNotices(u.ID) != 1 {
		t.Fatal("未读数不对")
	}
}

// 用户筛选：按昵称能搜到，按学号普通用户搜不到（字段脱敏）
func TestUserFilter(t *testing.T) {
	_, h := newTestAPI(t)
	c := login(t, h, "20290766", "123456")
	var resp struct {
		Data struct {
			List  []model.PublicUser `json:"list"`
			Total int                `json:"total"`
			Page  int                `json:"page"`
			Pages int                `json:"pages"`
		} `json:"data"`
	}
	// 按昵称搜
	if code := getJSON(t, h, "/api/users?q=%E9%9B%A8%E8%90%BD", c, &resp); code != http.StatusOK {
		t.Fatalf("搜索失败 %d", code)
	}
	if len(resp.Data.List) != 1 || resp.Data.List[0].Username != "linyu" {
		t.Fatalf("昵称搜索结果异常: %+v", resp.Data.List)
	}
	// 真实姓名仅管理员可搜：普通用户搜"王俊琦"搜不到 20290780 之外的本人
	outsider := login(t, h, "linyu", "123456")
	resp.Data.List = nil
	getJSON(t, h, "/api/users?q=%E7%8E%8B%E4%BF%8A%E7%90%A6", outsider, &resp)
	for _, u := range resp.Data.List {
		if u.Username == "20290766" {
			t.Fatal("普通用户竟能按真实姓名搜到他人")
		}
	}
	// 管理员能按真实姓名搜到
	admin := login(t, h, "admin", "admin123")
	resp.Data.List = nil
	getJSON(t, h, "/api/users?q=%E7%8E%8B%E4%BF%8A%E7%90%A6", admin, &resp)
	found := false
	for _, u := range resp.Data.List {
		if u.Username == "20290766" {
			found = true
		}
	}
	if !found {
		t.Fatal("管理员按真实姓名没搜到")
	}
	// 仅在线
	resp.Data.List = nil
	getJSON(t, h, "/api/users?online=1", c, &resp)
	for _, u := range resp.Data.List {
		if !u.Online {
			t.Fatal("仅在线筛选混入了离线用户")
		}
	}
	// 分页：每页 2 条，页数按总数向上取整，页间不重复
	resp.Data.List = nil
	getJSON(t, h, "/api/users?page=1&size=2", c, &resp)
	wantPages := (resp.Data.Total + 1) / 2
	if len(resp.Data.List) != 2 || resp.Data.Page != 1 || resp.Data.Pages != wantPages {
		t.Fatalf("分页信息异常: %+v", resp.Data)
	}
	first := resp.Data.List[0].ID
	resp.Data.List = nil
	getJSON(t, h, "/api/users?page=2&size=2", c, &resp)
	for _, u := range resp.Data.List {
		if u.ID == first {
			t.Fatal("两页之间出现重复用户")
		}
	}
}

// 经验流水：签到后记一条，重复签到不记
func TestXPLog(t *testing.T) {
	a, h := newTestAPI(t)
	c := login(t, h, "linyu", "123456")
	u := a.store.ByUsername("linyu")
	if got := a.store.XPLogs(u.ID, 30); len(got) != 0 {
		t.Fatalf("新用户不应有流水: %+v", got)
	}
	req := httptest.NewRequest(http.MethodPost, "/api/checkin", nil)
	req.AddCookie(c)
	h.ServeHTTP(httptest.NewRecorder(), req)
	logs := a.store.XPLogs(u.ID, 30)
	if len(logs) != 1 || logs[0].Amount != model.XPCheckIn || logs[0].Reason != "每日签到" {
		t.Fatalf("签到流水异常: %+v", logs)
	}
	// 同日再签不新增
	req2 := httptest.NewRequest(http.MethodPost, "/api/checkin", nil)
	req2.AddCookie(c)
	h.ServeHTTP(httptest.NewRecorder(), req2)
	if len(a.store.XPLogs(u.ID, 30)) != 1 {
		t.Fatal("重复签到多记了流水")
	}
	// 接口只返回本人流水
	r := httptest.NewRequest(http.MethodGet, "/api/xp-log", nil)
	r.AddCookie(c)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	var resp struct {
		Data []model.XPLog `json:"data"`
	}
	json.Unmarshal(rec.Body.Bytes(), &resp)
	if rec.Code != http.StatusOK || len(resp.Data) != 1 || resp.Data[0].Reason != "每日签到" {
		t.Fatalf("xp-log 接口异常 %d: %s", rec.Code, rec.Body.String())
	}
}

// 登录设备：能看到当前设备、带设备与 IP，踢自己被拒
func TestSessionsAPI(t *testing.T) {
	_, h := newTestAPI(t)
	c := login(t, h, "linyu", "123456")
	var resp struct {
		Data []auth.SessionInfo `json:"data"`
	}
	if code := getJSON(t, h, "/api/sessions", c, &resp); code != http.StatusOK {
		t.Fatalf("会话列表失败 %d", code)
	}
	if len(resp.Data) != 1 || !resp.Data[0].Current || resp.Data[0].Device == "" {
		t.Fatalf("当前设备信息异常: %+v", resp.Data)
	}
	// 不能踢当前设备
	req := httptest.NewRequest(http.MethodDelete, "/api/sessions?id="+resp.Data[0].ID, nil)
	req.AddCookie(c)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("踢当前设备应被拒, got %d", rec.Code)
	}
}

// 个人主页按 ID 直取，不受列表分页上限影响，脱敏规则照旧
func TestUserByIDDirect(t *testing.T) {
	a, h := newTestAPI(t)
	target := a.store.ByUsername("20290766")
	c := login(t, h, "20290780", "123456")
	var resp struct {
		Data struct {
			List  []model.PublicUser `json:"list"`
			Total int                `json:"total"`
		} `json:"data"`
	}
	if code := getJSON(t, h, "/api/users?id="+target.ID, c, &resp); code != http.StatusOK {
		t.Fatalf("按 ID 查询失败 %d", code)
	}
	if resp.Data.Total != 1 || len(resp.Data.List) != 1 || resp.Data.List[0].ID != target.ID {
		t.Fatalf("按 ID 应只返回目标用户: %+v", resp.Data)
	}
	if resp.Data.List[0].RealName != "" || resp.Data.List[0].StudentNo != "" {
		t.Fatalf("按 ID 查询泄露了他人身份字段: %+v", resp.Data.List[0])
	}
	if code := getJSON(t, h, "/api/users?id="+target.ID, nil, nil); code != http.StatusUnauthorized {
		t.Fatalf("匿名按 ID 查询应 401, got %d", code)
	}
}

// 管理员能发站内广播，普通用户不能
func TestAdminNotice(t *testing.T) {
	_, h := newTestAPI(t)
	user := login(t, h, "linyu", "123456")
	admin := login(t, h, "admin", "admin123")

	post := func(c *http.Cookie, title, body string) *httptest.ResponseRecorder {
		b, _ := json.Marshal(map[string]string{"title": title, "body": body})
		req := httptest.NewRequest(http.MethodPost, "/api/notices", bytes.NewReader(b))
		req.AddCookie(c)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec
	}
	if rec := post(user, "偷偷发", "不该成功"); rec.Code != http.StatusForbidden {
		t.Fatalf("普通用户发通知应 403, got %d", rec.Code)
	}
	if rec := post(admin, "", "空标题"); rec.Code != http.StatusBadRequest {
		t.Fatalf("空标题应 400, got %d", rec.Code)
	}
	if rec := post(admin, "银杏黄了", "本周六午后银杏大道见。"); rec.Code != http.StatusOK {
		t.Fatalf("管理员发布应 200, got %d", rec.Code)
	}
	var resp struct {
		Data []struct {
			Title string `json:"title"`
		} `json:"data"`
	}
	if code := getJSON(t, h, "/api/notices", user, &resp); code != http.StatusOK {
		t.Fatalf("读取通知失败 %d", code)
	}
	if len(resp.Data) != 3 || resp.Data[0].Title != "银杏黄了" {
		t.Fatalf("新通知未排在最前: %+v", resp.Data)
	}
}

// 工单：提交、本人可见、他人不可见、管理员看全部
func TestTicketCreateAndScope(t *testing.T) {
	_, h := newTestAPI(t)
	user := login(t, h, "linyu", "123456")
	other := login(t, h, "chenmo", "123456")
	admin := login(t, h, "admin", "admin123")

	post := func(c *http.Cookie, category, content string) *httptest.ResponseRecorder {
		b, _ := json.Marshal(map[string]string{"category": category, "content": content})
		req := httptest.NewRequest(http.MethodPost, "/api/tickets", bytes.NewReader(b))
		req.AddCookie(c)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec
	}
	if rec := post(user, "invalid", "分类不对也要能拦住"); rec.Code != http.StatusBadRequest {
		t.Fatalf("非法分类应 400, got %d", rec.Code)
	}
	if rec := post(user, "feedback", "太短"); rec.Code != http.StatusBadRequest {
		t.Fatalf("过短内容应 400, got %d", rec.Code)
	}
	rec := post(user, "feedback", "登录后头像偶尔加载不出来，麻烦看一下")
	if rec.Code != http.StatusOK {
		t.Fatalf("提交工单失败 %d: %s", rec.Code, rec.Body.String())
	}
	var created struct {
		Data struct {
			ID     string `json:"id"`
			Status string `json:"status"`
		} `json:"data"`
	}
	json.Unmarshal(rec.Body.Bytes(), &created)
	if created.Data.ID == "" || created.Data.Status != "open" {
		t.Fatalf("工单字段异常: %+v", created.Data)
	}
	// 匿名不可读
	if code := getJSON(t, h, "/api/tickets", nil, nil); code != http.StatusUnauthorized {
		t.Fatalf("匿名读工单应 401, got %d", code)
	}
	// 本人能看，他人按 id 查不到
	var one struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if code := getJSON(t, h, "/api/tickets?id="+created.Data.ID, user, &one); code != http.StatusOK || one.Data.ID != created.Data.ID {
		t.Fatalf("本人查工单失败 %d: %s", code, one.Data.ID)
	}
	if code := getJSON(t, h, "/api/tickets?id="+created.Data.ID, other, nil); code != http.StatusNotFound {
		t.Fatalf("他人查工单应 404, got %d", code)
	}
	var mine struct {
		Data struct {
			List []model.Ticket `json:"list"`
		} `json:"data"`
	}
	getJSON(t, h, "/api/tickets", other, &mine)
	if len(mine.Data.List) != 0 {
		t.Fatalf("他人列表混入了别人的工单: %+v", mine.Data.List)
	}
	// 管理员 ?all=1 能看到
	var all struct {
		Data struct {
			List []model.Ticket `json:"list"`
		} `json:"data"`
	}
	getJSON(t, h, "/api/tickets?all=1", admin, &all)
	if len(all.Data.List) != 1 || all.Data.List[0].ID != created.Data.ID {
		t.Fatalf("管理员未看到新工单: %+v", all.Data.List)
	}
	// 普通用户 ?all=1 仍只看自己
	mine.Data.List = nil
	getJSON(t, h, "/api/tickets?all=1", other, &mine)
	if len(mine.Data.List) != 0 {
		t.Fatal("普通用户用 all=1 越权看到了全部工单")
	}
}

// 工单：回复与开关，并给提交人发通知
func TestTicketReplyAndStatus(t *testing.T) {
	a, h := newTestAPI(t)
	user := login(t, h, "linyu", "123456")
	other := login(t, h, "chenmo", "123456")
	admin := login(t, h, "admin", "admin123")
	u := a.store.ByUsername("linyu")

	// 管理员单独登录发一条工单给本人，便于断言通知
	b, _ := json.Marshal(map[string]string{"category": "appeal", "content": "账号信息需要核对一下，麻烦管理员处理"})
	req := httptest.NewRequest(http.MethodPost, "/api/tickets", bytes.NewReader(b))
	req.AddCookie(user)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	var created struct {
		Data model.Ticket `json:"data"`
	}
	json.Unmarshal(rec.Body.Bytes(), &created)
	id := created.Data.ID

	action := func(c *http.Cookie, path string, payload map[string]string) int {
		body, _ := json.Marshal(payload)
		r := httptest.NewRequest(http.MethodPost, path, bytes.NewReader(body))
		r.AddCookie(c)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code
	}
	// 他人不能回复
	if code := action(other, "/api/tickets/reply", map[string]string{"id": id, "content": "乱入"}); code != http.StatusNotFound {
		t.Fatalf("他人回复应 404, got %d", code)
	}
	// 管理员回复
	if code := action(admin, "/api/tickets/reply", map[string]string{"id": id, "content": "已核对，请稍候"}); code != http.StatusOK {
		t.Fatalf("管理员回复失败 %d", code)
	}
	tk, _ := a.store.TicketByID(id)
	if len(tk.Replies) != 1 || tk.Replies[0].Role != "admin" {
		t.Fatalf("回复未写入: %+v", tk.Replies)
	}
	if a.store.UnreadUserNotices(u.ID) != 1 {
		t.Fatal("管理员回复后未通知提交人")
	}
	// 关闭后不能回复
	if code := action(admin, "/api/tickets/status", map[string]string{"id": id, "status": "closed"}); code != http.StatusOK {
		t.Fatalf("关闭失败 %d", code)
	}
	if code := action(user, "/api/tickets/reply", map[string]string{"id": id, "content": "补充一句"}); code != http.StatusConflict {
		t.Fatalf("关闭后回复应 409, got %d", code)
	}
	// 重新打开后可回复
	if code := action(user, "/api/tickets/status", map[string]string{"id": id, "status": "open"}); code != http.StatusOK {
		t.Fatalf("重开失败 %d", code)
	}
	if code := action(user, "/api/tickets/reply", map[string]string{"id": id, "content": "补充一句"}); code != http.StatusOK {
		t.Fatalf("重开后回复失败 %d", code)
	}
	tk, _ = a.store.TicketByID(id)
	if len(tk.Replies) != 2 {
		t.Fatalf("回复条数不对: %d", len(tk.Replies))
	}
}

// 工单：锁定/解锁、事件时间线、权限隔离
func TestTicketLockAndEvents(t *testing.T) {
	a, h := newTestAPI(t)
	user := login(t, h, "linyu", "123456")
	admin := login(t, h, "admin", "admin123")

	b, _ := json.Marshal(map[string]string{"category": "appeal", "content": "账号申诉：需要核对绑定信息，麻烦处理一下"})
	req := httptest.NewRequest(http.MethodPost, "/api/tickets", bytes.NewReader(b))
	req.AddCookie(user)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	var created struct {
		Data model.Ticket `json:"data"`
	}
	json.Unmarshal(rec.Body.Bytes(), &created)
	id := created.Data.ID
	if len(created.Data.Events) != 1 || created.Data.Events[0].Action != "created" {
		t.Fatalf("新建工单应写创建事件: %+v", created.Data.Events)
	}

	action := func(c *http.Cookie, status string) int {
		body, _ := json.Marshal(map[string]string{"id": id, "status": status})
		r := httptest.NewRequest(http.MethodPost, "/api/tickets/status", bytes.NewReader(body))
		r.AddCookie(c)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code
	}
	// 普通用户不能锁定
	if code := action(user, "locked"); code != http.StatusForbidden {
		t.Fatalf("用户锁定应 403, got %d", code)
	}
	// 管理员锁定
	if code := action(admin, "locked"); code != http.StatusOK {
		t.Fatalf("管理员锁定失败 %d", code)
	}
	// 锁定后用户不能回复、不能改状态
	rb, _ := json.Marshal(map[string]string{"id": id, "content": "补充"})
	rr := httptest.NewRequest(http.MethodPost, "/api/tickets/reply", bytes.NewReader(rb))
	rr.AddCookie(user)
	rw := httptest.NewRecorder()
	h.ServeHTTP(rw, rr)
	if rw.Code != http.StatusConflict {
		t.Fatalf("锁定后用户回复应 409, got %d", rw.Code)
	}
	if code := action(user, "closed"); code != http.StatusForbidden {
		t.Fatalf("锁定后用户改状态应 403, got %d", code)
	}
	// 管理员解锁
	if code := action(admin, "open"); code != http.StatusOK {
		t.Fatalf("管理员解锁失败 %d", code)
	}
	tk, _ := a.store.TicketByID(id)
	if tk.Status != "open" || len(tk.Events) != 3 {
		t.Fatalf("事件时间线不对: status=%s events=%+v", tk.Status, tk.Events)
	}
	if tk.Events[1].Action != "locked" || tk.Events[2].Action != "unlocked" {
		t.Fatalf("事件顺序不对: %+v", tk.Events)
	}
	// 解锁后用户可回复
	rr = httptest.NewRequest(http.MethodPost, "/api/tickets/reply", bytes.NewReader(rb))
	rr.AddCookie(user)
	rw = httptest.NewRecorder()
	h.ServeHTTP(rw, rr)
	if rw.Code != http.StatusOK {
		t.Fatalf("解锁后用户回复失败 %d", rw.Code)
	}
}

// 工单：筛选、搜索、分页
func TestTicketFilterAndPaging(t *testing.T) {
	a, h := newTestAPI(t)
	user := login(t, h, "linyu", "123456")
	admin := login(t, h, "admin", "admin123")

	for i, c := range []string{
		`{"category":"feedback","content":"头像加载偶尔失败的问题需要排查"}`,
		`{"category":"suggestion","content":"希望增加按年级筛选成员的功能"}`,
		`{"category":"appeal","content":"账号申诉核对绑定信息"}`,
		`{"category":"feedback","content":"移动端底部导航间距略挤，建议调整"}`,
	} {
		_ = i
		req := httptest.NewRequest(http.MethodPost, "/api/tickets", bytes.NewReader([]byte(c)))
		req.AddCookie(user)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("建单失败 %d", rec.Code)
		}
	}
	// 关掉一条，测状态筛选
	var all struct {
		Data struct {
			List []model.Ticket `json:"list"`
		} `json:"data"`
	}
	getJSON(t, h, "/api/tickets?all=1", admin, &all)
	if len(all.Data.List) != 4 {
		t.Fatalf("应有 4 条工单, got %d", len(all.Data.List))
	}
	body, _ := json.Marshal(map[string]string{"id": all.Data.List[0].ID, "status": "closed"})
	req := httptest.NewRequest(http.MethodPost, "/api/tickets/status", bytes.NewReader(body))
	req.AddCookie(admin)
	h.ServeHTTP(httptest.NewRecorder(), req)

	var res struct {
		Data struct {
			List  []model.Ticket `json:"list"`
			Total int            `json:"total"`
		} `json:"data"`
	}
	// 分类筛选
	getJSON(t, h, "/api/tickets?all=1&category=feedback", admin, &res)
	if res.Data.Total != 2 {
		t.Fatalf("feedback 应 2 条, got %d", res.Data.Total)
	}
	// 状态筛选
	getJSON(t, h, "/api/tickets?all=1&status=closed", admin, &res)
	if res.Data.Total != 1 {
		t.Fatalf("closed 应 1 条, got %d", res.Data.Total)
	}
	// 关键词搜索
	getJSON(t, h, "/api/tickets?all=1&q="+url.QueryEscape("年级"), admin, &res)
	if res.Data.Total != 1 || !strings.Contains(res.Data.List[0].Content, "年级") {
		t.Fatalf("搜索结果不对: %+v", res.Data)
	}
	// 分页
	getJSON(t, h, "/api/tickets?all=1&page=1&size=2", admin, &res)
	if res.Data.Total != 4 || len(res.Data.List) != 2 {
		t.Fatalf("分页不对: total=%d len=%d", res.Data.Total, len(res.Data.List))
	}
	getJSON(t, h, "/api/tickets?all=1&page=3&size=2", admin, &res)
	if len(res.Data.List) != 0 {
		t.Fatalf("第三页应为空, got %d", len(res.Data.List))
	}
	_ = a
}
