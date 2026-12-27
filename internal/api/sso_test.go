package api

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"ginkgo/internal/auth"
	"ginkgo/internal/model"
	"ginkgo/internal/store"
)

func TestDeriveClass(t *testing.T) {
	cases := []struct {
		no, grad, class string
	}{
		{"20290766", "2029", "7班"},
		{"20290105", "2029", "1班"},
		{"20291012", "2029", "10班"},
		{"wjq0411", "", ""},
		{"2029076", "", ""},
		{"", "", ""},
	}
	for _, c := range cases {
		grad, class := deriveClass(c.no)
		if grad != c.grad || class != c.class {
			t.Errorf("deriveClass(%q) = (%q,%q), want (%q,%q)", c.no, grad, class, c.grad, c.class)
		}
	}
}

// 一人一档：nm-account 的用户名与 Ginkgo 学号账号不同，靠学号落到同一份档案；
// 权威字段同步覆盖，社区字段（昵称/XP）保留，角色只升不降。
func TestSyncSSOByStudentNo(t *testing.T) {
	st, err := store.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	// seed 里已有 20290766 学号账号，模拟管理员调整过的既有档案
	u := st.ByUsername("20290766")
	u.RealName = "旧姓名"
	u.Nickname = "小琦"
	u.Role = model.RoleAdmin
	u.XP = 3960
	if err := st.Save(); err != nil {
		t.Fatal(err)
	}
	// nm-account 侧的 userinfo 给的是用户名 wjq0411 + 学号 20290766 + 老师角色
	info := &SSOUser{
		Username: "wjq0411", RealName: "王俊琦", StudentNo: "20290766", Role: model.RoleTeacher,
	}
	grad, class := deriveClass(info.StudentNo)
	found := st.ByStudentNo(info.StudentNo)
	if found == nil || found.ID != u.ID {
		t.Fatalf("学号未匹配到既有账号: %+v", found)
	}
	if err := st.SyncSSO(found.ID, info.RealName, info.StudentNo, grad, class, info.Role, "", false); err != nil {
		t.Fatal(err)
	}
	got := st.ByID(u.ID)
	if got.RealName != "王俊琦" || got.GradYear != "2029" || got.ClassName != "7班" {
		t.Fatalf("权威字段未同步: %+v", got)
	}
	if got.Nickname != "小琦" || got.XP != 3960 {
		t.Fatalf("社区字段被误改: %+v", got)
	}
	if got.Role != model.RoleAdmin {
		t.Fatalf("管理员不应被身份源的老师角色降级, got %q", got.Role)
	}
	// 身份源给管理员时可提升学生账号
	student := st.ByUsername("20290780")
	if err := st.SyncSSO(student.ID, "赵毓诚", "20290780", "2029", "7班", model.RoleAdmin, "", false); err != nil {
		t.Fatal(err)
	}
	if st.ByID(student.ID).Role != model.RoleAdmin {
		t.Fatal("管理员角色未能同步提升")
	}
}

