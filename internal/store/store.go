// Package store 负责用户与通知的 JSON 文件持久化。
package store

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"ginkgo/internal/auth"
	"ginkgo/internal/model"
)

// ErrHandleTaken 表示 @handle 已被其他用户占用。
var ErrHandleTaken = errors.New("handle 已被占用")

// Store 是并发安全的 JSON 文件存储。
type Store struct {
	mu            sync.RWMutex
	dataDir       string
	users         map[string]*model.User
	notices       []model.Notice
	userNotices   []model.UserNotice
	requests      []model.ChangeRequest
	xpLogs        []model.XPLog
	tickets       []model.Ticket
	follows       []model.Follow
	visits        []model.Visit
	lastTouchSave time.Time // 上次因心跳落盘的时间，用来给高频心跳节流
}

// New 打开 dataDir 下的 users.json / notices.json；文件不存在时写入演示数据。
func New(dataDir string) (*Store, error) {
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		return nil, err
	}
	s := &Store{dataDir: dataDir}
	if err := s.load(); err != nil {
		return nil, err
	}
	if len(s.users) == 0 {
		if err := s.seed(); err != nil {
			return nil, err
		}
	}
	if os.Getenv("GINKGO_ENV") == "production" {
		if err := s.rejectWeakPasswords(); err != nil {
			return nil, err
		}
	}
	return s, nil
}

func (s *Store) rejectWeakPasswords() error {
	weak := []string{"admin123", "123456"}
	for _, u := range s.users {
		for _, p := range weak {
			if auth.VerifyPassword(u.PasswordHash, p) {
				return fmt.Errorf("账号 %s 仍在使用演示弱口令，禁止以生产模式启动", u.Username)
			}
		}
	}
	return nil
}

func (s *Store) usersFile() string       { return filepath.Join(s.dataDir, "users.json") }
func (s *Store) noticesFile() string     { return filepath.Join(s.dataDir, "notices.json") }
func (s *Store) userNoticesFile() string { return filepath.Join(s.dataDir, "user_notices.json") }
func (s *Store) requestsFile() string    { return filepath.Join(s.dataDir, "requests.json") }
func (s *Store) xpLogsFile() string      { return filepath.Join(s.dataDir, "xp_logs.json") }
func (s *Store) ticketsFile() string     { return filepath.Join(s.dataDir, "tickets.json") }
func (s *Store) followsFile() string     { return filepath.Join(s.dataDir, "follows.json") }
func (s *Store) visitsFile() string      { return filepath.Join(s.dataDir, "visits.json") }

func (s *Store) load() error {
	s.users = make(map[string]*model.User)
	if b, err := os.ReadFile(s.usersFile()); err == nil && len(b) > 0 {
		var list []*model.User
		if err := json.Unmarshal(b, &list); err != nil {
			return err
		}
		for _, u := range list {
			s.users[u.ID] = u
		}
	}
	s.notices = []model.Notice{}
	if b, err := os.ReadFile(s.noticesFile()); err == nil && len(b) > 0 {
		if err := json.Unmarshal(b, &s.notices); err != nil {
			return err
		}
	}
	s.userNotices = []model.UserNotice{}
	if b, err := os.ReadFile(s.userNoticesFile()); err == nil && len(b) > 0 {
		if err := json.Unmarshal(b, &s.userNotices); err != nil {
			return err
		}
	}
	s.requests = []model.ChangeRequest{}
	if b, err := os.ReadFile(s.requestsFile()); err == nil && len(b) > 0 {
		if err := json.Unmarshal(b, &s.requests); err != nil {
			return err
		}
	}
	s.xpLogs = []model.XPLog{}
	if b, err := os.ReadFile(s.xpLogsFile()); err == nil && len(b) > 0 {
		if err := json.Unmarshal(b, &s.xpLogs); err != nil {
			return err
		}
	}
	s.tickets = []model.Ticket{}
	if b, err := os.ReadFile(s.ticketsFile()); err == nil && len(b) > 0 {
		if err := json.Unmarshal(b, &s.tickets); err != nil {
			return err
		}
	}
	s.follows = []model.Follow{}
	if b, err := os.ReadFile(s.followsFile()); err == nil && len(b) > 0 {
		if err := json.Unmarshal(b, &s.follows); err != nil {
			return err
		}
	}
	s.visits = []model.Visit{}
	if b, err := os.ReadFile(s.visitsFile()); err == nil && len(b) > 0 {
		if err := json.Unmarshal(b, &s.visits); err != nil {
			return err
		}
	}
	return nil
}

