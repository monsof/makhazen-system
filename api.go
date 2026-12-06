package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

var lastPing atomic.Int64

// ---------- helpers ----------

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, code int, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

type userErr struct{ msg string }

func (e userErr) Error() string     { return e.msg }
func uerr(f string, a ...any) error { return userErr{fmt.Sprintf(f, a...)} }

func respondErr(w http.ResponseWriter, err error) {
	var ue userErr
	if errors.As(err, &ue) {
		writeErr(w, http.StatusBadRequest, ue.msg)
		return
	}
	logger.Println("error:", err)
	writeErr(w, http.StatusInternalServerError, "حدث خطأ أثناء حفظ البيانات: "+err.Error())
}

func readJSON(r *http.Request, v any) error {
	body := http.MaxBytesReader(nil, r.Body, 64<<20)
	dec := json.NewDecoder(body)
	if err := dec.Decode(v); err != nil {
		return uerr("بيانات غير صالحة")
	}
	return nil
}

func idParam(r *http.Request) int {
	n, _ := strconv.Atoi(r.PathValue("id"))
	return n
}

var dateRe = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)

func validDate(s string) bool {
	if !dateRe.MatchString(s) {
		return false
	}
	_, err := time.Parse("2006-01-02", s)
	return err == nil
}

func clean(s string) string { return strings.TrimSpace(s) }

// ---------- views ----------

type UserView struct {
	ID         int      `json:"id"`
	Username   string   `json:"username"`
	FullName   string   `json:"fullName"`
	Role       string   `json:"role"`
	RoleLabel  string   `json:"roleLabel"`
	Perms      []string `json:"perms"`
	Active     bool     `json:"active"`
	CreatedAt  string   `json:"createdAt"`
	LastLogin  string   `json:"lastLogin"`
	MustChange bool     `json:"mustChange"`
}

func viewUser(u *User) UserView {
	return UserView{u.ID, u.Username, u.FullName, u.Role, RoleLabels[u.Role], u.EffectivePerms(), u.Active, u.CreatedAt, u.LastLogin, u.MustChange}
}

type ItemView struct {
	Item
	CategoryName  string          `json:"categoryName"`
	CategoryColor string          `json:"categoryColor"`
	Balance       float64         `json:"balance"`
	Wh            map[int]float64 `json:"wh"`
	NearestExpiry string          `json:"nearestExpiry"`
	Expired       bool            `json:"expired"`
	ExpiringSoon  bool            `json:"expiringSoon"`
	Status        string          `json:"status"`
	Value         float64         `json:"value"`
	HasMoves      bool            `json:"hasMoves"`
}

func buildItemViews(db *DB, u *User) []ItemView {
	bal := db.balances()
	nearest := map[int]string{}
	for _, b := range db.batches() {
		if cur, ok := nearest[b.ItemID]; !ok || b.Expiry < cur {
			nearest[b.ItemID] = b.Expiry
		}
	}
	today := todayStr()
	warn := time.Now().AddDate(0, 0, db.Settings.ExpiryWarnDays).Format("2006-01-02")
	canPrice := u.Can("prices.view")
	out := make([]ItemView, 0, len(db.Items))
	for _, it := range db.Items {
		v := ItemView{Item: *it}
		if c := db.category(it.CategoryID); c != nil {
			v.CategoryName, v.CategoryColor = c.Name, c.Color
		}
		w := bal[it.ID]
		v.HasMoves = w != nil
		v.Wh = map[int]float64{}
		for k, q := range w {
			v.Wh[k] = round3(q)
		}
		v.Balance = totalOf(w, 0)
		v.NearestExpiry = nearest[it.ID]
		if v.NearestExpiry != "" {
			v.Expired = v.NearestExpiry < today
			v.ExpiringSoon = !v.Expired && v.NearestExpiry <= warn
		}
		switch {
		case v.Balance <= 0:
			v.Status = "out"
		case it.MinStock > 0 && v.Balance <= it.MinStock:
			v.Status = "low"
		default:
			v.Status = "ok"
		}
		v.Value = round3(v.Balance * it.PurchasePrice)
		if !canPrice {
			v.PurchasePrice, v.SalePrice, v.Value = 0, 0, 0
		}
		out = append(out, v)
	}
	return out
}

type MoveView struct {
	Movement
	ItemCode      string  `json:"itemCode"`
	ItemName      string  `json:"itemName"`
	Unit          string  `json:"unit"`
	WarehouseName string  `json:"warehouseName"`
	SupplierName  string  `json:"supplierName"`
	UserName      string  `json:"userName"`
	Total         float64 `json:"total"`
	Sign          float64 `json:"sign"`
}

func viewMove(db *DB, m *Movement, canPrice bool) MoveView {
	v := MoveView{Movement: *m, Sign: moveSign[m.Type]}
	if it := db.item(m.ItemID); it != nil {
		v.ItemCode, v.ItemName, v.Unit = it.Code, it.Name, it.Unit
	}
	if w := db.warehouse(m.WarehouseID); w != nil {
		v.WarehouseName = w.Name
	}
	if s := db.supplier(m.SupplierID); s != nil {
		v.SupplierName = s.Name
	}
	if u := db.user(m.UserID); u != nil {
		v.UserName = u.FullName
	}
	v.Total = round3(m.Qty * m.UnitPrice)
	if !canPrice {
		v.UnitPrice, v.Total = 0, 0
	}
	return v
}

// ---------- router ----------

