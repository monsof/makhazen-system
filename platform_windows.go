//go:build windows

package main

import (
	"encoding/base64"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"
	"unicode/utf16"
	"unsafe"
)

func findBrowser() string {
	env := func(k string) string { return os.Getenv(k) }
	cands := []string{
		filepath.Join(env("ProgramFiles(x86)"), `Microsoft\Edge\Application\msedge.exe`),
		filepath.Join(env("ProgramFiles"), `Microsoft\Edge\Application\msedge.exe`),
		filepath.Join(env("LocalAppData"), `Microsoft\Edge\Application\msedge.exe`),
		filepath.Join(env("ProgramFiles"), `Google\Chrome\Application\chrome.exe`),
		filepath.Join(env("ProgramFiles(x86)"), `Google\Chrome\Application\chrome.exe`),
		filepath.Join(env("LocalAppData"), `Google\Chrome\Application\chrome.exe`),
	}
	for _, c := range cands {
		if st, err := os.Stat(c); err == nil && !st.IsDir() {
			return c
		}
	}
	return ""
}

// openAppWindow opens the UI in a chromeless app window and blocks until it closes.
// It returns true only if it really waited for the window to be closed.
func openAppWindow(url, dataDir string, quick bool) bool {
	b := findBrowser()
	if b == "" {
		exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
		return false
	}
	base, err := os.UserCacheDir() // %LocalAppData%: keeps the browser profile out of the roaming data
	if err != nil {
		base = dataDir
	}
	profile := filepath.Join(base, "MakhazenPro", "window")
	cmd := exec.Command(b,
		"--app="+url,
		"--user-data-dir="+profile,
		"--no-first-run", "--no-default-browser-check", "--disable-sync",
		"--disable-background-mode", "--disable-background-networking",
		"--disable-features=Translate,msEdgeSidebarV2,msHubApps,EdgeCollections",
		"--window-size=1440,900",
	)
	start := time.Now()
	if err := cmd.Start(); err != nil {
		exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
		return false
	}
	if quick {
		return false
	}
	_ = cmd.Wait()
	return time.Since(start) > 6*time.Second
}

func psEncoded(script string) string {
	u := utf16.Encode([]rune(script))
	b := make([]byte, len(u)*2)
	for i, v := range u {
		b[i*2] = byte(v)
		b[i*2+1] = byte(v >> 8)
	}
	return base64.StdEncoding.EncodeToString(b)
}

func createShortcuts() bool {
	exe, err := os.Executable()
	if err != nil {
		return false
	}
	script := `$ErrorActionPreference='Stop'
$w = New-Object -ComObject WScript.Shell
$targets = @([Environment]::GetFolderPath('Desktop'), (Join-Path ([Environment]::GetFolderPath('Programs')) ''))
foreach ($d in $targets) {
  if (-not (Test-Path $d)) { continue }
  $s = $w.CreateShortcut((Join-Path $d '` + AppNameAr + `.lnk'))
  $s.TargetPath = '` + exe + `'
  $s.WorkingDirectory = '` + filepath.Dir(exe) + `'
  $s.IconLocation = '` + exe + `,0'
  $s.Description = 'منظومة إدارة المخازن - إعداد ` + AppAuthorAr + `'
  $s.Save()
}`
	cmd := exec.Command("powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", psEncoded(script))
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
	if err := cmd.Run(); err != nil {
		logger.Println("shortcut:", err)
		return false
	}
	return true
}

func fatal(msg string) {
	logger.Println("FATAL:", msg)
	user32 := syscall.NewLazyDLL("user32.dll")
	mb := user32.NewProc("MessageBoxW")
	t, _ := syscall.UTF16PtrFromString(msg)
	c, _ := syscall.UTF16PtrFromString(AppNameAr)
	mb.Call(0, uintptr(unsafe.Pointer(t)), uintptr(unsafe.Pointer(c)), 0x10|0x2000|0x80000)
	os.Exit(1)
}