// writeJSON 写临时文件再改名，避免中途退出留下半个 json。
func writeJSON(path string, v interface{}) error {
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func (s *Store) saveUsers() error {
	list := make([]*model.User, 0, len(s.users))
	for _, u := range s.users {
		list = append(list, u)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].CreatedAt < list[j].CreatedAt })
	return writeJSON(s.usersFile(), list)
}

func (s *Store) saveNotices() error {
	return writeJSON(s.noticesFile(), s.notices)
}

func (s *Store) saveUserNotices() error {
	return writeJSON(s.userNoticesFile(), s.userNotices)
}

func (s *Store) saveRequests() error {
	return writeJSON(s.requestsFile(), s.requests)
}

func (s *Store) saveXPLogs() error {
	return writeJSON(s.xpLogsFile(), s.xpLogs)
}

func (s *Store) saveTickets() error {
	return writeJSON(s.ticketsFile(), s.tickets)
}

func (s *Store) saveFollows() error {
	return writeJSON(s.followsFile(), s.follows)
}

func (s *Store) saveVisits() error {
	return writeJSON(s.visitsFile(), s.visits)
}

func (s *Store) seed() error {
	now := time.Now().Format(time.RFC3339)
	// 生产模式：不写任何演示账号，只建一个管理员，密码必须外部注入且 ≥12 位。
	if os.Getenv("GINKGO_ENV") == "production" {
		pwd := os.Getenv("GINKGO_ADMIN_PASSWORD")
		if len(pwd) < 12 {
			return fmt.Errorf("生产环境须设置 GINKGO_ADMIN_PASSWORD（≥12 位）")
		}
		hash, err := auth.HashPassword(pwd)
		if err != nil {
			return err
		}
		u := &model.User{
			ID: newID(), Username: "admin", RealName: "管理员", Nickname: "管理员",
			PasswordHash: hash, Role: "admin", CreatedAt: now,
		}
		s.users[u.ID] = u
		s.notices = []model.Notice{
			{ID: newID(), Title: "欢迎来到南苑银杏", Body: "站点已上线。", CreatedAt: now},
		}
		if err := s.saveNotices(); err != nil {
			return err
		}
		return s.saveUsers()
	}
	// 开发/演示模式：保留原有演示数据；可用 GINKGO_SEED_PASSWORD 覆盖弱口令。
	override := os.Getenv("GINKGO_SEED_PASSWORD")
	adminPass, demoPass := "admin123", "123456"
	if override != "" {
		adminPass, demoPass = override, override
	}
	demos := []struct {
		username, real, nick, handle, sig, grad, class, campus, studentNo, role, pass string
	}{
		{"admin", "管理员", "银杏管理员", "admin", "南苑银杏，维护中", "2029", "7班", "总校", "", "admin", adminPass},
		{"linyu", "林雨", "雨落银杏", "linyu", "热爱代码与咖啡", "2029", "7班", "总校", "", "user", demoPass},
		{"chenmo", "陈默", "沉默是金", "chenmo", "安静地做点事", "2029", "7班", "分校", "", "user", demoPass},
		{"zhaoyang", "赵阳", "暖阳", "yang", "向阳而生", "2029", "7班", "总校", "", "user", demoPass},
		{"20290766", "王俊琦", "20290766", "", "", "2029", "7班", "总校", "20290766", "user", demoPass},
		{"20290780", "赵毓诚", "20290780", "", "", "2029", "7班", "总校", "20290780", "user", demoPass},
		{"nanyuan_official", "南苑银杏官方", "南苑银杏", "nanyuan_official", "南苑银杏官方账号", "2029", "7班", "总校", "", "user", demoPass},
	}
	for i, d := range demos {
		hash, err := auth.HashPassword(d.pass)
		if err != nil {
			return err
		}
		// 演示数据里让一半人在线，另一半的时间戳过期，方便看出状态区分
		lastSeen := now
		if i%2 != 0 {
			lastSeen = time.Now().Add(-10 * time.Minute).Format(time.RFC3339)
		}
		u := &model.User{
			ID:           newID(),
			Username:     d.username,
			RealName:     d.real,
			Nickname:     d.nick,
			Handle:       d.handle,
			Signature:    d.sig,
			GradYear:     d.grad,
			ClassName:    d.class,
			Campus:       d.campus,
			StudentNo:    d.studentNo,
			PasswordHash: hash,
			Role:         d.role,
			XP:           120 * (i + 1),
			LastSeen:     lastSeen,
			CreatedAt:    now,
		}
		s.users[u.ID] = u
	}
	s.notices = []model.Notice{
		{ID: newID(), Title: "欢迎来到南苑银杏", Body: "这是 Ginkgo 的第一条站内通知。", CreatedAt: now},
		{ID: newID(), Title: "资料可自定义", Body: "到设置页修改头像、昵称、@handle 和签名吧。", CreatedAt: now},
	}
	if err := s.saveNotices(); err != nil {
		return err
	}
	return s.saveUsers()
}

