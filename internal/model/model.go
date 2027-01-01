// Package model 定义 Ginkgo 的核心数据结构。
package model

import "time"

// User 是一名用户。注册时确定的字段（用户名、真实姓名、毕业届、班级、分校）
// 不允许通过资料接口直接修改；可改字段只有 nickname / signature / handle / avatar / banner。
// 只读字段如需变更，须走 ChangeRequest 申请-审核流程。
type User struct {
	ID           string `json:"id"`
	Username     string `json:"username"`
	RealName     string `json:"realName"`
	Nickname     string `json:"nickname"`
	Handle       string `json:"handle"`
	Signature    string `json:"signature"`
	GradYear     string `json:"gradYear"`
	ClassName    string `json:"className"`
	Campus       string `json:"campus"`
	StudentNo    string `json:"studentNo"` // 学号（8 位，如 20290766）；官方号为空
	SchoolID     string `json:"schoolId"`  // 外校试点所属学校代码，本校为空
	IsRep        bool   `json:"isRep"`     // 外校试点负责人
	Avatar       string `json:"avatar"`    // 头像文件名（相对 /uploads/），空表示默认色块
	Banner       string `json:"banner"`    // 个人主页背景图文件名（相对 /uploads/），空表示默认渐变
	PasswordHash string `json:"passwordHash,omitempty"`
	Role         string `json:"role"`        // "user" | "admin"（teacher 为预留档）
	XP           int    `json:"xp"`          // 等级由 XP 派生，不单独存
	CheckInDate  string `json:"checkInDate"` // 最后签到日期 YYYY-MM-DD
	Streak       int    `json:"streak"`      // 连续签到天数
	LastSeen     string `json:"lastSeen"`    // 最后活跃时间（RFC3339）；在线状态由它推算，不存死布尔
	CreatedAt    string `json:"createdAt"`
}

// 角色：admin 管理员、user 学生（默认）。
// teacher 为后续邀请教职工预留的档位，当前不开放：SSO 不会授予该角色，
// 管理端也不提供该选项；届时把 EnableTeacher 置 true 即可启用权限分层。
const (
	RoleAdmin   = "admin"
	RoleTeacher = "teacher"
	RoleUser    = "user"

	EnableTeacher = false
)

// IsAdmin 是否为管理员。
func (u *User) IsAdmin() bool { return u.Role == RoleAdmin }

// IsStaff 是否为教职工（管理员或老师），可进入管理端处理日常事务。
func (u *User) IsStaff() bool { return u.Role == RoleAdmin || u.Role == RoleTeacher }

// NormalizeRole 把身份源或管理接口给出的角色收敛到当前开放的档位。
func NormalizeRole(role string) string {
	if role == RoleAdmin {
		return RoleAdmin
	}
	if EnableTeacher && role == RoleTeacher {
		return RoleTeacher
	}
	return RoleUser
}

// 超过这个时间没心跳就算离线。前端心跳 30 秒一次，给到 2 分钟容错。
const OnlineWindow = 2 * time.Minute

// 等级上限。每级固定 40 XP，满级 3960，认真签到三个月左右能到顶。
const MaxLevel = 100

// levelXP 是升到 level 需要的累计经验，从 Lv1 起算。
func levelXP(level int) int {
	n := level - 1
	if n <= 0 {
		return 0
	}
	return 40 * n
}

// LevelOf 按经验算等级，封顶 MaxLevel。
func LevelOf(xp int) int {
	lv := 1
	for lv < MaxLevel && xp >= levelXP(lv+1) {
		lv++
	}
	return lv
}

// LevelRange 返回当前等级的起止累计经验，满级时两者相等，方便前端画进度条。
func LevelRange(xp int) (int, int) {
	lv := LevelOf(xp)
	start := levelXP(lv)
	if lv >= MaxLevel {
		return start, start
	}
	return start, levelXP(lv + 1)
}

// Online 按最后活跃时间算，关了页面不点登出也会自己掉线。
func (u *User) Online() bool {
	t, err := time.Parse(time.RFC3339, u.LastSeen)
	return err == nil && time.Since(t) < OnlineWindow
}

// Public 返回可安全下发到前端的用户视图，剔除密码哈希。
func (u *User) Public() PublicUser {
	levelStart, levelTarget := LevelRange(u.XP)
	return PublicUser{
		ID:          u.ID,
		Username:    u.Username,
		RealName:    u.RealName,
		Nickname:    u.Nickname,
		Handle:      u.Handle,
		Signature:   u.Signature,
		GradYear:    u.GradYear,
		ClassName:   u.ClassName,
		Campus:      u.Campus,
		StudentNo:   u.StudentNo,
		SchoolID:    u.SchoolID,
		IsRep:       u.IsRep,
		Avatar:      u.Avatar,
		Banner:      u.Banner,
		Role:        u.Role,
		Level:       LevelOf(u.XP),
		XP:          u.XP,
		LevelStart:  levelStart,
		LevelTarget: levelTarget,
		CheckInDate: u.CheckInDate,
		Streak:      u.Streak,
		Online:      u.Online(),
		LastSeen:    u.LastSeen,
		CreatedAt:   u.CreatedAt,
	}
}

