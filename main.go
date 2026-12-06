package main

import (
	"context"
	"embed"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

//go:embed web
var webFS embed.FS

const (
	AppName     = "Makhazen"
	AppNameAr   = "منظومة مخازن"
	AppVersion  = "1.2.0"
	AppAuthorAr = "م. منصف أبوبكر"
)

var (
	dataDir    string
	store      *Store
	logger     = log.New(io.Discard, "", log.LstdFlags)
	activePort int
	activeLan  bool

	shutdownOnce sync.Once
	shutdownCh   = make(chan struct{})
)

func requestShutdown() { shutdownOnce.Do(func() { close(shutdownCh) }) }

func resolveDataDir(flagVal string) string {
	if flagVal != "" {
		return flagVal
	}
	// portable mode: a "data" folder next to the executable
	if exe, err := os.Executable(); err == nil {
		p := filepath.Join(filepath.Dir(exe), "MakhazenData")
		if st, err := os.Stat(p); err == nil && st.IsDir() {
			return p
		}
	}
	base, err := os.UserConfigDir()
	if err != nil || base == "" {
		base, _ = os.UserHomeDir()
	}
	return filepath.Join(base, "MakhazenPro")
}

func staticHandler() http.Handler {
	sub, _ := fs.Sub(webFS, "web")
	fsrv := http.FileServer(http.FS(sub))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		if p == "/" || p == "/index.html" {
			w.Header().Set("Cache-Control", "no-cache")
		} else if strings.HasPrefix(p, "/fonts/") || strings.HasPrefix(p, "/vendor/") {
			w.Header().Set("Cache-Control", "public, max-age=604800")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		fsrv.ServeHTTP(w, r)
	})
}

func pingExisting(url string) bool {
	c := http.Client{Timeout: 1500 * time.Millisecond}
	req, _ := http.NewRequest("GET", url+"api/state", nil)
	resp, err := c.Do(req)
	if err != nil {
		return false
	}
	resp.Body.Close()
	return resp.StatusCode == 200
}

func main() {
	flagData := flag.String("data", "", "data directory")
	headless := flag.Bool("headless", false, "run server only, do not open a window")
	flagPort := flag.Int("port", 0, "override port")
	flag.Parse()

	dataDir = resolveDataDir(*flagData)
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		fatal("تعذّر إنشاء مجلد البيانات:\n" + err.Error())
	}
	if lf, err := os.OpenFile(filepath.Join(dataDir, "app.log"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644); err == nil {
		if st, _ := lf.Stat(); st != nil && st.Size() > 5<<20 {
			lf.Truncate(0)
		}
		logger = log.New(io.MultiWriter(lf, os.Stderr), "", log.LstdFlags)
	}

	var err error
	store, err = OpenStore(dataDir)
	if err != nil {
		fatal("تعذّر فتح قاعدة البيانات:\n" + err.Error())
	}

	var st Settings
	store.View(func(db *DB) { st = db.Settings })
	port := st.Port
	if *flagPort > 0 {
		port = *flagPort
	}
	host := "127.0.0.1"
	if st.LanEnabled {
		host = "0.0.0.0"
	}
	localURL := fmt.Sprintf("http://127.0.0.1:%d/", port)

	ln, err := net.Listen("tcp", fmt.Sprintf("%s:%d", host, port))
	if err != nil {
		// already running? just open a window to it
		if pingExisting(localURL) {
			if !*headless {
				openAppWindow(localURL, dataDir, true)
			}
			return
		}
		ln, err = net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			fatal("تعذّر تشغيل الخادم المحلي:\n" + err.Error())
		}
		port = ln.Addr().(*net.TCPAddr).Port
		localURL = fmt.Sprintf("http://127.0.0.1:%d/", port)
		host = "127.0.0.1"
	}
	activePort, activeLan = port, host == "0.0.0.0"
	logger.Printf("%s %s listening on %s:%d (data: %s)", AppName, AppVersion, host, port, dataDir)

	srv := &http.Server{Handler: newRouter(), ReadHeaderTimeout: 15 * time.Second}
	go func() {
		if err := srv.Serve(ln); err != nil && err != http.ErrServerClosed {
			logger.Println("server error:", err)
		}
	}()
	go store.AutoBackupLoop()

	if !*headless {
		if !st.ShortcutDone {
			go func() {
				if createShortcuts() {
					_ = store.Update(func(db *DB) error { db.Settings.ShortcutDone = true; return nil })
				}
			}()
		}
		go func() {
			launched := openAppWindow(localURL, dataDir, false)
			if launched && !activeLan {
				// window closed: stop unless another window pinged recently
				time.Sleep(4 * time.Second)
				if time.Since(time.Unix(lastPing.Load(), 0)) > 3*time.Second {
					requestShutdown()
				}
			}
		}()
		// safety net for windows opened in a regular browser
		go func() {
			for range time.Tick(30 * time.Second) {
				lp := lastPing.Load()
				if !activeLan && lp > 0 && time.Since(time.Unix(lp, 0)) > 6*time.Minute {
					requestShutdown()
				}
			}
		}()
	}

	<-shutdownCh
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
	logger.Println("stopped")
}