func newID() string {
	b := make([]byte, 8)
	if _, err := rand.Read(b); err != nil {
		return time.Now().Format("20060102150405.000000000")
	}
	return hex.EncodeToString(b)
}

// --- 用户查询 ---

// All 返回所有用户的公共视图，按创建时间排序。
func (s *Store) All() []model.PublicUser {
	s.mu.RLock()
	defer s.mu.RUnlock()
	list := make([]*model.User, 0, len(s.users))
	for _, u := range s.users {
		list = append(list, u)
	}
	sort.SliceStable(list, func(i, j int) bool {
		if list[i].CreatedAt != list[j].CreatedAt {
			return list[i].CreatedAt < list[j].CreatedAt
		}
		return list[i].Username < list[j].Username
	})
	followers, following := map[string]int{}, map[string]int{}
	for _, f := range s.follows {
		following[f.From]++
		followers[f.To]++
	}
	out := make([]model.PublicUser, 0, len(list))
	for _, u := range list {
		pu := u.Public()
		pu.Followers = followers[u.ID]
		pu.Following = following[u.ID]
		out = append(out, pu)
	}
	return out
}

// Public 返回单个用户的公开视图，补齐实时关注/粉丝计数。
func (s *Store) Public(id string) model.PublicUser {
	s.mu.RLock()
	defer s.mu.RUnlock()
	u := s.users[id]
	if u == nil {
		return model.PublicUser{}
	}
	pu := u.Public()
	for _, f := range s.follows {
		if f.From == id {
			pu.Following++
		}
		if f.To == id {
			pu.Followers++
		}
	}
	return pu
}

// ByID 返回用户的可写指针（调用方需持有写权限语义，由 API 层在修改后调用 Save）。
func (s *Store) ByID(id string) *model.User {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.users[id]
}

// ByUsername 按用户名查找用户。
func (s *Store) ByUsername(username string) *model.User {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, u := range s.users {
		if u.Username == username {
			return u
		}
	}
	return nil
}

// ByStudentNo 按学号查找用户（空学号不参与匹配）。
func (s *Store) ByStudentNo(studentNo string) *model.User {
	if studentNo == "" {
		return nil
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, u := range s.users {
		if u.StudentNo == studentNo {
			return u
		}
	}
	return nil
}

// SyncSSO 把统一身份源下发的权威字段同步到本地账号，只改身份字段，
// 不碰昵称/签名/头像/XP 等社区数据。role 只升不降，避免身份源尚未配置
// 老师/管理员时把本地已有权限降级。
func (s *Store) SyncSSO(id, realName, studentNo, gradYear, className, role, schoolID string, isRep bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	u := s.users[id]
	if u == nil {
		return os.ErrNotExist
	}
	if realName != "" {
		u.RealName = realName
	}
	if studentNo != "" {
		u.StudentNo = studentNo
	}
	if gradYear != "" {
		u.GradYear = gradYear
	}
	if className != "" {
		u.ClassName = className
	}
	if schoolID != "" {
		u.SchoolID = schoolID
	}
	u.IsRep = isRep
	// 角色只升不降，且收敛到当前开放的档位。
	if next := model.NormalizeRole(role); next == model.RoleAdmin ||
		(next == model.RoleTeacher && u.Role != model.RoleAdmin) {
		u.Role = next
	}
	return s.saveUsers()
}

// ByHandle 按 @handle 查找用户（空 handle 不参与唯一性判定）。
func (s *Store) ByHandle(handle string) *model.User {
	if handle == "" {
		return nil
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, u := range s.users {
		if u.Handle == handle {
			return u
		}
	}
	return nil
}

// Add 新增用户并落盘。
func (s *Store) Add(u *model.User) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if u.ID == "" {
		u.ID = newID()
	}
	if u.CreatedAt == "" {
		u.CreatedAt = time.Now().Format(time.RFC3339)
	}
	s.users[u.ID] = u
	return s.saveUsers()
}

// Save 将内存中的用户变更落盘（调用方先通过 ByID 取得指针并修改）。
func (s *Store) Save() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.saveUsers()
}

