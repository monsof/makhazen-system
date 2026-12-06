package main

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"net/http"
	"slices"
	"sync"
	"time"
)

type PermDef struct {
	Key   string `json:"key"`
	Label string `json:"label"`
	Group string `json:"group"`
}

var AllPerms = []PermDef{
	{"items.edit", "إضافة وتعديل الأصناف", "الأصناف"},
	{"items.delete", "حذف الأصناف", "الأصناف"},
	{"moves.create", "تسجيل أذونات الإدخال والإخراج", "الحركة"},
	{"moves.delete", "حذف الحركات والأذونات", "الحركة"},
	{"suppliers.edit", "إدارة الموردين", "الموردين"},
	{"reports.view", "عرض التقارير", "التقارير"},
	{"prices.view", "عرض الأسعار والقيم المالية", "التقارير"},
	{"settings.edit", "الإعدادات والتصنيفات والمخازن", "النظام"},
	{"users.manage", "إدارة المستخدمين والصلاحيات", "النظام"},
	{"backup.manage", "النسخ الاحتياطي والاستعادة", "النظام"},
	{"logs.view", "عرض سجل النشاط", "النظام"},
}

var RolePresets = map[string][]string{
	"admin":      nil, // all
	"keeper":     {"items.edit", "moves.create", "suppliers.edit", "reports.view"},
	"accountant": {"reports.view", "prices.view", "suppliers.edit", "logs.view"},
	"viewer":     {"reports.view"},
}

var RoleLabels = map[string]string{
	"admin": "مدير النظام", "keeper": "أمين مخزن", "accountant": "محاسب", "viewer": "مستخدم عرض",
}

func (u *User) Can(p string) bool {
	if u == nil || !u.Active {
		return false
	}
	if u.Role == "admin" {
		return true
	}
	return slices.Contains(u.Perms, p)
}

func (u *User) EffectivePerms() []string {
	if u.Role == "admin" {
		out := make([]string, 0, len(AllPerms))
		for _, p := range AllPerms {
			out = append(out, p.Key)
		}
		return out
	}
	if u.Perms == nil {
		return []string{}
	}
	return u.Perms
}

// ---------- password hashing ----------

func hashPassword(pw string) (hash, salt string) {
	sb := make([]byte, 16)
	_, _ = rand.Read(sb)
	k, _ := pbkdf2.Key(sha256.New, pw, sb, 120000, 32)
	return hex.EncodeToString(k), hex.EncodeToString(sb)
}

func checkPassword(u *User, pw string) bool {
	sb, err := hex.DecodeString(u.Salt)
	if err != nil {
		return false
	}
	k, _ := pbkdf2.Key(sha256.New, pw, sb, 120000, 32)
	want, _ := hex.DecodeString(u.PassHash)
	return subtle.ConstantTimeCompare(k, want) == 1
}

// ---------- sessions ----------

type Session struct {
	Token    string
	UserID   int
	LastSeen time.Time
}

var (
	sessMu   sync.Mutex
	sessions = map[string]*Session{}
	failMu   sync.Mutex
	failures = map[string]*failInfo{}
)

type failInfo struct {
	count int
	until time.Time
}

const cookieName = "mk_session"

func newSession(uid int) *Session {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	s := &Session{Token: hex.EncodeToString(b), UserID: uid, LastSeen: time.Now()}
	sessMu.Lock()
	sessions[s.Token] = s
	sessMu.Unlock()
	return s
}

func dropSessionsFor(uid int) {
	sessMu.Lock()
	for k, s := range sessions {
		if uid == 0 || s.UserID == uid {
			delete(sessions, k)
		}
	}
	sessMu.Unlock()
}

// currentUser returns a copy of the session user, or nil.
func currentUser(r *http.Request) (*User, *Session) {
	c, err := r.Cookie(cookieName)
	if err != nil {
		return nil, nil
	}
	var timeout int
	store.View(func(db *DB) { timeout = db.Settings.SessionMinutes })
	sessMu.Lock()
	s := sessions[c.Value]
	if s != nil && timeout > 0 && time.Since(s.LastSeen) > time.Duration(timeout)*time.Minute {
		delete(sessions, c.Value)
		s = nil
	}
	if s != nil {
		s.LastSeen = time.Now()
	}
	sessMu.Unlock()
	if s == nil {
		return nil, nil
	}
	var cp *User
	store.View(func(db *DB) {
		if u := db.user(s.UserID); u != nil && u.Active {
			c := *u
			c.Perms = append([]string(nil), u.Perms...)
			cp = &c
		}
	})
	if cp == nil {
		return nil, nil
	}
	return cp, s
}

func loginAllowed(username string) (bool, int) {
	failMu.Lock()
	defer failMu.Unlock()
	f := failures[username]
	if f != nil && time.Now().Before(f.until) {
		return false, int(time.Until(f.until).Seconds()) + 1
	}
	return true, 0
}

func loginFailed(username string) {
	failMu.Lock()
	defer failMu.Unlock()
	f := failures[username]
	if f == nil {
		f = &failInfo{}
		failures[username] = f
	}
	f.count++
	if f.count >= 5 {
		f.until = time.Now().Add(time.Duration(f.count-4) * time.Minute)
	}
}

func loginOK(username string) {
	failMu.Lock()
	delete(failures, username)
	failMu.Unlock()
}

type authedHandler func(w http.ResponseWriter, r *http.Request, u *User)

// need wraps a handler requiring login and (optionally) a permission.
func need(perm string, h authedHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u, _ := currentUser(r)
		if u == nil {
			writeErr(w, http.StatusUnauthorized, "انتهت الجلسة، الرجاء تسجيل الدخول")
			return
		}
		if perm != "" && !u.Can(perm) {
			writeErr(w, http.StatusForbidden, "ليس لديك صلاحية لتنفيذ هذا الإجراء")
			return
		}
		h(w, r, u)
	}
}
