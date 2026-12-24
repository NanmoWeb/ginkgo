package api

import (
	"net/http"
	"strings"
)

// parseDevice 从 User-Agent 提取浏览器与系统，够展示就行，不做完整 UA 库。
func parseDevice(r *http.Request) string {
	ua := r.UserAgent()
	if ua == "" {
		return "未知设备"
	}
	browser := "浏览器"
	switch {
	case strings.Contains(ua, "Edg/"):
		browser = "Edge"
	case strings.Contains(ua, "OPR/") || strings.Contains(ua, "Opera"):
		browser = "Opera"
	case strings.Contains(ua, "Chrome/") && !strings.Contains(ua, "Chromium"):
		browser = "Chrome"
	case strings.Contains(ua, "Firefox/"):
		browser = "Firefox"
	case strings.Contains(ua, "Safari/") && !strings.Contains(ua, "Chrome/"):
		browser = "Safari"
	case strings.Contains(ua, "MicroMessenger"):
		browser = "微信"
	}
	os := ""
	switch {
	case strings.Contains(ua, "iPhone") || strings.Contains(ua, "iPad"):
		os = "iOS"
	case strings.Contains(ua, "Android"):
		os = "Android"
	case strings.Contains(ua, "Mac OS X"):
		os = "macOS"
	case strings.Contains(ua, "Windows"):
		os = "Windows"
	case strings.Contains(ua, "Linux"):
		os = "Linux"
	}
	switch {
	case browser != "浏览器" && os != "":
		return browser + " · " + os
	case browser != "浏览器":
		return browser
	case os != "":
		return os
	default:
		return "未知设备"
	}
}