// UpdateProfile 在锁内更新可改资料字段，并校验 handle 全局唯一。
func (s *Store) UpdateProfile(id, nickname, signature, handle string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	u := s.users[id]
	if u == nil {
		return os.ErrNotExist
	}
	if handle != "" {
		for _, other := range s.users {
			if other.ID != id && other.Handle == handle {
				return ErrHandleTaken
			}
		}
	}
	u.Nickname = nickname
	u.Signature = signature
	u.Handle = handle
	return s.saveUsers()
}

// SetAvatar 更新用户头像文件名并落盘。
func (s *Store) SetAvatar(id, avatar string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	u := s.users[id]
	if u == nil {
		return os.ErrNotExist
	}
	u.Avatar = avatar
	return s.saveUsers()
}

// Touch 把用户的最后活跃时间刷到当前，心跳和登录都走它。
// 心跳每 30 秒一次，每次全量重写 users.json 会拖慢登录、改资料这些写操作。
// 内存里的时间每次都更，落盘最多 60 秒一次；真崩了重启后心跳也会补回来。
func (s *Store) Touch(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	u := s.users[id]
	if u == nil {
		return os.ErrNotExist
	}
	u.LastSeen = time.Now().Format(time.RFC3339)
	if time.Since(s.lastTouchSave) < 60*time.Second {
		return nil
	}
	if err := s.saveUsers(); err != nil {
		return err
	}
	s.lastTouchSave = time.Now()
	return nil
}

// Offline 立即让用户离线：把最后活跃时间清掉。
func (s *Store) Offline(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	u := s.users[id]
	if u == nil {
		return os.ErrNotExist
	}
	u.LastSeen = ""
	return s.saveUsers()
}

// addXP 加经验并记一条流水，调用方需持有写锁。等级由 XP 派生。
func (s *Store) addXP(u *model.User, amount int, reason string) {
	u.XP += amount
	s.xpLogs = append(s.xpLogs, model.XPLog{
		ID: newID(), UserID: u.ID, Amount: amount, Reason: reason,
		CreatedAt: time.Now().Format(time.RFC3339),
	})
}

// CheckIn 签到：同一天只能签一次，连续签到额外给经验。
// 返回本次经验、连续天数、是否已签过。
func (s *Store) CheckIn(id string) (gain, streak int, already bool, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	u := s.users[id]
	if u == nil {
		return 0, 0, false, os.ErrNotExist
	}
	today := time.Now().Format("2006-01-02")
	if u.CheckInDate == today {
		return 0, u.Streak, true, nil
	}
	yesterday := time.Now().AddDate(0, 0, -1).Format("2006-01-02")
	if u.CheckInDate == yesterday {
		u.Streak++
	} else {
		u.Streak = 1
	}
	extra := u.Streak - 1
	if extra > 7 {
		extra = 7
	}
	gain = model.XPCheckIn + extra*model.XPStreakBonus
	s.addXP(u, gain, "每日签到")
	u.CheckInDate = today
	if err = s.saveUsers(); err != nil {
		return gain, u.Streak, false, err
	}
	return gain, u.Streak, false, s.saveXPLogs()
}

