package auth

import (
	"path/filepath"
	"testing"
	"time"
)

// 重启一次服务，全员被踢下线
func TestRestartKeepsLogin(t *testing.T) {
	path := filepath.Join(t.TempDir(), "sessions.json")
	sm, err := NewPersistentSessionManager(time.Hour, path)
	if err != nil {
		t.Fatal(err)
	}
	token, err := sm.Create("user-1", "Chrome · macOS", "127.0.0.1")
	if err != nil {
		t.Fatal(err)
	}
	list := sm.List("user-1", token)
	if len(list) != 1 || !list[0].Current || list[0].Device != "Chrome · macOS" {
		t.Fatalf("会话列表异常: %+v", list)
	}
	restarted, err := NewPersistentSessionManager(time.Hour, path)
	if err != nil {
		t.Fatal(err)
	}
	if got := restarted.UserID(token); got != "user-1" {
		t.Fatalf("重启后会话丢失, got %q", got)
	}
	restarted.Delete(token)
	third, err := NewPersistentSessionManager(time.Hour, path)
	if err != nil {
		t.Fatal(err)
	}
	if got := third.UserID(token); got != "" {
		t.Fatalf("删除未落盘, got %q", got)
	}
}

// 同一账号多设备：列表能看到全部，当前设备被标记，不能踢自己，可以踢别的
func TestDeviceListAndKick(t *testing.T) {
	sm := NewSessionManager(time.Hour)
	t1, _ := sm.Create("u1", "Chrome · macOS", "1.1.1.1")
	t2, _ := sm.Create("u1", "Mobile Chrome · iOS", "2.2.2.2")
	list := sm.List("u1", t1)
	if len(list) != 2 {
		t.Fatalf("应有 2 个会话, got %d", len(list))
	}
	var otherID string
	for _, s := range list {
		if s.Current {
			if s.Device != "Chrome · macOS" {
				t.Fatal("当前设备标记错误")
			}
		} else {
			otherID = s.ID
		}
	}
	if otherID == "" {
		t.Fatal("未找到另一设备")
	}
	// 不能踢当前设备，能踢别的设备
	if sm.DeleteByInfoID("u1", tokenInfoID(t1), t1) {
		t.Fatal("不该允许踢掉当前设备")
	}
	if !sm.DeleteByInfoID("u1", otherID, t1) {
		t.Fatal("踢掉其他设备失败")
	}
	if sm.UserID(t2) != "" {
		t.Fatal("被踢设备仍能使用")
	}
	if sm.UserID(t1) != "u1" {
		t.Fatal("当前设备被误伤")
	}
}