func newRouter() http.Handler {
	mux := http.NewServeMux()

	// public
	mux.HandleFunc("GET /api/state", hState)
	mux.HandleFunc("POST /api/setup", hSetup)
	mux.HandleFunc("POST /api/login", hLogin)
	mux.HandleFunc("POST /api/logout", hLogout)
	mux.HandleFunc("POST /api/ping", func(w http.ResponseWriter, r *http.Request) {
		lastPing.Store(time.Now().Unix())
		writeJSON(w, map[string]any{"ok": true})
	})

	// session
	mux.HandleFunc("POST /api/me/password", need("", hChangeMyPassword))
	mux.HandleFunc("POST /api/me/verify", need("", hVerifyPassword))
	mux.HandleFunc("GET /api/meta", need("", hMeta))
	mux.HandleFunc("POST /api/quit", need("", hQuit))

	// items
	mux.HandleFunc("GET /api/items", need("", hItems))
	mux.HandleFunc("GET /api/items/nextcode", need("", hNextCode))
	mux.HandleFunc("POST /api/items", need("items.edit", hSaveItem))
	mux.HandleFunc("PUT /api/items/{id}", need("items.edit", hSaveItem))
	mux.HandleFunc("DELETE /api/items/{id}", need("items.delete", hDeleteItem))
	mux.HandleFunc("POST /api/items/import", need("items.edit", hImportItems))

	// movements
	mux.HandleFunc("GET /api/movements", need("", hMovements))
	mux.HandleFunc("POST /api/vouchers", need("moves.create", hCreateVoucher))
	mux.HandleFunc("GET /api/vouchers/{no}", need("", hVoucher))
	mux.HandleFunc("DELETE /api/vouchers/{no}", need("moves.delete", hDeleteVoucher))
	mux.HandleFunc("DELETE /api/movements/{id}", need("moves.delete", hDeleteMovement))

	// suppliers
	mux.HandleFunc("GET /api/suppliers", need("", hSuppliers))
	mux.HandleFunc("POST /api/suppliers", need("suppliers.edit", hSaveSupplier))
	mux.HandleFunc("PUT /api/suppliers/{id}", need("suppliers.edit", hSaveSupplier))
	mux.HandleFunc("DELETE /api/suppliers/{id}", need("suppliers.edit", hDeleteSupplier))

	// master data
	mux.HandleFunc("POST /api/categories", need("settings.edit", hSaveCategory))
	mux.HandleFunc("PUT /api/categories/{id}", need("settings.edit", hSaveCategory))
	mux.HandleFunc("DELETE /api/categories/{id}", need("settings.edit", hDeleteCategory))
	mux.HandleFunc("POST /api/warehouses", need("settings.edit", hSaveWarehouse))
	mux.HandleFunc("PUT /api/warehouses/{id}", need("settings.edit", hSaveWarehouse))
	mux.HandleFunc("DELETE /api/warehouses/{id}", need("settings.edit", hDeleteWarehouse))
	mux.HandleFunc("PUT /api/settings", need("settings.edit", hSaveSettings))

	// users
	mux.HandleFunc("GET /api/users", need("users.manage", hUsers))
	mux.HandleFunc("POST /api/users", need("users.manage", hSaveUser))
	mux.HandleFunc("PUT /api/users/{id}", need("users.manage", hSaveUser))
	mux.HandleFunc("DELETE /api/users/{id}", need("users.manage", hDeleteUser))

	// dashboard, reports, logs
	mux.HandleFunc("GET /api/dashboard", need("", hDashboard))
	mux.HandleFunc("GET /api/reports/{name}", need("reports.view", hReport))
	mux.HandleFunc("GET /api/logs", need("logs.view", hLogs))

	// backup
	mux.HandleFunc("GET /api/backups", need("backup.manage", hBackups))
	mux.HandleFunc("POST /api/backups", need("backup.manage", hBackupNow))
	mux.HandleFunc("GET /api/backups/download", need("backup.manage", hBackupDownload))
	mux.HandleFunc("POST /api/backups/restore", need("backup.manage", hRestore))
	mux.HandleFunc("POST /api/backups/restore/{name}", need("backup.manage", hRestoreNamed))
	mux.HandleFunc("GET /api/network", need("", hNetwork))

	// static
	mux.Handle("/", staticHandler())
	return securityHeaders(mux)
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		if r.Method != http.MethodGet && strings.HasPrefix(r.URL.Path, "/api/") {
			// basic CSRF guard: only same-origin JS (custom header) may mutate
			if r.Header.Get("X-Requested-With") != "makhazen" {
				writeErr(w, http.StatusForbidden, "طلب غير مسموح")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

// ---------- auth handlers ----------

func hState(w http.ResponseWriter, r *http.Request) {
	u, _ := currentUser(r)
	var setup bool
	var company, sub, logo string
	store.View(func(db *DB) {
		setup = len(db.Users) == 0
		company, sub, logo = db.Settings.CompanyName, db.Settings.CompanySub, db.Settings.Logo
	})
	res := map[string]any{"setupNeeded": setup, "company": company, "companySub": sub, "logo": logo, "version": AppVersion}
	if u != nil {
		res["user"] = viewUser(u)
	}
	writeJSON(w, res)
}

func setSessionCookie(w http.ResponseWriter, token string) {
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: token, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode})
}

func validPassword(pw string) error {
	if len([]rune(pw)) < 4 {
		return uerr("الرقم السري يجب أن يكون 4 خانات على الأقل")
	}
	return nil
}

var usernameRe = regexp.MustCompile(`^[A-Za-z0-9_.\-\p{Arabic}]{2,32}$`)

func hSetup(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Company, CompanySub, FullName, Username, Password string
	}
	if err := readJSON(r, &req); err != nil {
		respondErr(w, err)
		return
	}
	req.Username = clean(req.Username)
	var user *User
	err := store.Update(func(db *DB) error {
		if len(db.Users) > 0 {
			return uerr("تمت تهيئة النظام مسبقاً")
		}
		if !usernameRe.MatchString(req.Username) {
			return uerr("اسم المستخدم غير صالح (2-32 حرفاً بدون مسافات)")
		}
		if err := validPassword(req.Password); err != nil {
			return err
		}
		h, s := hashPassword(req.Password)
		user = &User{ID: db.nextID("user"), Username: req.Username, FullName: clean(req.FullName), Role: "admin", PassHash: h, Salt: s, Active: true, CreatedAt: nowStr(), LastLogin: nowStr()}
		if user.FullName == "" {
			user.FullName = req.Username
		}
		db.Users = append(db.Users, user)
		if c := clean(req.Company); c != "" {
			db.Settings.CompanyName = c
			db.Settings.CompanySub = clean(req.CompanySub)
		}
		db.log(user, "تهيئة النظام", "إنشاء حساب مدير النظام")
		return nil
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	s := newSession(user.ID)
	setSessionCookie(w, s.Token)
	writeJSON(w, map[string]any{"ok": true, "user": viewUser(user)})
}

func hLogin(w http.ResponseWriter, r *http.Request) {
	var req struct{ Username, Password string }
	if err := readJSON(r, &req); err != nil {
		respondErr(w, err)
		return
	}
	key := strings.ToLower(clean(req.Username))
	if ok, wait := loginAllowed(key); !ok {
		writeErr(w, http.StatusTooManyRequests, fmt.Sprintf("محاولات كثيرة خاطئة. حاول بعد %d ثانية", wait))
		return
	}
	var user *User
	var good bool
	store.View(func(db *DB) {
		if u := db.userByName(key); u != nil {
			user = u
			good = checkPassword(u, req.Password)
		}
	})
	if user == nil || !good {
		loginFailed(key)
		time.Sleep(400 * time.Millisecond)
		writeErr(w, http.StatusUnauthorized, "اسم المستخدم أو الرقم السري غير صحيح")
		return
	}
	if !user.Active {
		writeErr(w, http.StatusForbidden, "هذا الحساب موقوف. راجع مدير النظام")
		return
	}
	loginOK(key)
	_ = store.Update(func(db *DB) error {
		if u := db.user(user.ID); u != nil {
			u.LastLogin = nowStr()
			db.log(u, "تسجيل دخول", "")
		}
		return nil
	})
	s := newSession(user.ID)
	setSessionCookie(w, s.Token)
	writeJSON(w, map[string]any{"ok": true, "user": viewUser(user)})
}

func hLogout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(cookieName); err == nil {
		sessMu.Lock()
		delete(sessions, c.Value)
		sessMu.Unlock()
	}
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: "", Path: "/", MaxAge: -1})
	writeJSON(w, map[string]bool{"ok": true})
}