// RewardProfile 在某项资料首次填写时给一次经验，避免反复改刷分。
func (s *Store) RewardProfile(id, field, value string) error {
	if value == "" {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	u := s.users[id]
	if u == nil {
		return os.ErrNotExist
	}
	switch field {
	case "avatar":
		if u.Avatar != "" {
			return nil
		}
	case "banner":
		if u.Banner != "" {
			return nil
		}
	case "signature":
		if u.Signature != "" {
			return nil
		}
	case "handle":
		if u.Handle != "" {
			return nil
		}
	default:
		return nil
	}
	s.addXP(u, model.XPProfileDone, "首次填写"+profileFieldLabel(field))
	if err := s.saveUsers(); err != nil {
		return err
	}
	return s.saveXPLogs()
}

func profileFieldLabel(field string) string {
	labels := map[string]string{
		"avatar": "头像", "banner": "背景图", "signature": "个性签名", "handle": "@handle",
	}
	if v, ok := labels[field]; ok {
		return v
	}
	return field
}

// SetPassword 更新用户密码哈希并落盘。
func (s *Store) SetPassword(id, hash string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	u := s.users[id]
	if u == nil {
		return os.ErrNotExist
	}
	u.PasswordHash = hash
	return s.saveUsers()
}

// SetBanner 更新用户背景图文件名并落盘。
func (s *Store) SetBanner(id, banner string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	u := s.users[id]
	if u == nil {
		return os.ErrNotExist
	}
	u.Banner = banner
	return s.saveUsers()
}

// AddNotice 新增一条站内广播，最新的排在最前。
func (s *Store) AddNotice(title, body string) (model.Notice, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	n := model.Notice{
		ID: newID(), Title: title, Body: body,
		CreatedAt: time.Now().Format(time.RFC3339),
	}
	s.notices = append([]model.Notice{n}, s.notices...)
	return n, s.saveNotices()
}

// Notices 返回全部广播通知。
func (s *Store) Notices() []model.Notice {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.Notice, len(s.notices))
	copy(out, s.notices)
	return out
}

// UserNotices 返回某人的个人通知，按时间倒序。
func (s *Store) UserNotices(userID string) []model.UserNotice {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := []model.UserNotice{}
	for _, n := range s.userNotices {
		if n.UserID == userID {
			out = append(out, n)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt > out[j].CreatedAt })
	return out
}

// XPLogs 返回某人的经验流水，按时间倒序，最多 limit 条。
func (s *Store) XPLogs(userID string, limit int) []model.XPLog {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := []model.XPLog{}
	for _, l := range s.xpLogs {
		if l.UserID == userID {
			out = append(out, l)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt > out[j].CreatedAt })
	if limit > 0 && len(out) > limit {
		out = out[:limit]
	}
	return out
}

// UnreadUserNotices 返回某人未读通知数。
func (s *Store) UnreadUserNotices(userID string) int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	n := 0
	for _, notice := range s.userNotices {
		if notice.UserID == userID && !notice.Read {
			n++
		}
	}
	return n
}

// MarkUserNoticesRead 把某人全部通知标为已读。
func (s *Store) MarkUserNoticesRead(userID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	changed := false
	for i := range s.userNotices {
		if s.userNotices[i].UserID == userID && !s.userNotices[i].Read {
			s.userNotices[i].Read = true
			changed = true
		}
	}
	if !changed {
		return nil
	}
	return s.saveUserNotices()
}

// AddRequest 新增一条字段修改申请并落盘。
func (s *Store) AddRequest(req *model.ChangeRequest) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if req.ID == "" {
		req.ID = newID()
	}
	if req.CreatedAt == "" {
		req.CreatedAt = time.Now().Format(time.RFC3339)
	}
	if req.Status == "" {
		req.Status = "pending"
	}
	s.requests = append(s.requests, *req)
	return s.saveRequests()
}

// RequestsForUser 返回某用户的全部申请（按创建时间倒序）。
func (s *Store) RequestsForUser(userID string) []model.ChangeRequest {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := []model.ChangeRequest{}
	for _, r := range s.requests {
		if r.UserID == userID {
			out = append(out, r)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt > out[j].CreatedAt })
	return out
}

// AllRequests 返回全部申请（按创建时间倒序）。
func (s *Store) AllRequests() []model.ChangeRequest {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.ChangeRequest, len(s.requests))
	copy(out, s.requests)
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt > out[j].CreatedAt })
	return out
}