// 用假 IdP 跑完整的 SSO 回调，验证从 userinfo 到建档/同步与会话建立的链路。
func TestSSOCallbackOneAccount(t *testing.T) {
	t.Setenv("GINKGO_SSO_ENABLED", "true")
	t.Setenv("GINKGO_SSO_ISSUER", "https://idp.test")
	t.Setenv("GINKGO_SSO_CLIENT_SECRET", "secret")
	t.Setenv("GINKGO_SSO_REDIRECT_URL", "https://nymf.top/api/sso/callback")

	idp := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/oauth/token":
			w.Header().Set("Content-Type", "application/json")
			w.Write([]byte(`{"access_token":"tok-1","token_type":"Bearer"}`))
		case "/oauth/userinfo":
			if r.Header.Get("Authorization") != "Bearer tok-1" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			w.Write([]byte(`{"sub":"73","username":"wjq0411","real_name":"王俊琦","student_no":"20290766","role":"teacher"}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer idp.Close()

	st, err := store.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	existing := st.ByUsername("20290766")
	existing.Role = model.RoleAdmin
	existing.XP = 120
	if err := st.Save(); err != nil {
		t.Fatal(err)
	}
	before := st.Count()
	a, err := New(st, auth.NewSessionManager(time.Hour), t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	a.sso.Issuer = idp.URL
	a.sso.http = idp.Client()
	mux := http.NewServeMux()
	a.Register(mux)

	// 走 state cookie + callback
	state := "teststate"
	req := httptest.NewRequest(http.MethodGet, "/api/sso/callback?code=c&state="+state, nil)
	req.AddCookie(&http.Cookie{Name: "ginkgo_sso_state", Value: state})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusFound || rec.Header().Get("Location") != "/dashboard" {
		t.Fatalf("回调未跳仪表盘: %d %s", rec.Code, rec.Header().Get("Location"))
	}
	if st.Count() != before {
		t.Fatalf("出现一人两号: before=%d after=%d", before, st.Count())
	}
	got := st.ByID(existing.ID)
	if got.RealName != "王俊琦" || got.GradYear != "2029" || got.ClassName != "7班" || got.XP != 120 || got.Role != model.RoleAdmin {
		t.Fatalf("档案同步异常: %+v", got)
	}
}

// 当前只开放学生与管理员两档：身份源返回预留的 teacher 时，新建账号仍为学生。
func TestTeacherRoleDisabled(t *testing.T) {
	if model.EnableTeacher {
		t.Skip("已启用 teacher 角色")
	}
	st, err := store.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := st.SyncSSO(st.ByUsername("chenmo").ID, "陈默", "20290711", "2029", "7班", model.RoleTeacher, "", false); err != nil {
		t.Fatal(err)
	}
	if got := st.ByUsername("chenmo").Role; got != model.RoleUser {
		t.Fatalf("teacher 未启用时不应授予老师角色, got %q", got)
	}
}

// 老师（teacher）具备日常管理权限：发通知、审核申请、查看/处理全部工单；
// 但不能锁定/解锁工单（保留给后续邀请教职工时启用）。
func TestTeacherPermissions(t *testing.T) {
	st, err := store.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	a, err := New(st, auth.NewSessionManager(time.Hour), t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	a.Register(mux)

	teacher := st.ByUsername("linyu")
	teacher.Role = model.RoleTeacher
	if err := st.Save(); err != nil {
		t.Fatal(err)
	}
	tc := login(t, mux, "linyu", "123456")
	sc := login(t, mux, "chenmo", "123456")
	ac := login(t, mux, "admin", "admin123")

	// 老师可发通知
	if rec := postJSON(t, mux, "/api/notices", tc, map[string]string{"title": "考试安排", "body": "周五下午"}); rec.Code != http.StatusOK {
		t.Fatalf("老师发通知应 200, got %d: %s", rec.Code, rec.Body.String())
	}
	// 老师可按学号/真名搜索用户
	var usersResp struct {
		Data struct {
			List []model.PublicUser `json:"list"`
		} `json:"data"`
	}
	if code := getJSON(t, mux, "/api/users?q=202907", tc, &usersResp); code != http.StatusOK {
		t.Fatalf("老师查用户应 200, got %d", code)
	}
	if len(usersResp.Data.List) == 0 || usersResp.Data.List[0].StudentNo == "" {
		t.Fatalf("老师应能看到学号身份字段: %+v", usersResp.Data.List)
	}
	// 学生建工单，老师可回复、改状态，但不能锁定
	rec := postJSON(t, mux, "/api/tickets", sc, map[string]string{"category": "feedback", "content": "登录页按钮错位"})
	if rec.Code != http.StatusOK {
		t.Fatalf("学生建工单失败: %d", rec.Code)
	}
	var created struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	json.Unmarshal(rec.Body.Bytes(), &created)
	id := created.Data.ID

	if rec := postJSON(t, mux, "/api/tickets/reply", tc, map[string]string{"id": id, "content": "已收到"}); rec.Code != http.StatusOK {
		t.Fatalf("老师回复工单应 200, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec := postJSON(t, mux, "/api/tickets/status", tc, map[string]string{"id": id, "status": "closed"}); rec.Code != http.StatusOK {
		t.Fatalf("老师关闭工单应 200, got %d: %s", rec.Code, rec.Body.String())
	}
	if rec := postJSON(t, mux, "/api/tickets/status", tc, map[string]string{"id": id, "status": "locked"}); rec.Code != http.StatusForbidden {
		t.Fatalf("老师锁定工单应 403, got %d", rec.Code)
	}
	// 管理员可锁定
	if rec := postJSON(t, mux, "/api/tickets/status", ac, map[string]string{"id": id, "status": "locked"}); rec.Code != http.StatusOK {
		t.Fatalf("管理员锁定工单应 200, got %d", rec.Code)
	}
}

func postJSON(t *testing.T, h http.Handler, path string, c *http.Cookie, body interface{}) *httptest.ResponseRecorder {
	t.Helper()
	b, _ := json.Marshal(body)
	req := httptest.NewRequest(http.MethodPost, path, bytes.NewReader(b))
	if c != nil {
		req.AddCookie(c)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

// 外校试点：userinfo 不带学号但带 school_id / is_rep，按用户名建档并同步学校标识。
func TestSSOCallbackPilotSchool(t *testing.T) {
	t.Setenv("GINKGO_SSO_ENABLED", "true")
	t.Setenv("GINKGO_SSO_ISSUER", "https://idp.test")
	t.Setenv("GINKGO_SSO_CLIENT_SECRET", "secret")
	t.Setenv("GINKGO_SSO_REDIRECT_URL", "https://nymf.top/api/sso/callback")

	idp := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/oauth/token":
			w.Header().Set("Content-Type", "application/json")
			w.Write([]byte(`{"access_token":"tok-pilot","token_type":"Bearer"}`))
		case "/oauth/userinfo":
			w.Header().Set("Content-Type", "application/json")
			w.Write([]byte(`{"sub":"101","username":"Tigercrl","real_name":"复附负责人","role":"user","school_id":"fdfz","is_rep":true}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer idp.Close()

	st, err := store.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	a, err := New(st, auth.NewSessionManager(time.Hour), t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	a.sso.Issuer = idp.URL
	a.sso.http = idp.Client()
	mux := http.NewServeMux()
	a.Register(mux)

	state := "pilotstate"
	req := httptest.NewRequest(http.MethodGet, "/api/sso/callback?code=c&state="+state, nil)
	req.AddCookie(&http.Cookie{Name: "ginkgo_sso_state", Value: state})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusFound || rec.Header().Get("Location") != "/dashboard" {
		t.Fatalf("回调未跳仪表盘: %d %s", rec.Code, rec.Header().Get("Location"))
	}
	got := st.ByUsername("Tigercrl")
	if got == nil {
		t.Fatal("外校账号未建档")
	}
	if got.SchoolID != "fdfz" || !got.IsRep || got.StudentNo != "" || got.GradYear != "" || got.ClassName != "" {
		t.Fatalf("外校身份字段同步异常: %+v", got)
	}
}
