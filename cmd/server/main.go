// Command server 是 Ginkgo 的 HTTP 服务入口。
package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"ginkgo/internal/api"
	"ginkgo/internal/auth"
	"ginkgo/internal/store"
)

func main() {
	addr := flag.String("addr", ":8080", "监听地址")
	dataDir := flag.String("data", "data", "JSON 数据目录")
	webDir := flag.String("web", "web", "前端静态目录")
	flag.Parse()

	if v := os.Getenv("PORT"); v != "" && !flagWasSet("addr") {
		*addr = ":" + v
	}

	st, err := store.New(*dataDir)
	if err != nil {
		log.Fatalf("初始化存储失败: %v", err)
	}
	// 单进程部署，会话落盘才够用；多副本得换共享存储
	sessions, err := auth.NewPersistentSessionManager(7*24*time.Hour, filepath.Join(*dataDir, "sessions.json"))
	if err != nil {
		log.Fatalf("初始化会话失败: %v", err)
	}

	app, err := api.New(st, sessions, *dataDir)
	if err != nil {
		log.Fatalf("初始化 API 失败: %v", err)
	}

	mux := http.NewServeMux()
	app.Register(mux)
	v := computeVersion(*webDir)
	mux.HandleFunc("/api/version", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		fmt.Fprintf(w, `{"frontend":%q,"backend":%q,"frontend_commit":%q,"backend_commit":%q,"frontend_build_time":%q,"backend_build_time":%q}`,
			v.Frontend, v.Backend, v.FrontendFull, v.BackendFull, v.FrontendTime, v.BackendTime)
	})
	registerStatic(mux, *webDir, filepath.Join(*dataDir, "uploads"), v)

	srv := &http.Server{
		Addr:              *addr,
		Handler:           logRequest(securityHeaders(mux)),
		ReadHeaderTimeout: 10 * time.Second,
	}
	log.Printf("南苑银杏 Ginkgo 启动于 %s", *addr)
	log.Fatal(srv.ListenAndServe())
}

func flagWasSet(name string) bool {
	set := false
	flag.Visit(func(f *flag.Flag) {
		if f.Name == name {
			set = true
		}
	})
	return set
}

// version 是前后端构建指纹，用于在页脚和 /api/version 快速确认线上跑的是哪份代码。
// 短指纹用于页脚展示，完整指纹与构建时间放在 title 提示与 /api/version 中。
type version struct {
	Frontend     string
	Backend      string
	FrontendFull string
	BackendFull  string
	FrontendTime string
	BackendTime  string
}

const buildTimeLayout = "2006-01-02 15:04:05"

// computeVersion 分别给后端二进制和前端静态文件算内容指纹与构建时间。
// 服务端读自身可执行文件，前端按相对路径有序汇总 web/ 下所有静态资源内容。
func computeVersion(webDir string) version {
	short := func(sum [32]byte) string { return hex.EncodeToString(sum[:])[:8] }
	full := func(sum [32]byte) string { return hex.EncodeToString(sum[:]) }
	v := version{Frontend: "unknown", Backend: "unknown", FrontendFull: "unknown", BackendFull: "unknown"}
	if exe, err := os.Executable(); err == nil {
		if b, err := os.ReadFile(exe); err == nil {
			sum := sha256.Sum256(b)
			v.Backend, v.BackendFull = short(sum), full(sum)
		}
		if info, err := os.Stat(exe); err == nil {
			v.BackendTime = info.ModTime().Format(buildTimeLayout)
		}
	}
	h := sha256.New()
	var files []string
	var newest time.Time
	filepath.WalkDir(webDir, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		rel, err := filepath.Rel(webDir, path)
		if err == nil {
			files = append(files, rel)
		}
		if info, err := d.Info(); err == nil && info.ModTime().After(newest) {
			newest = info.ModTime()
		}
		return nil
	})
	sort.Strings(files)
	for _, rel := range files {
		b, err := os.ReadFile(filepath.Join(webDir, rel))
		if err != nil {
			continue
		}
		h.Write([]byte(rel))
		h.Write([]byte{0})
		h.Write(b)
		h.Write([]byte{0})
	}
	sum := h.Sum(nil)
	v.Frontend, v.FrontendFull = hex.EncodeToString(sum)[:8], hex.EncodeToString(sum)
	if !newest.IsZero() {
		v.FrontendTime = newest.Format(buildTimeLayout)
	}
	return v
}

type nonceContextKey struct{}

var scriptOpenTag = regexp.MustCompile(`<script\b`)