// RequestByID 返回指定申请。
func (s *Store) RequestByID(id string) (model.ChangeRequest, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, r := range s.requests {
		if r.ID == id {
			return r, true
		}
	}
	return model.ChangeRequest{}, false
}

// ReviewRequest 审核申请：若 approve 为真，先 applicant 的字段应用 NewValue，再更新状态。
// 两步在同一把写锁内完成，避免中间态。
func (s *Store) ReviewRequest(id, status, note string, approve bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	idx := -1
	for i := range s.requests {
		if s.requests[i].ID == id {
			idx = i
			break
		}
	}
	if idx < 0 {
		return os.ErrNotExist
	}
	r := &s.requests[idx]
	if r.Status != "pending" {
		return errors.New("该申请已处理")
	}
	if approve {
		u := s.users[r.UserID]
		if u == nil {
			return os.ErrNotExist
		}
		switch r.Field {
		case "realName":
			u.RealName = r.NewValue
		case "gradYear":
			u.GradYear = r.NewValue
		case "className":
			u.ClassName = r.NewValue
		case "campus":
			u.Campus = r.NewValue
		case "studentNo":
			u.StudentNo = r.NewValue
		default:
			return errors.New("未知字段")
		}
		s.addXP(u, model.XPRequestPass, "资料申请通过")
		if err := s.saveUsers(); err != nil {
			return err
		}
		if err := s.saveXPLogs(); err != nil {
			return err
		}
	}
	r.Status = status
	r.ReviewNote = note
	r.ReviewedAt = time.Now().Format(time.RFC3339)
	// 审核结果推给本人，通过和拒绝都发
	title, body := "资料申请未通过", "你提交的「"+fieldLabel(r.Field)+"」申请未通过。"
	if approve {
		title, body = "资料申请已通过", "你提交的「"+fieldLabel(r.Field)+"」申请已通过，已更新为 "+r.NewValue+"。"
	}
	s.userNotices = append(s.userNotices, model.UserNotice{
		ID: newID(), UserID: r.UserID, Title: title, Body: body,
		Kind: "review", CreatedAt: time.Now().Format(time.RFC3339),
	})
	if err := s.saveUserNotices(); err != nil {
		return err
	}
	return s.saveRequests()
}

func fieldLabel(field string) string {
	labels := map[string]string{
		"realName": "真实姓名", "gradYear": "毕业届", "className": "班级",
		"campus": "分校", "studentNo": "学号",
	}
	if v, ok := labels[field]; ok {
		return v
	}
	return field
}

// Count 返回用户总数。
func (s *Store) Count() int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return len(s.users)
}

// notifyUsers 给一批用户各推一条个人通知，调用方需持有写锁。
func (s *Store) notifyUsers(ids []string, title, body, kind string) {
	now := time.Now().Format(time.RFC3339)
	for _, id := range ids {
		s.userNotices = append(s.userNotices, model.UserNotice{
			ID: newID(), UserID: id, Title: title, Body: body,
			Kind: kind, CreatedAt: now,
		})
	}
}

// adminIDs 返回所有教职工（管理员 + 老师）ID，调用方需持有读锁或写锁。
func (s *Store) adminIDs() []string {
	out := []string{}
	for _, u := range s.users {
		if u.IsStaff() {
			out = append(out, u.ID)
		}
	}
	return out
}

// notifyAdmins 给所有教职工推通知，并在成功后落盘。
func (s *Store) notifyAdmins(title, body, kind string) error {
	s.notifyUsers(s.adminIDs(), title, body, kind)
	return s.saveUserNotices()
}

// AddTicket 新建一条工单，并通知所有管理员。
func (s *Store) AddTicket(u *model.User, category, content string) (model.Ticket, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now().Format(time.RFC3339)
	t := model.Ticket{
		ID: newID(), UserID: u.ID, Username: u.Username,
		Category: category, Content: content, Status: "open",
		Replies:   []model.TicketReply{},
		Events:    []model.TicketEvent{{Action: "created", Actor: u.Nickname, CreatedAt: now}},
		CreatedAt: now, UpdatedAt: now,
	}
	s.tickets = append([]model.Ticket{t}, s.tickets...)
	if err := s.saveTickets(); err != nil {
		return model.Ticket{}, err
	}
	_ = s.notifyAdmins("收到新工单", u.Username+" 提交了「"+model.TicketCategoryLabel(category)+"」", "ticket")
	return t, nil
}

