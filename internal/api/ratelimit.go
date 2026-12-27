package api

import (
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

type rateLimiter struct {
	mu       sync.Mutex
	attempts map[string]attempt
}

type attempt struct {
	count int
	until time.Time
}

func newRateLimiter() *rateLimiter {
	return &rateLimiter{attempts: make(map[string]attempt)}
}

func (rl *rateLimiter) allow(key string, limit int, window time.Duration) bool {
	rl.mu.Lock()
	defer rl.mu.Unlock()
	now := time.Now()
	a, ok := rl.attempts[key]
	if !ok || now.After(a.until) {
		a = attempt{until: now.Add(window)}
	}
	if a.count >= limit {
		rl.attempts[key] = a
		return false
	}
	rl.attempts[key] = a
	return true
}

func (rl *rateLimiter) hit(key string, window time.Duration) {
	rl.mu.Lock()
	defer rl.mu.Unlock()
	now := time.Now()
	a, ok := rl.attempts[key]
	if !ok || now.After(a.until) {
		a = attempt{until: now.Add(window)}
	}
	a.count++
	rl.attempts[key] = a
}

func (rl *rateLimiter) reset(key string) {
	rl.mu.Lock()
	delete(rl.attempts, key)
	rl.mu.Unlock()
}

// 刻意不信任 X-Forwarded-For，否则伪造 Header 就能绕过限流
func clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// sessionIP 用于设备/登录记录展示：反代（本机回环）才采信 X-Real-IP，
// 由 OpenResty 覆盖该头，外部直连时伪造无效。限流仍用 clientIP。
func sessionIP(r *http.Request) string {
	host := clientIP(r)
	if host == "127.0.0.1" || host == "::1" {
		if real := strings.TrimSpace(r.Header.Get("X-Real-IP")); real != "" {
			return real
		}
	}
	return host
}