func hVerifyPassword(w http.ResponseWriter, r *http.Request, u *User) {
	var req struct{ Password string }
	if err := readJSON(r, &req); err != nil {
		respondErr(w, err)
		return
	}
	key := strings.ToLower(u.Username)
	if ok, wait := loginAllowed(key); !ok {
		writeErr(w, http.StatusTooManyRequests, fmt.Sprintf("محاولات كثيرة خاطئة. حاول بعد %d ثانية", wait))
		return
	}
	if !checkPassword(u, req.Password) {
		loginFailed(key)
		writeErr(w, http.StatusUnauthorized, "الرقم السري غير صحيح")
		return
	}
	loginOK(key)
	writeJSON(w, map[string]bool{"ok": true})
}

func hChangeMyPassword(w http.ResponseWriter, r *http.Request, u *User) {
	var req struct{ Current, New string }
	if err := readJSON(r, &req); err != nil {
		respondErr(w, err)
		return
	}
	err := store.Update(func(db *DB) error {
		me := db.user(u.ID)
		if me == nil || !checkPassword(me, req.Current) {
			return uerr("الرقم السري الحالي غير صحيح")
		}
		if err := validPassword(req.New); err != nil {
			return err
		}
		me.PassHash, me.Salt = hashPassword(req.New)
		me.MustChange = false
		db.log(me, "تغيير الرقم السري", "")
		return nil
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, map[string]bool{"ok": true})
}

func hMeta(w http.ResponseWriter, r *http.Request, u *User) {
	var res map[string]any
	store.View(func(db *DB) {
		users := []map[string]any{}
		for _, x := range db.Users {
			users = append(users, map[string]any{"id": x.ID, "fullName": x.FullName})
		}
		st := db.Settings
		res = map[string]any{
			"settings":   st,
			"categories": db.Categories,
			"warehouses": db.Warehouses,
			"suppliers":  db.Suppliers,
			"users":      users,
			"me":         viewUser(u),
			"perms":      AllPerms,
			"roles":      RoleLabels,
			"presets":    RolePresets,
			"version":    AppVersion,
			"dataDir":    dataDir,
			"lanIPs":     lanIPs(),
		}
	})
	writeJSON(w, res)
}

func hQuit(w http.ResponseWriter, r *http.Request, u *User) {
	writeJSON(w, map[string]bool{"ok": true})
	go func() {
		time.Sleep(300 * time.Millisecond)
		requestShutdown()
	}()
}

// ---------- items ----------

func hItems(w http.ResponseWriter, r *http.Request, u *User) {
	var out []ItemView
	store.View(func(db *DB) { out = buildItemViews(db, u) })
	writeJSON(w, out)
}

func hNextCode(w http.ResponseWriter, r *http.Request, u *User) {
	cat, _ := strconv.Atoi(r.URL.Query().Get("categoryId"))
	var code string
	store.View(func(db *DB) { code = db.nextItemCode(cat) })
	writeJSON(w, map[string]string{"code": code})
}

func hSaveItem(w http.ResponseWriter, r *http.Request, u *User) {
	var req Item
	if err := readJSON(r, &req); err != nil {
		respondErr(w, err)
		return
	}
	id := idParam(r)
	var saved Item
	err := store.Update(func(db *DB) error {
		req.Name = clean(req.Name)
		req.Code = strings.ToUpper(clean(req.Code))
		req.Barcode = clean(req.Barcode)
		if req.Name == "" {
			return uerr("اسم الصنف مطلوب")
		}
		if req.MinStock < 0 || req.PurchasePrice < 0 || req.SalePrice < 0 {
			return uerr("القيم الرقمية لا يمكن أن تكون سالبة")
		}
		if req.CategoryID != 0 && db.category(req.CategoryID) == nil {
			return uerr("التصنيف غير موجود")
		}
		if req.Code == "" {
			req.Code = db.nextItemCode(req.CategoryID)
		}
		for _, it := range db.Items {
			if it.ID != id && strings.EqualFold(it.Code, req.Code) {
				return uerr("كود الصنف %s مستخدم لصنف آخر (%s)", req.Code, it.Name)
			}
			if req.Barcode != "" && it.ID != id && it.Barcode == req.Barcode {
				return uerr("الباركود مستخدم للصنف: %s", it.Name)
			}
		}
		if id == 0 {
			req.ID = db.nextID("item")
			req.Active = true
			req.CreatedAt = nowStr()
			it := req
			db.Items = append(db.Items, &it)
			db.log(u, "إضافة صنف", it.Code+" - "+it.Name)
			saved = it
			return nil
		}
		it := db.item(id)
		if it == nil {
			return uerr("الصنف غير موجود")
		}
		canPrice := u.Can("prices.view")
		pp, sp := it.PurchasePrice, it.SalePrice
		req.ID, req.CreatedAt = it.ID, it.CreatedAt
		*it = req
		if !canPrice { // users without price permission cannot change prices
			it.PurchasePrice, it.SalePrice = pp, sp
		}
		db.log(u, "تعديل صنف", it.Code+" - "+it.Name)
		saved = *it
		return nil
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, saved)
}

func hDeleteItem(w http.ResponseWriter, r *http.Request, u *User) {
	id := idParam(r)
	var deactivated bool
	err := store.Update(func(db *DB) error {
		it := db.item(id)
		if it == nil {
			return uerr("الصنف غير موجود")
		}
		for _, m := range db.Movements {
			if m.ItemID == id {
				// has history: deactivate instead of deleting
				it.Active = false
				deactivated = true
				db.log(u, "إيقاف صنف", it.Code+" - "+it.Name+" (له حركات سابقة)")
				return nil
			}
		}
		for i, x := range db.Items {
			if x.ID == id {
				db.Items = append(db.Items[:i], db.Items[i+1:]...)
				break
			}
		}
		db.log(u, "حذف صنف", it.Code+" - "+it.Name)
		return nil
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, map[string]any{"ok": true, "deactivated": deactivated})
}

func hImportItems(w http.ResponseWriter, r *http.Request, u *User) {
	var req struct {
		Items []struct {
			Code, Name, Category, Unit, Location, Barcode  string
			MinStock, PurchasePrice, SalePrice, OpeningQty float64
			Expiry                                         string
		}
		WarehouseID int
	}
	if err := readJSON(r, &req); err != nil {
		respondErr(w, err)
		return
	}
	added, skipped := 0, 0
	err := store.Update(func(db *DB) error {
		wh := req.WarehouseID
		if db.warehouse(wh) == nil {
			wh = db.Warehouses[0].ID
		}
		var openNo string
		for _, x := range req.Items {
			name := clean(x.Name)
			if name == "" {
				skipped++
				continue
			}
			catID := 0
			if cn := clean(x.Category); cn != "" {
				for _, c := range db.Categories {
					if c.Name == cn || strings.EqualFold(c.Prefix, cn) {
						catID = c.ID
					}
				}
				if catID == 0 {
					pfx := strings.ToUpper(asciiPrefix(cn))
					c := &Category{ID: db.nextID("category"), Name: cn, Prefix: pfx, Color: "#5C7CFA"}
					db.Categories = append(db.Categories, c)
					catID = c.ID
				}
			}
			code := strings.ToUpper(clean(x.Code))
			dup := false
			for _, it := range db.Items {
				if (code != "" && strings.EqualFold(it.Code, code)) || it.Name == name {
					dup = true
					break
				}
			}
			if dup {
				skipped++
				continue
			}
			if code == "" {
				code = db.nextItemCode(catID)
			}
			unit := clean(x.Unit)
			if unit == "" {
				unit = "قطعة"
			}
			it := &Item{ID: db.nextID("item"), Code: code, Name: name, CategoryID: catID, Unit: unit, MinStock: x.MinStock,
				PurchasePrice: x.PurchasePrice, SalePrice: x.SalePrice, Location: clean(x.Location), Barcode: clean(x.Barcode),
				WarehouseID: wh, Active: true, CreatedAt: nowStr(), TrackExpiry: validDate(clean(x.Expiry))}
			db.Items = append(db.Items, it)
			if x.OpeningQty > 0 {
				if openNo == "" {
					openNo = db.nextVoucherNo("adj_in")
				}
				db.Movements = append(db.Movements, &Movement{ID: db.nextID("move"), No: openNo, Date: todayStr(), Type: "adj_in", ItemID: it.ID,
					Qty: x.OpeningQty, UnitPrice: x.PurchasePrice, WarehouseID: wh, Expiry: map[bool]string{true: clean(x.Expiry)}[validDate(clean(x.Expiry))],
					Notes: "رصيد افتتاحي (استيراد)", UserID: u.ID, CreatedAt: nowStr()})
			}
			added++
		}
		db.log(u, "استيراد أصناف", fmt.Sprintf("تمت إضافة %d صنف، وتجاهل %d", added, skipped))
		return nil
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, map[string]int{"added": added, "skipped": skipped})
}

func asciiPrefix(s string) string {
	var b strings.Builder
	for _, r := range strings.ToUpper(s) {
		if r >= 'A' && r <= 'Z' {
			b.WriteRune(r)
		}
		if b.Len() == 3 {
			break
		}
	}
	if b.Len() < 2 {
		return fmt.Sprintf("C%02d", time.Now().Nanosecond()%100)
	}
	return b.String()
}

// ---------- movements ----------

func hMovements(w http.ResponseWriter, r *http.Request, u *User) {
	q := r.URL.Query()
	from, to, typ := q.Get("from"), q.Get("to"), q.Get("type")
	wh, _ := strconv.Atoi(q.Get("warehouseId"))
	itemID, _ := strconv.Atoi(q.Get("itemId"))
	text := strings.ToLower(clean(q.Get("q")))
	limit, _ := strconv.Atoi(q.Get("limit"))
	if limit <= 0 {
		limit = 3000
	}
	canPrice := u.Can("prices.view")
	out := []MoveView{}
	store.View(func(db *DB) {
		for i := len(db.Movements) - 1; i >= 0 && len(out) < limit; i-- {
			m := db.Movements[i]
			if from != "" && m.Date < from || to != "" && m.Date > to {
				continue
			}
			if typ != "" {
				if typ == "transfer" {
					if m.Type != "tr_in" && m.Type != "tr_out" {
						continue
					}
				} else if typ == "adj" {
					if m.Type != "adj_in" && m.Type != "adj_out" {
						continue
					}
				} else if m.Type != typ {
					continue
				}
			}
			if wh > 0 && m.WarehouseID != wh || itemID > 0 && m.ItemID != itemID {
				continue
			}
			v := viewMove(db, m, canPrice)
			if text != "" {
				hay := strings.ToLower(v.No + " " + v.ItemCode + " " + v.ItemName + " " + v.Party + " " + v.SupplierName + " " + v.RefNo + " " + v.Notes)
				if !strings.Contains(hay, text) {
					continue
				}
			}
			out = append(out, v)
		}
	})
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Date != out[j].Date {
			return out[i].Date > out[j].Date
		}
		return out[i].ID > out[j].ID
	})
	writeJSON(w, out)
}

type voucherLine struct {
	ItemID    int     `json:"itemId"`
	Qty       float64 `json:"qty"`
	UnitPrice float64 `json:"unitPrice"`
	Expiry    string  `json:"expiry"`
}

type voucherReq struct {
	Type          string        `json:"type"`
	Date          string        `json:"date"`
	WarehouseID   int           `json:"warehouseId"`
	ToWarehouseID int           `json:"toWarehouseId"`
	SupplierID    int           `json:"supplierId"`
	Party         string        `json:"party"`
	RefNo         string        `json:"refNo"`
	Notes         string        `json:"notes"`
	UpdatePrices  bool          `json:"updatePrices"`
	Lines         []voucherLine `json:"lines"`
}

func hCreateVoucher(w http.ResponseWriter, r *http.Request, u *User) {
	var req voucherReq
	if err := readJSON(r, &req); err != nil {
		respondErr(w, err)
		return
	}
	var no string
	err := store.Update(func(db *DB) error {
		var err error
		no, err = createVoucher(db, u, req)
		return err
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, map[string]any{"ok": true, "no": no})
}

var typeLabels = map[string]string{
	"in": "إذن إدخال", "out": "إذن صرف", "ret_in": "مرتجع وارد", "ret_out": "مرتجع لمورد",
	"adj_in": "تسوية بالزيادة", "adj_out": "تسوية بالعجز", "transfer": "تحويل بين المخازن",
	"tr_in": "تحويل وارد", "tr_out": "تحويل صادر",
}

func createVoucher(db *DB, u *User, req voucherReq) (string, error) {
	isTransfer := req.Type == "transfer"
	if _, ok := moveSign[req.Type]; !ok && !isTransfer || req.Type == "tr_in" || req.Type == "tr_out" {
		return "", uerr("نوع الحركة غير صالح")
	}
	if req.Date == "" {
		req.Date = todayStr()
	}
	if !validDate(req.Date) {
		return "", uerr("التاريخ غير صالح")
	}
	if db.warehouse(req.WarehouseID) == nil {
		return "", uerr("الرجاء اختيار المخزن")
	}
	if isTransfer {
		if db.warehouse(req.ToWarehouseID) == nil {
			return "", uerr("الرجاء اختيار المخزن المحوّل إليه")
		}
		if req.ToWarehouseID == req.WarehouseID {
			return "", uerr("لا يمكن التحويل إلى نفس المخزن")
		}
	}
	if req.SupplierID != 0 && db.supplier(req.SupplierID) == nil {
		return "", uerr("المورد غير موجود")
	}
	if len(req.Lines) == 0 {
		return "", uerr("أضف صنفاً واحداً على الأقل")
	}
	outgoing := isTransfer || moveSign[req.Type] < 0
	need := map[int]float64{}
	for i, l := range req.Lines {
		it := db.item(l.ItemID)
		if it == nil {
			return "", uerr("السطر %d: الصنف غير موجود", i+1)
		}
		if !it.Active {
			return "", uerr("الصنف %s موقوف", it.Name)
		}
		if l.Qty <= 0 {
			return "", uerr("السطر %d (%s): الكمية يجب أن تكون أكبر من صفر", i+1, it.Name)
		}
		if l.Expiry != "" && !validDate(l.Expiry) {
			return "", uerr("السطر %d: تاريخ الصلاحية غير صالح", i+1)
		}
		need[l.ItemID] += l.Qty
	}
	if outgoing && !db.Settings.AllowNegative {
		bal := db.balances()
		for id, q := range need {
			have := totalOf(bal[id], req.WarehouseID)
			if q > have+0.0005 {
				it := db.item(id)
				return "", uerr("الكمية المطلوبة من (%s) هي %s والرصيد المتاح في المخزن %s %s فقط", it.Name, fmtNum(q), fmtNum(have), it.Unit)
			}
		}
	}
	canPrice := u.Can("prices.view")
	no := db.nextVoucherNo(req.Type)
	now := nowStr()
	base := Movement{No: no, Date: req.Date, WarehouseID: req.WarehouseID, SupplierID: req.SupplierID, Party: clean(req.Party),
		RefNo: clean(req.RefNo), Notes: clean(req.Notes), UserID: u.ID, CreatedAt: now}
	for _, l := range req.Lines {
		it := db.item(l.ItemID)
		price := l.UnitPrice
		if !canPrice || price <= 0 {
			if req.Type == "out" || req.Type == "ret_in" {
				price = it.SalePrice
			} else {
				price = it.PurchasePrice
			}
		}
		m := base
		m.ItemID, m.Qty, m.UnitPrice = l.ItemID, round3(l.Qty), price
		if isTransfer {
			a, b := m, m
			a.ID, a.Type = db.nextID("move"), "tr_out"
			b.ID, b.Type, b.WarehouseID, b.Expiry = db.nextID("move"), "tr_in", req.ToWarehouseID, l.Expiry
			a.UnitPrice, b.UnitPrice = it.PurchasePrice, it.PurchasePrice
			db.Movements = append(db.Movements, &a, &b)
			continue
		}
		m.ID, m.Type = db.nextID("move"), req.Type
		if moveSign[req.Type] > 0 {
			m.Expiry = l.Expiry
		}
		db.Movements = append(db.Movements, &m)
		if req.Type == "in" && req.UpdatePrices && canPrice && l.UnitPrice > 0 {
			it.PurchasePrice = l.UnitPrice
		}
		if req.Type == "in" && req.SupplierID != 0 && it.SupplierID == 0 {
			it.SupplierID = req.SupplierID
		}
	}
	db.log(u, typeLabels[req.Type], fmt.Sprintf("%s — %d صنف", no, len(req.Lines)))
	return no, nil
}

func hVoucher(w http.ResponseWriter, r *http.Request, u *User) {
	no := r.PathValue("no")
	canPrice := u.Can("prices.view")
	lines := []MoveView{}
	store.View(func(db *DB) {
		for _, m := range db.Movements {
			if m.No == no {
				lines = append(lines, viewMove(db, m, canPrice))
			}
		}
	})
	if len(lines) == 0 {
		writeErr(w, http.StatusNotFound, "الإذن غير موجود")
		return
	}
	writeJSON(w, map[string]any{"no": no, "lines": lines})
}

func hDeleteVoucher(w http.ResponseWriter, r *http.Request, u *User) {
	no := r.PathValue("no")
	err := store.Update(func(db *DB) error {
		kept := db.Movements[:0]
		n := 0
		for _, m := range db.Movements {
			if m.No == no {
				n++
				continue
			}
			kept = append(kept, m)
		}
		if n == 0 {
			return uerr("الإذن غير موجود")
		}
		db.Movements = kept
		db.log(u, "حذف إذن", fmt.Sprintf("%s (%d سطر)", no, n))
		return nil
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, map[string]bool{"ok": true})
}

func hDeleteMovement(w http.ResponseWriter, r *http.Request, u *User) {
	id := idParam(r)
	err := store.Update(func(db *DB) error {
		for i, m := range db.Movements {
			if m.ID == id {
				if m.Type == "tr_in" || m.Type == "tr_out" {
					return uerr("حركات التحويل تُحذف كإذن كامل")
				}
				it := db.item(m.ItemID)
				name := ""
				if it != nil {
					name = it.Name
				}
				db.Movements = append(db.Movements[:i], db.Movements[i+1:]...)
				db.log(u, "حذف حركة", fmt.Sprintf("%s — %s × %s", m.No, name, fmtNum(m.Qty)))
				return nil
			}
		}
		return uerr("الحركة غير موجودة")
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, map[string]bool{"ok": true})
}

// ---------- suppliers ----------

func hSuppliers(w http.ResponseWriter, r *http.Request, u *User) {
	type SV struct {
		Supplier
		Vouchers  int     `json:"vouchers"`
		Total     float64 `json:"total"`
		LastDate  string  `json:"lastDate"`
		ItemCount int     `json:"itemCount"`
	}
	canPrice := u.Can("prices.view")
	out := []SV{}
	store.View(func(db *DB) {
		for _, s := range db.Suppliers {
			v := SV{Supplier: *s}
			nos := map[string]bool{}
			items := map[int]bool{}
			for _, m := range db.Movements {
				if m.SupplierID == s.ID && m.Type == "in" {
					nos[m.No] = true
					items[m.ItemID] = true
					v.Total += m.Qty * m.UnitPrice
					if m.Date > v.LastDate {
						v.LastDate = m.Date
					}
				}
			}
			v.Vouchers, v.ItemCount = len(nos), len(items)
			v.Total = round3(v.Total)
			if !canPrice {
				v.Total = 0
			}
			out = append(out, v)
		}
	})
	writeJSON(w, out)
}

func hSaveSupplier(w http.ResponseWriter, r *http.Request, u *User) {
	var req Supplier
	if err := readJSON(r, &req); err != nil {
		respondErr(w, err)
		return
	}
	id := idParam(r)
	var saved Supplier
	err := store.Update(func(db *DB) error {
		req.Name = clean(req.Name)
		req.Code = strings.ToUpper(clean(req.Code))
		if req.Name == "" {
			return uerr("اسم المورد مطلوب")
		}
		if req.Code == "" {
			req.Code = db.nextSupplierCode()
		}
		for _, s := range db.Suppliers {
			if s.ID != id && strings.EqualFold(s.Code, req.Code) {
				return uerr("كود المورد مستخدم مسبقاً")
			}
		}
		if id == 0 {
			req.ID = db.nextID("supplier")
			req.CreatedAt = nowStr()
			s := req
			db.Suppliers = append(db.Suppliers, &s)
			db.log(u, "إضافة مورد", s.Name)
			saved = s
			return nil
		}
		s := db.supplier(id)
		if s == nil {
			return uerr("المورد غير موجود")
		}
		req.ID, req.CreatedAt = s.ID, s.CreatedAt
		*s = req
		db.log(u, "تعديل مورد", s.Name)
		saved = *s
		return nil
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, saved)
}

func hDeleteSupplier(w http.ResponseWriter, r *http.Request, u *User) {
	id := idParam(r)
	err := store.Update(func(db *DB) error {
		for _, m := range db.Movements {
			if m.SupplierID == id {
				return uerr("لا يمكن حذف المورد لوجود حركات مرتبطة به")
			}
		}
		for i, s := range db.Suppliers {
			if s.ID == id {
				db.Suppliers = append(db.Suppliers[:i], db.Suppliers[i+1:]...)
				for _, it := range db.Items {
					if it.SupplierID == id {
						it.SupplierID = 0
					}
				}
				db.log(u, "حذف مورد", s.Name)
				return nil
			}
		}
		return uerr("المورد غير موجود")
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, map[string]bool{"ok": true})
}

// ---------- categories / warehouses / settings ----------

var prefixRe = regexp.MustCompile(`^[A-Z]{2,5}$`)

func hSaveCategory(w http.ResponseWriter, r *http.Request, u *User) {
	var req Category
	if err := readJSON(r, &req); err != nil {
		respondErr(w, err)
		return
	}
	id := idParam(r)
	err := store.Update(func(db *DB) error {
		req.Name = clean(req.Name)
		req.Prefix = strings.ToUpper(clean(req.Prefix))
		if req.Name == "" {
			return uerr("اسم التصنيف مطلوب")
		}
		if !prefixRe.MatchString(req.Prefix) {
			return uerr("رمز الكود يجب أن يكون من 2 إلى 5 حروف إنجليزية (مثل ELC)")
		}
		for _, c := range db.Categories {
			if c.ID != id && c.Prefix == req.Prefix {
				return uerr("الرمز %s مستخدم لتصنيف: %s", req.Prefix, c.Name)
			}
		}
		if req.Color == "" {
			req.Color = "#0E7C86"
		}
		if id == 0 {
			req.ID = db.nextID("category")
			c := req
			db.Categories = append(db.Categories, &c)
			db.log(u, "إضافة تصنيف", c.Name)
			return nil
		}
		c := db.category(id)
		if c == nil {
			return uerr("التصنيف غير موجود")
		}
		req.ID = id
		*c = req
		db.log(u, "تعديل تصنيف", c.Name)
		return nil
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, map[string]bool{"ok": true})
}

func hDeleteCategory(w http.ResponseWriter, r *http.Request, u *User) {
	id := idParam(r)
	err := store.Update(func(db *DB) error {
		for _, it := range db.Items {
			if it.CategoryID == id {
				return uerr("لا يمكن حذف التصنيف لوجود أصناف مرتبطة به")
			}
		}
		for i, c := range db.Categories {
			if c.ID == id {
				db.Categories = append(db.Categories[:i], db.Categories[i+1:]...)
				db.log(u, "حذف تصنيف", c.Name)
				return nil
			}
		}
		return uerr("التصنيف غير موجود")
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, map[string]bool{"ok": true})
}

func hSaveWarehouse(w http.ResponseWriter, r *http.Request, u *User) {
	var req Warehouse
	if err := readJSON(r, &req); err != nil {
		respondErr(w, err)
		return
	}
	id := idParam(r)
	err := store.Update(func(db *DB) error {
		req.Name = clean(req.Name)
		if req.Name == "" {
			return uerr("اسم المخزن مطلوب")
		}
		if id == 0 {
			req.ID = db.nextID("warehouse")
			x := req
			db.Warehouses = append(db.Warehouses, &x)
			db.log(u, "إضافة مخزن", x.Name)
			return nil
		}
		x := db.warehouse(id)
		if x == nil {
			return uerr("المخزن غير موجود")
		}
		req.ID = id
		*x = req
		db.log(u, "تعديل مخزن", x.Name)
		return nil
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, map[string]bool{"ok": true})
}

func hDeleteWarehouse(w http.ResponseWriter, r *http.Request, u *User) {
	id := idParam(r)
	err := store.Update(func(db *DB) error {
		if len(db.Warehouses) <= 1 {
			return uerr("يجب أن يبقى مخزن واحد على الأقل")
		}
		for _, m := range db.Movements {
			if m.WarehouseID == id {
				return uerr("لا يمكن حذف المخزن لوجود حركات مسجلة عليه")
			}
		}
		for i, x := range db.Warehouses {
			if x.ID == id {
				db.Warehouses = append(db.Warehouses[:i], db.Warehouses[i+1:]...)
				db.log(u, "حذف مخزن", x.Name)
				return nil
			}
		}
		return uerr("المخزن غير موجود")
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, map[string]bool{"ok": true})
}

func hSaveSettings(w http.ResponseWriter, r *http.Request, u *User) {
	var req Settings
	if err := readJSON(r, &req); err != nil {
		respondErr(w, err)
		return
	}
	var restart bool
	err := store.Update(func(db *DB) error {
		cur := &db.Settings
		if req.CodeMode != "prefix" && req.CodeMode != "numeric" {
			req.CodeMode = "prefix"
		}
		if req.CodeDigits < 2 || req.CodeDigits > 8 {
			return uerr("عدد خانات الترقيم يجب أن يكون بين 2 و 8")
		}
		if req.Port < 1024 || req.Port > 65000 {
			return uerr("رقم المنفذ يجب أن يكون بين 1024 و 65000")
		}
		if len(req.Logo) > 700_000 {
			return uerr("حجم الشعار كبير، استخدم صورة أصغر من 500 كيلوبايت")
		}
		units := []string{}
		seen := map[string]bool{}
		for _, x := range req.Units {
			x = clean(x)
			if x != "" && !seen[x] {
				seen[x] = true
				units = append(units, x)
			}
		}
		if len(units) == 0 {
			return uerr("أضف وحدة قياس واحدة على الأقل")
		}
		restart = req.LanEnabled != cur.LanEnabled || req.Port != cur.Port
		cur.CompanyName, cur.CompanySub = clean(req.CompanyName), clean(req.CompanySub)
		cur.Phone, cur.Address = clean(req.Phone), clean(req.Address)
		cur.Currency = clean(req.Currency)
		if cur.Currency == "" {
			cur.Currency = "د.ل"
		}
		cur.Logo = req.Logo
		cur.CodeMode, cur.CodeDigits = req.CodeMode, req.CodeDigits
		if req.NumericStart > 0 {
			cur.NumericStart = req.NumericStart
		}
		if req.ExpiryWarnDays > 0 {
			cur.ExpiryWarnDays = req.ExpiryWarnDays
		}
		cur.AllowNegative = req.AllowNegative
		cur.LanEnabled = req.LanEnabled
		cur.Port = req.Port
		if req.SessionMinutes >= 0 {
			cur.SessionMinutes = req.SessionMinutes
		}
		if req.BackupKeep >= 3 {
			cur.BackupKeep = req.BackupKeep
		}
		cur.Units = units
		db.log(u, "تعديل الإعدادات", "")
		return nil
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, map[string]any{"ok": true, "restartNeeded": restart})
}

// ---------- users ----------

func hUsers(w http.ResponseWriter, r *http.Request, u *User) {
	out := []UserView{}
	store.View(func(db *DB) {
		for _, x := range db.Users {
			out = append(out, viewUser(x))
		}
	})
	writeJSON(w, out)
}

func activeAdmins(db *DB, except int) int {
	n := 0
	for _, x := range db.Users {
		if x.ID != except && x.Active && x.Role == "admin" {
			n++
		}
	}
	return n
}

func hSaveUser(w http.ResponseWriter, r *http.Request, u *User) {
	var req struct {
		Username, FullName, Role, Password string
		Perms                              []string
		Active, MustChange                 bool
	}
	if err := readJSON(r, &req); err != nil {
		respondErr(w, err)
		return
	}
	id := idParam(r)
	err := store.Update(func(db *DB) error {
		req.Username = clean(req.Username)
		if !usernameRe.MatchString(req.Username) {
			return uerr("اسم المستخدم غير صالح (2-32 حرفاً بدون مسافات)")
		}
		if _, ok := RoleLabels[req.Role]; !ok {
			return uerr("الدور غير صالح")
		}
		valid := map[string]bool{}
		for _, p := range AllPerms {
			valid[p.Key] = true
		}
		perms := []string{}
		for _, p := range req.Perms {
			if valid[p] {
				perms = append(perms, p)
			}
		}
		if req.Role == "admin" {
			perms = nil
		}
		if x := db.userByName(req.Username); x != nil && x.ID != id {
			return uerr("اسم المستخدم موجود مسبقاً")
		}
		if id == 0 {
			if err := validPassword(req.Password); err != nil {
				return err
			}
			h, s := hashPassword(req.Password)
			nu := &User{ID: db.nextID("user"), Username: req.Username, FullName: clean(req.FullName), Role: req.Role, Perms: perms,
				PassHash: h, Salt: s, Active: true, CreatedAt: nowStr(), MustChange: req.MustChange}
			if nu.FullName == "" {
				nu.FullName = nu.Username
			}
			db.Users = append(db.Users, nu)
			db.log(u, "إضافة مستخدم", nu.Username+" ("+RoleLabels[nu.Role]+")")
			return nil
		}
		x := db.user(id)
		if x == nil {
			return uerr("المستخدم غير موجود")
		}
		if x.Role == "admin" && (req.Role != "admin" || !req.Active) && activeAdmins(db, x.ID) == 0 {
			return uerr("لا يمكن إيقاف أو تغيير دور آخر مدير للنظام")
		}
		if x.ID == u.ID && !req.Active {
			return uerr("لا يمكنك إيقاف حسابك الحالي")
		}
		x.Username, x.FullName, x.Role, x.Perms, x.Active, x.MustChange = req.Username, clean(req.FullName), req.Role, perms, req.Active, req.MustChange
		if x.FullName == "" {
			x.FullName = x.Username
		}
		if req.Password != "" {
			if err := validPassword(req.Password); err != nil {
				return err
			}
			x.PassHash, x.Salt = hashPassword(req.Password)
			if x.ID != u.ID {
				dropSessionsFor(x.ID)
			}
		}
		if !x.Active {
			dropSessionsFor(x.ID)
		}
		db.log(u, "تعديل مستخدم", x.Username)
		return nil
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, map[string]bool{"ok": true})
}

func hDeleteUser(w http.ResponseWriter, r *http.Request, u *User) {
	id := idParam(r)
	err := store.Update(func(db *DB) error {
		if id == u.ID {
			return uerr("لا يمكنك حذف حسابك الحالي")
		}
		x := db.user(id)
		if x == nil {
			return uerr("المستخدم غير موجود")
		}
		if x.Role == "admin" && activeAdmins(db, x.ID) == 0 {
			return uerr("لا يمكن حذف آخر مدير للنظام")
		}
		for _, m := range db.Movements {
			if m.UserID == id {
				x.Active = false
				dropSessionsFor(id)
				db.log(u, "إيقاف مستخدم", x.Username+" (له حركات مسجلة)")
				return nil
			}
		}
		for i, y := range db.Users {
			if y.ID == id {
				db.Users = append(db.Users[:i], db.Users[i+1:]...)
				break
			}
		}
		dropSessionsFor(id)
		db.log(u, "حذف مستخدم", x.Username)
		return nil
	})
	if err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, map[string]bool{"ok": true})
}

// ---------- logs ----------

func hLogs(w http.ResponseWriter, r *http.Request, u *User) {
	out := []*AuditLog{}
	store.View(func(db *DB) {
		for i := len(db.Logs) - 1; i >= 0 && len(out) < 1500; i-- {
			c := *db.Logs[i]
			out = append(out, &c)
		}
	})
	writeJSON(w, out)
}

// ---------- backups ----------

func hBackups(w http.ResponseWriter, r *http.Request, u *User) {
	files, _ := filepath.Glob(filepath.Join(dataDir, "backups", "backup-*.json"))
	sort.Sort(sort.Reverse(sort.StringSlice(files)))
	type B struct {
		Name string `json:"name"`
		Size int64  `json:"size"`
		Time string `json:"time"`
	}
	out := []B{}
	for _, f := range files {
		st, err := os.Stat(f)
		if err != nil {
			continue
		}
		out = append(out, B{filepath.Base(f), st.Size(), st.ModTime().Format("2006-01-02 15:04")})
	}
	writeJSON(w, map[string]any{"backups": out, "dir": filepath.Join(dataDir, "backups")})
}

func hBackupNow(w http.ResponseWriter, r *http.Request, u *User) {
	name, err := store.Backup("manual")
	if err != nil {
		respondErr(w, err)
		return
	}
	_ = store.Update(func(db *DB) error { db.log(u, "نسخة احتياطية", name); return nil })
	writeJSON(w, map[string]string{"name": name})
}

func hBackupDownload(w http.ResponseWriter, r *http.Request, u *User) {
	var b []byte
	store.View(func(db *DB) { b, _ = json.MarshalIndent(db, "", " ") })
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="makhazen-backup-%s.json"`, time.Now().Format("20060102-1504")))
	_, _ = w.Write(b)
}

func restoreFrom(b []byte, u *User) error {
	nd := &DB{}
	if err := json.Unmarshal(b, nd); err != nil {
		return uerr("الملف ليس نسخة احتياطية صالحة")
	}
	if len(nd.Users) == 0 {
		return uerr("النسخة الاحتياطية لا تحتوي على مستخدمين")
	}
	store.mu.Lock()
	defer store.mu.Unlock()
	if _, err := store.backupLocked("before-restore"); err != nil {
		return err
	}
	store.db = nd
	store.normalize()
	store.db.log(u, "استعادة نسخة احتياطية", "")
	if err := store.saveLocked(); err != nil {
		return err
	}
	dropSessionsFor(0)
	return nil
}

func hRestore(w http.ResponseWriter, r *http.Request, u *User) {
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 200<<20))
	if err != nil {
		respondErr(w, uerr("تعذّر قراءة الملف"))
		return
	}
	if err := restoreFrom(b, u); err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, map[string]bool{"ok": true})
}

func hRestoreNamed(w http.ResponseWriter, r *http.Request, u *User) {
	name := filepath.Base(r.PathValue("name"))
	if !strings.HasPrefix(name, "backup-") || !strings.HasSuffix(name, ".json") {
		respondErr(w, uerr("اسم ملف غير صالح"))
		return
	}
	b, err := os.ReadFile(filepath.Join(dataDir, "backups", name))
	if err != nil {
		respondErr(w, uerr("الملف غير موجود"))
		return
	}
	if err := restoreFrom(b, u); err != nil {
		respondErr(w, err)
		return
	}
	writeJSON(w, map[string]bool{"ok": true})
}

func lanIPs() []string {
	out := []string{}
	ifaces, _ := net.Interfaces()
	for _, ifc := range ifaces {
		if ifc.Flags&net.FlagUp == 0 || ifc.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := ifc.Addrs()
		for _, a := range addrs {
			if ipn, ok := a.(*net.IPNet); ok && ipn.IP.To4() != nil && !ipn.IP.IsLinkLocalUnicast() {
				out = append(out, ipn.IP.String())
			}
		}
	}
	return out
}

func hNetwork(w http.ResponseWriter, r *http.Request, u *User) {
	var st Settings
	store.View(func(db *DB) { st = db.Settings })
	writeJSON(w, map[string]any{"ips": lanIPs(), "port": st.Port, "lan": st.LanEnabled, "activePort": activePort, "activeLan": activeLan})
}

func fmtNum(f float64) string {
	s := strconv.FormatFloat(round3(f), 'f', -1, 64)
	return s
}