// TicketsForUser 返回某人的全部工单，最新的排在最前。
func (s *Store) TicketsForUser(userID string) []model.Ticket {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := []model.Ticket{}
	for _, t := range s.tickets {
		if t.UserID == userID {
			out = append(out, t)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt > out[j].CreatedAt })
	return out
}

// AllTickets 返回全部工单，最新的排在最前。
func (s *Store) AllTickets() []model.Ticket {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]model.Ticket, len(s.tickets))
	copy(out, s.tickets)
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt > out[j].CreatedAt })
	return out
}

// TicketByID 返回指定工单。
func (s *Store) TicketByID(id string) (model.Ticket, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, t := range s.tickets {
		if t.ID == id {
			return t, true
		}
	}
	return model.Ticket{}, false
}

// AddTicketReply 在工单里追加一条回复，并通知对端。
func (s *Store) AddTicketReply(id string, author *model.User, content string) (model.Ticket, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	idx := -1
	for i := range s.tickets {
		if s.tickets[i].ID == id {
			idx = i
			break
		}
	}
	if idx < 0 {
		return model.Ticket{}, os.ErrNotExist
	}
	t := &s.tickets[idx]
	now := time.Now().Format(time.RFC3339)
	t.Replies = append(t.Replies, model.TicketReply{
		ID: newID(), AuthorID: author.ID, Author: author.Nickname,
		Role: author.Role, Content: content, CreatedAt: now,
	})
	t.UpdatedAt = now
	if err := s.saveTickets(); err != nil {
		return model.Ticket{}, err
	}
	brief := content
	if len([]rune(brief)) > 60 {
		brief = string([]rune(brief)[:60]) + "…"
	}
	if author.Role == "admin" {
		s.notifyUsers([]string{t.UserID}, "工单已回复", "管理员回复了你的工单："+brief, "ticket")
		_ = s.saveUserNotices()
	} else {
		_ = s.notifyAdmins("工单有新回复", t.Username+" 回复了工单："+brief, "ticket")
	}
	return *t, nil
}

// SetTicketStatus 更新工单状态（open / closed / locked），写入事件并通知提交人。
// actor 是操作人昵称，用于事件时间线。
func (s *Store) SetTicketStatus(id, status, actor string) (model.Ticket, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	idx := -1
	for i := range s.tickets {
		if s.tickets[i].ID == id {
			idx = i
			break
		}
	}
	if idx < 0 {
		return model.Ticket{}, os.ErrNotExist
	}
	t := &s.tickets[idx]
	old := t.Status
	if old == status {
		return *t, nil
	}
	now := time.Now().Format(time.RFC3339)
	t.Status = status
	t.UpdatedAt = now
	action := ""
	title, body := "", ""
	switch status {
	case "closed":
		action, title, body = "closed", "工单已关闭", "你的工单已关闭，如有需要可重新打开。"
	case "locked":
		action, title, body = "locked", "工单已锁定", "你的工单已锁定，仅管理员可继续回复。"
	case "open":
		if old == "locked" {
			action, title, body = "unlocked", "工单已解锁", "你的工单已解锁，可继续补充。"
		} else {
			action, title, body = "reopened", "工单已重新打开", "你的工单已重新打开，可继续补充。"
		}
	}
	if action != "" {
		t.Events = append(t.Events, model.TicketEvent{Action: action, Actor: actor, CreatedAt: now})
	}
	if err := s.saveTickets(); err != nil {
		return model.Ticket{}, err
	}
	if title != "" {
		s.notifyUsers([]string{t.UserID}, title, body, "ticket")
		_ = s.saveUserNotices()
	}
	return *t, nil
}