// securityHeaders 统一设置安全响应头，并为每个页面请求生成一次性 CSP nonce。
// 页面内联脚本和样式由 cleanPageServer 注入相同 nonce，避免放宽到 'unsafe-inline'。
func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var b [12]byte
		if _, err := rand.Read(b[:]); err != nil {
			http.Error(w, "server error", http.StatusInternalServerError)
			return
		}
		nonce := base64.RawStdEncoding.EncodeToString(b[:])
		csp := strings.Join([]string{
			"default-src 'self'",
			"script-src 'self' 'nonce-" + nonce + "'",
			// 页面与 Vue 模板普遍使用 style 属性，nonce 无法覆盖内联 style 属性；
			// script 仍由 nonce 严格约束，不放宽到 'unsafe-inline'。
			"style-src 'self' 'unsafe-inline'",
			"img-src 'self' data: blob:",
			"font-src 'self' data:",
			"connect-src 'self' https://user.nymf.top",
			"object-src 'none'",
			"base-uri 'self'",
			"form-action 'self' https://user.nymf.top",
			"frame-ancestors 'self'",
			"upgrade-insecure-requests",
		}, "; ")
		w.Header().Set("Content-Security-Policy", csp)
		w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		// 生产由 Nginx 统一提供基础安全头；本地直连（无 X-Forwarded-Proto）时自行补齐，避免重复头。
		if r.Header.Get("X-Forwarded-Proto") == "" && r.TLS == nil {
			w.Header().Set("X-Content-Type-Options", "nosniff")
			w.Header().Set("X-Frame-Options", "SAMEORIGIN")
			w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		}
		if r.TLS != nil {
			w.Header().Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), nonceContextKey{}, nonce)))
	})
}

// themeInit 在 <head> 内同步执行：先读本地选择，未选择时跟随系统，
// 在首次绘制前定好 data-theme，避免深色模式刷新时先闪白屏。
const themeInit = `<script nonce="%s">(function(){try{var t=localStorage.getItem('ginkgo_theme');if(t!=='light'&&t!=='dark')t=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme='light';}})();</script>`

// registerStatic 挂载前端页面与上传目录。
func registerStatic(mux *http.ServeMux, webDir, uploadDir string, v version) {
	os.MkdirAll(uploadDir, 0o755)
	mux.Handle("/uploads/", http.StripPrefix("/uploads/", immutableCache(http.FileServer(http.Dir(uploadDir)))))
	mux.Handle("/assets/", http.StripPrefix("/assets/", http.FileServer(http.Dir(filepath.Join(webDir, "assets")))))
	mux.Handle("/favicon.ico", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.ServeFile(w, r, filepath.Join(webDir, "favicon.ico"))
	}))
	mux.Handle("/", cleanPageServer(webDir, v))
}

// cleanPageServer 让页面地址不带 .html；旧地址 301 到干净地址，
// 并在页面底部注入版本指纹、在头部注入主题初始化脚本，同时为内联标签补 CSP nonce。
func cleanPageServer(webDir string, v version) http.Handler {
	fs := http.FileServer(http.Dir(webDir))
	// 银杏印记：中文标签 + 竖线分隔，与页脚的档案式排版一致。
	foot := `<footer class="version-foot"><span class="foot-seal">南苑银杏</span>` +
		`<span class="foot-stamp" title="页面资源完整指纹 ` + v.FrontendFull + " · 构建于 " + v.FrontendTime +
		`">页面 ` + v.Frontend + `</span>` +
		`<span class="foot-stamp" title="服务端完整指纹 ` + v.BackendFull + " · 构建于 " + v.BackendTime +
		`">服务 ` + v.Backend + `</span>` +
		`<span class="foot-time" title="服务端构建于 ` + v.BackendTime + `">` + v.BackendTime + `</span></footer>`
	servePage := func(w http.ResponseWriter, r *http.Request, path string) {
		b, err := os.ReadFile(path)
		if err != nil {
			http.NotFound(w, nil)
			return
		}
		nonce, _ := r.Context().Value(nonceContextKey{}).(string)
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		html := string(b)
		if nonce != "" {
			html = scriptOpenTag.ReplaceAllString(html, `$0 nonce="`+nonce+`"`)
			if i := strings.Index(html, "</head>"); i >= 0 {
				html = html[:i] + fmt.Sprintf(themeInit, nonce) + html[i:]
			}
		}
		if i := strings.LastIndex(html, "</body>"); i >= 0 {
			html = html[:i] + foot + html[i:]
		} else {
			html += foot
		}
		w.Write([]byte(html))
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		if strings.HasSuffix(p, ".html") {
			clean := strings.TrimSuffix(p, ".html")
			if clean == "/index" {
				clean = "/"
			}
			if r.URL.RawQuery != "" {
				clean += "?" + r.URL.RawQuery
			}
			http.Redirect(w, r, clean, http.StatusMovedPermanently)
			return
		}
		if p != "/" && !strings.Contains(p, ".") && !strings.Contains(p, "..") {
			candidate := filepath.Join(webDir, filepath.FromSlash(strings.TrimPrefix(p, "/"))+".html")
			if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
				servePage(w, r, candidate)
				return
			}
		}
		if p == "/" {
			servePage(w, r, filepath.Join(webDir, "index.html"))
			return
		}
		fs.ServeHTTP(w, r)
	})
}

func immutableCache(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		h.ServeHTTP(w, r)
	})
}

func logRequest(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		log.Printf("%s %s %s", r.Method, r.URL.Path, time.Since(start).Round(time.Millisecond))
	})
}
