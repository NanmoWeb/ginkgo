package model

import "testing"

func TestLevelOf(t *testing.T) {
	if got := LevelOf(0); got != 1 {
		t.Fatalf("0 XP 应为 Lv1, got %d", got)
	}
	if got := LevelOf(levelXP(2) - 1); got != 1 {
		t.Fatalf("Lv2 门槛前一 XP 应仍为 Lv1, got %d", got)
	}
	if got := LevelOf(levelXP(2)); got != 2 {
		t.Fatalf("到 Lv2 门槛应为 Lv2, got %d", got)
	}
	if got := LevelOf(1 << 30); got != MaxLevel {
		t.Fatalf("超高经验应封顶 Lv%d, got %d", MaxLevel, got)
	}
	// 逐级递增，且满级可达
	prev := 1
	for xp := 0; xp <= levelXP(MaxLevel)+200; xp += 7 {
		lv := LevelOf(xp)
		if lv < prev {
			t.Fatalf("等级回退: xp=%d, %d -> %d", xp, prev, lv)
		}
		prev = lv
	}
	if LevelOf(levelXP(MaxLevel)) != MaxLevel {
		t.Fatal("按曲线经验应能达到满级")
	}
}

func TestLevelRange(t *testing.T) {
	s, e := LevelRange(0)
	if s != 0 || e != levelXP(2) {
		t.Fatalf("Lv1 区间应为 [0,%d), got [%d,%d)", levelXP(2), s, e)
	}
	s, e = LevelRange(levelXP(2))
	if s != levelXP(2) || e != levelXP(3) {
		t.Fatalf("Lv2 区间应为 [%d,%d), got [%d,%d)", levelXP(2), levelXP(3), s, e)
	}
	// 满级时起止相等
	s, e = LevelRange(1 << 30)
	if s != e {
		t.Fatalf("满级区间应相等, got [%d,%d)", s, e)
	}
}

// 等级只由 XP 派生，旧数据里的等级字段不再作为依据
func TestPublicLevelFromXP(t *testing.T) {
	u := &User{XP: 200}
	if got := u.Public().Level; got != LevelOf(200) {
		t.Fatalf("等级应来自 XP, got %d want %d", got, LevelOf(200))
	}
}