// FilterTickets 按条件筛选工单，返回当前页与总数。
// userID 非空时限定提交人；status/category/q 为空表示不限；page 从 1 开始。
func (s *Store) FilterTickets(userID, status, category, q string, page, size int) ([]model.Ticket, int) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	q = strings.ToLower(strings.TrimSpace(q))
	out := make([]model.Ticket, 0, len(s.tickets))
	for _, t := range s.tickets {
		if userID != "" && t.UserID != userID {
			continue
		}
		if status != "" && t.Status != status {
			continue
		}
		if category != "" && t.Category != category {
			continue
		}
		if q != "" {
			hit := strings.Contains(strings.ToLower(t.Content), q) ||
				strings.Contains(strings.ToLower(t.Username), q) ||
				strings.Contains(strings.ToLower(t.ID), q)
			if !hit {
				for _, r := range t.Replies {
					if strings.Contains(strings.ToLower(r.Content), q) {
						hit = true
						break
					}
				}
			}
			if !hit {
				continue
			}
		}
		out = append(out, t)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].UpdatedAt > out[j].UpdatedAt })
	total := len(out)
	if page < 1 {
		page = 1
	}
	if size < 1 {
		size = 12
	}
	start := (page - 1) * size
	if start >= total {
		return []model.Ticket{}, total
	}
	end := start + size
	if end > total {
		end = total
	}
	return out[start:end], total
}

// Follow 建立一条单向关注关系，重复关注幂等，不允许关注自己。
func (s *Store) Follow(from, to string) error {
	if from == to {
		return errors.New("不能关注自己")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.users[from] == nil || s.users[to] == nil {
		return os.ErrNotExist
	}
	for _, f := range s.follows {
		if f.From == from && f.To == to {
			return nil
		}
	}
	s.follows = append(s.follows, model.Follow{
		From: from, To: to, At: time.Now().Format(time.RFC3339),
	})
	return s.saveFollows()
}

// Unfollow 取消关注，未关注过时幂等。
func (s *Store) Unfollow(from, to string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.follows[:0]
	for _, f := range s.follows {
		if !(f.From == from && f.To == to) {
			out = append(out, f)
		}
	}
	s.follows = out
	return s.saveFollows()
}

// FollowInfo 返回两人的关注关系与各自计数。
func (s *Store) FollowInfo(from, to string) (followingCount, followersCount int, isFollowing, followsMe bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, f := range s.follows {
		if f.From == from {
			followingCount++
		}
		if f.To == from {
			followersCount++
		}
		if f.From == from && f.To == to {
			isFollowing = true
		}
		if f.From == to && f.To == from {
			followsMe = true
		}
	}
	return
}

// FollowCounts 返回指定用户的关注数与粉丝数。
func (s *Store) FollowCounts(id string) (following, followers int) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, f := range s.follows {
		if f.From == id {
			following++
		}
		if f.To == id {
			followers++
		}
	}
	return
}

// FollowIDs 返回某人关注的人或关注他的人，按关注时间倒序。
func (s *Store) FollowIDs(id, kind string) []string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := []string{}
	for _, f := range s.follows {
		if kind == "followers" && f.To == id {
			out = append(out, f.From)
		} else if kind == "following" && f.From == id {
			out = append(out, f.To)
		}
	}
	// 新关注的排前面
	for i, j := 0, len(out)-1; i < j; i, j = i+1, j-1 {
		out[i], out[j] = out[j], out[i]
	}
	return out
}

// AddVisit 记录一次空间访问：同一访客只保留最新一条，每人最多留 10 条最近访客，自己访问自己不记。
func (s *Store) AddVisit(owner, visitor string) error {
	if owner == visitor {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.users[owner] == nil || s.users[visitor] == nil {
		return os.ErrNotExist
	}
	now := time.Now().Format(time.RFC3339)
	kept := make([]model.Visit, 0, len(s.visits)+1)
	kept = append(kept, model.Visit{Owner: owner, Visitor: visitor, At: now})
	count := 0
	for _, v := range s.visits {
		if v.Owner != owner {
			kept = append(kept, v)
			continue
		}
		if v.Visitor == visitor || count >= 9 {
			continue
		}
		kept = append(kept, v)
		count++
	}
	s.visits = kept
	return s.saveVisits()
}

// VisitsFor 返回某人空间的最近访客，按时间倒序。
func (s *Store) VisitsFor(owner string) []model.Visit {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := []model.Visit{}
	for _, v := range s.visits {
		if v.Owner == owner {
			out = append(out, v)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].At > out[j].At })
	return out
}
