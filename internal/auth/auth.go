// Package auth 负责密码哈希与会话管理，仅使用 Go 标准库。
package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	pbkdf2Iter = 120000
	saltLen    = 16
	keyLen     = 32
)

// HashPassword 用 PBKDF2-HMAC-SHA256 生成 "iter$salt$key" 格式的字符串（base64）。
func HashPassword(password string) (string, error) {
	salt := make([]byte, saltLen)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key := pbkdf2Key([]byte(password), salt, pbkdf2Iter, keyLen)
	return fmt.Sprintf("%d$%s$%s",
		pbkdf2Iter,
		base64.RawStdEncoding.EncodeToString(salt),
		base64.RawStdEncoding.EncodeToString(key),
	), nil
}

// VerifyPassword 校验明文密码与存储的哈希是否匹配。
func VerifyPassword(stored, password string) bool {
	parts := strings.Split(stored, "$")
	if len(parts) != 3 {
		return false
	}
	var iter int
	if _, err := fmt.Sscanf(parts[0], "%d", &iter); err != nil || iter <= 0 {
		return false
	}
	salt, err := base64.RawStdEncoding.DecodeString(parts[1])
	if err != nil {
		return false
	}
	want, err := base64.RawStdEncoding.DecodeString(parts[2])
	if err != nil {
		return false
	}
	got := pbkdf2Key([]byte(password), salt, iter, len(want))
	return subtle.ConstantTimeCompare(got, want) == 1
}

// pbkdf2Key 实现 RFC 8018 PBKDF2，PRF 为 HMAC-SHA256。
func pbkdf2Key(password, salt []byte, iter, keyLen int) []byte {
	prf := hmac.New(sha256.New, password)
	hashLen := prf.Size()
	numBlocks := (keyLen + hashLen - 1) / hashLen

	var buf [4]byte
	dk := make([]byte, 0, numBlocks*hashLen)
	u := make([]byte, hashLen)
	for block := 1; block <= numBlocks; block++ {
		prf.Reset()
		prf.Write(salt)
		binary.BigEndian.PutUint32(buf[:], uint32(block))
		prf.Write(buf[:])
		u = prf.Sum(u[:0])

		t := make([]byte, hashLen)
		copy(t, u)
		for n := 1; n < iter; n++ {
			prf.Reset()
			prf.Write(u)
			u = prf.Sum(u[:0])
			for i := 0; i < hashLen; i++ {
				t[i] ^= u[i]
			}
		}
		dk = append(dk, t...)
	}
	return dk[:keyLen]
}

// session 保存单个会话。字段导出以便 JSON 落盘。
type session struct {
	UserID    string    `json:"uid"`
	Expires   time.Time `json:"exp"`
	Device    string    `json:"device,omitempty"`
	IP        string    `json:"ip,omitempty"`
	CreatedAt string    `json:"createdAt,omitempty"`
}

// SessionInfo 是下发给前端的会话视图，ID 为令牌哈希，不含令牌本身。
type SessionInfo struct {
	ID        string `json:"id"`
	Device    string `json:"device"`
	IP        string `json:"ip"`
	CreatedAt string `json:"createdAt"`
	Current   bool   `json:"current"`
}

func tokenInfoID(token string) string {
	h := sha256.Sum256([]byte(token))
	return hex.EncodeToString(h[:])[:12]
}

// SessionManager 并发安全的会话存储。
// path 非空时会话会落盘到该 JSON 文件，进程重启后仍然有效；
// path 为空时退化为纯内存模式（仅供测试使用）。
type SessionManager struct {
	mu       sync.RWMutex
	sessions map[string]session
	ttl      time.Duration
	path     string
}

// NewSessionManager 创建纯内存会话管理器（测试用）。
func NewSessionManager(ttl time.Duration) *SessionManager {
	return &SessionManager{sessions: make(map[string]session), ttl: ttl}
}