// PublicUser 是不含敏感字段的用户视图。
type PublicUser struct {
	ID          string `json:"id"`
	Username    string `json:"username"`
	RealName    string `json:"realName"`
	Nickname    string `json:"nickname"`
	Handle      string `json:"handle"`
	Signature   string `json:"signature"`
	GradYear    string `json:"gradYear"`
	ClassName   string `json:"className"`
	Campus      string `json:"campus"`
	StudentNo   string `json:"studentNo"`
	SchoolID    string `json:"schoolId"`
	IsRep       bool   `json:"isRep"`
	Avatar      string `json:"avatar"`
	Banner      string `json:"banner"`
	Role        string `json:"role"`
	Level       int    `json:"level"`
	XP          int    `json:"xp"`
	LevelStart  int    `json:"levelStart"`
	LevelTarget int    `json:"levelTarget"`
	CheckInDate string `json:"checkInDate"`
	Streak      int    `json:"streak"`
	Online      bool   `json:"online"`
	LastSeen    string `json:"lastSeen"`
	Followers   int    `json:"followers"`
	Following   int    `json:"following"`
	CreatedAt   string `json:"createdAt"`
}

// Follow 是一条单向关注关系，from 关注 to。
type Follow struct {
	From string `json:"from"`
	To   string `json:"to"`
	At   string `json:"at"`
}

// Visit 是一条个人空间访问记录，owner 被 visitor 访问过。
type Visit struct {
	Owner   string `json:"owner"`
	Visitor string `json:"visitor"`
	At      string `json:"at"`
}

// ChangeRequest 是用户对只读字段的修改申请。
// 用户提交后状态为 pending，管理员审核通过（approved）时把 NewValue 应用到用户。
type ChangeRequest struct {
	ID         string `json:"id"`
	UserID     string `json:"userID"`
	Username   string `json:"username"` // 申请人用户名（快照）
	Field      string `json:"field"`    // realName / gradYear / className / campus
	OldValue   string `json:"oldValue"`
	NewValue   string `json:"newValue"`
	Reason     string `json:"reason"`
	Status     string `json:"status"` // pending / approved / rejected
	ReviewNote string `json:"reviewNote"`
	CreatedAt  string `json:"createdAt"`
	ReviewedAt string `json:"reviewedAt"`
}

// EditableReadOnlyFields 是允许申请修改的只读字段白名单。
var EditableReadOnlyFields = map[string]bool{
	"realName": true, "gradYear": true, "className": true, "campus": true, "studentNo": true,
}

// Notice 是一条站内广播通知。
type Notice struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Body      string `json:"body"`
	CreatedAt string `json:"createdAt"`
	Read      bool   `json:"read"`
}

// UserNotice 是发给单个用户的通知，比如资料申请审核结果。
type UserNotice struct {
	ID        string `json:"id"`
	UserID    string `json:"userID"`
	Title     string `json:"title"`
	Body      string `json:"body"`
	Kind      string `json:"kind"` // review / system
	Read      bool   `json:"read"`
	CreatedAt string `json:"createdAt"`
}

// XPLog 记录一次经验变动，用于「最近记录」时间线。
type XPLog struct {
	ID        string `json:"id"`
	UserID    string `json:"userID"`
	Amount    int    `json:"amount"`
	Reason    string `json:"reason"`
	CreatedAt string `json:"createdAt"`
}

// Ticket 是一条用户工单：问题反馈、功能建议、账号申诉等。
// 回复内嵌在工单里，轻量场景下省去关联表和额外查询。
type Ticket struct {
	ID        string        `json:"id"`
	UserID    string        `json:"userID"`
	Username  string        `json:"username"` // 提交人用户名快照
	Category  string        `json:"category"` // feedback / suggestion / appeal / report / other
	Content   string        `json:"content"`
	Status    string        `json:"status"` // open / closed / locked
	Replies   []TicketReply `json:"replies"`
	Events    []TicketEvent `json:"events"` // 状态变更时间线
	CreatedAt string        `json:"createdAt"`
	UpdatedAt string        `json:"updatedAt"`
}

// TicketReply 是工单里的单条回复。
type TicketReply struct {
	ID        string `json:"id"`
	AuthorID  string `json:"authorID"`
	Author    string `json:"author"` // 回复人昵称快照
	Role      string `json:"role"`   // user / admin
	Content   string `json:"content"`
	CreatedAt string `json:"createdAt"`
}

// TicketEvent 记录一次状态变更（创建、关闭、重开、锁定、解锁）。
type TicketEvent struct {
	Action    string `json:"action"` // created / closed / reopened / locked / unlocked
	Actor     string `json:"actor"`
	CreatedAt string `json:"createdAt"`
}

// TicketEventLabel 返回事件的中文描述。
func TicketEventLabel(a string) string {
	labels := map[string]string{
		"created": "创建了工单", "closed": "关闭了工单", "reopened": "重新打开了工单",
		"locked": "锁定了工单", "unlocked": "解锁了工单",
	}
	if v, ok := labels[a]; ok {
		return v
	}
	return a
}

// TicketCategories 是允许的工单分类。
var TicketCategories = map[string]bool{
	"feedback": true, "suggestion": true, "appeal": true, "report": true, "other": true,
}

// TicketCategoryLabel 返回分类的中文名，未知分类回落为「其他」。
func TicketCategoryLabel(c string) string {
	labels := map[string]string{
		"feedback": "问题反馈", "suggestion": "功能建议", "appeal": "账号申诉",
		"report": "举报", "other": "其他",
	}
	if v, ok := labels[c]; ok {
		return v
	}
	return "其他"
}

// 经验奖励，签到按天给，连续签到额外加。
const (
	XPCheckIn     = 40
	XPStreakBonus = 10 // 每多连续一天额外 +10，封顶 7 天
	XPProfileDone = 20 // 首填资料（头像/背景/签名/handle）各一次
	XPRequestPass = 50
)
