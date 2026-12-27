package api

import (
	"net/http/httptest"
	"testing"
)

func TestSessionIP(t *testing.T) {
	cases := []struct {
		remote, real, wantSession, wantClient string
	}{
		{"127.0.0.1:4321", "203.0.113.9", "203.0.113.9", "127.0.0.1"},
		{"[::1]:4321", "203.0.113.9", "203.0.113.9", "::1"},
		{"127.0.0.1:4321", "", "127.0.0.1", "127.0.0.1"},
		{"198.51.100.7:4321", "203.0.113.9", "198.51.100.7", "198.51.100.7"},
	}
	for _, c := range cases {
		r := httptest.NewRequest("GET", "/", nil)
		r.RemoteAddr = c.remote
		if c.real != "" {
			r.Header.Set("X-Real-IP", c.real)
		}
		if got := sessionIP(r); got != c.wantSession {
			t.Errorf("sessionIP(remote=%q, real=%q) = %q, want %q", c.remote, c.real, got, c.wantSession)
		}
		if got := clientIP(r); got != c.wantClient {
			t.Errorf("clientIP(remote=%q) = %q, want %q", c.remote, got, c.wantClient)
		}
	}
}
