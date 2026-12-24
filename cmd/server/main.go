// Command server 是 Ginkgo 的 HTTP 服务入口。
package main

import (
	"flag"
	"log"
	"net/http"
	"os"
	"path/filepath"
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
	registerStatic(mux, *webDir, filepath.Join(*dataDir, "uploads"))

	srv := &http.Server{
		Addr:              *addr,
		Handler:           logRequest(mux),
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

// registerStatic 挂载前端页面与上传目录。
func registerStatic(mux *http.ServeMux, webDir, uploadDir string) {
	os.MkdirAll(uploadDir, 0o755)
	mux.Handle("/uploads/", http.StripPrefix("/uploads/", immutableCache(http.FileServer(http.Dir(uploadDir)))))
	mux.Handle("/assets/", http.StripPrefix("/assets/", http.FileServer(http.Dir(filepath.Join(webDir, "assets")))))
	mux.Handle("/favicon.ico", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.ServeFile(w, r, filepath.Join(webDir, "favicon.ico"))
	}))
	mux.Handle("/", cleanPageServer(webDir))
}

// cleanPageServer 让页面地址不带 .html；旧地址 301 到干净地址。
func cleanPageServer(webDir string) http.Handler {
	fs := http.FileServer(http.Dir(webDir))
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
				http.ServeFile(w, r, candidate)
				return
			}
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
