//go:build !windows

package main

import (
	"os"
	"os/exec"
)

func openAppWindow(url, dataDir string, quick bool) bool {
	_ = exec.Command("xdg-open", url).Start()
	return false
}

func createShortcuts() bool { return true }

func fatal(msg string) {
	logger.Println("FATAL:", msg)
	os.Stderr.WriteString(msg + "\n")
	os.Exit(1)
}