// 文件损坏时宁可空会话启动，也不让服务起不来
func NewPersistentSessionManager(ttl time.Duration, path string) (*SessionManager, error) {
	sm := &SessionManager{sessions: make(map[string]session), ttl: ttl, path: path}
	b, err := os.ReadFile(path)
	if err != nil {
		if !os.IsNotExist(err) {
			return nil, err
		}
		return sm, nil
	}
	if len(b) == 0 {
		return sm, nil
	}
	var loaded map[string]session
	if err := json.Unmarshal(b, &loaded); err != nil {
		log.Printf("会话文件损坏，已忽略: %v", err)
		return sm, nil
	}
	now := time.Now()
	for token, s := range loaded {
		if now.Before(s.Expires) {
			sm.sessions[token] = s
		}
	}
	return sm, nil
}

// Create 为用户生成一个随机会话令牌并落盘。device / ip 可选，用于登录设备管理。
func (sm *SessionManager) Create(userID string, device, ip string) (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	token := base64.RawURLEncoding.EncodeToString(b)
	sm.mu.Lock()
	sm.sessions[token] = session{
		UserID: userID, Expires: time.Now().Add(sm.ttl),
		Device: device, IP: ip, CreatedAt: time.Now().Format(time.RFC3339),
	}
	sm.mu.Unlock()
	sm.persist()
	return token, nil
}

// List 返回某用户所有有效会话，按创建时间倒序；currentToken 对应的会话标记为当前设备。
func (sm *SessionManager) List(userID, currentToken string) []SessionInfo {
	sm.mu.RLock()
	defer sm.mu.RUnlock()
	now := time.Now()
	out := []SessionInfo{}
	for token, s := range sm.sessions {
		if s.UserID != userID || now.After(s.Expires) || s.CreatedAt == "" {
			continue
		}
		out = append(out, SessionInfo{
			ID: tokenInfoID(token), Device: s.Device, IP: s.IP,
			CreatedAt: s.CreatedAt, Current: token == currentToken,
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt > out[j].CreatedAt })
	return out
}

// DeleteByInfoID 踢掉某个会话（按公开 ID 反查令牌），不能踢当前会话。
func (sm *SessionManager) DeleteByInfoID(userID, infoID, currentToken string) bool {
	sm.mu.Lock()
	var target string
	for token, s := range sm.sessions {
		if s.UserID == userID && tokenInfoID(token) == infoID && token != currentToken {
			target = token
			break
		}
	}
	if target == "" {
		sm.mu.Unlock()
		return false
	}
	delete(sm.sessions, target)
	sm.mu.Unlock()
	sm.persist()
	return true
}

// UserID 返回令牌对应的用户 ID，令牌无效或过期时返回空字符串。
func (sm *SessionManager) UserID(token string) string {
	if token == "" {
		return ""
	}
	sm.mu.RLock()
	s, ok := sm.sessions[token]
	sm.mu.RUnlock()
	if !ok || time.Now().After(s.Expires) {
		if ok {
			sm.mu.Lock()
			delete(sm.sessions, token)
			sm.mu.Unlock()
			sm.persist()
		}
		return ""
	}
	return s.UserID
}

// Delete 销毁一个会话并落盘。
func (sm *SessionManager) Delete(token string) {
	sm.mu.Lock()
	_, existed := sm.sessions[token]
	delete(sm.sessions, token)
	sm.mu.Unlock()
	if existed {
		sm.persist()
	}
}

// persist 在锁外取快照并原子写盘，避免持锁做 IO、也避免死锁。
func (sm *SessionManager) persist() {
	if sm.path == "" {
		return
	}
	sm.mu.RLock()
	snap := make(map[string]session, len(sm.sessions))
	for k, v := range sm.sessions {
		snap[k] = v
	}
	sm.mu.RUnlock()
	b, err := json.Marshal(snap)
	if err != nil {
		log.Printf("序列化会话失败: %v", err)
		return
	}
	tmp := sm.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		log.Printf("写会话文件失败: %v", err)
		return
	}
	if err := os.Rename(tmp, sm.path); err != nil {
		log.Printf("替换会话文件失败: %v", err)
	}
}
