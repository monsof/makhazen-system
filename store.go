package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// ---------- Data model ----------

type Settings struct {
	CompanyName    string   `json:"companyName"`
	CompanySub     string   `json:"companySub"`
	Phone          string   `json:"phone"`
	Address        string   `json:"address"`
	Currency       string   `json:"currency"`
	Logo           string   `json:"logo"`
	CodeMode       string   `json:"codeMode"` // prefix | numeric
	CodeDigits     int      `json:"codeDigits"`
	NumericStart   int      `json:"numericStart"`
	ExpiryWarnDays int      `json:"expiryWarnDays"`
	AllowNegative  bool     `json:"allowNegative"`
	LanEnabled     bool     `json:"lanEnabled"`
	Port           int      `json:"port"`
	SessionMinutes int      `json:"sessionMinutes"`
	BackupKeep     int      `json:"backupKeep"`
	Units          []string `json:"units"`
	ShortcutDone   bool     `json:"shortcutDone"`
	LastBackup     string   `json:"lastBackup"`
}

type User struct {
	ID         int      `json:"id"`
	Username   string   `json:"username"`
	FullName   string   `json:"fullName"`
	Role       string   `json:"role"`
	Perms      []string `json:"perms"`
	PassHash   string   `json:"passHash"`
	Salt       string   `json:"salt"`
	Active     bool     `json:"active"`
	CreatedAt  string   `json:"createdAt"`
	LastLogin  string   `json:"lastLogin"`
	MustChange bool     `json:"mustChange"`
}

type Category struct {
	ID     int    `json:"id"`
	Name   string `json:"name"`
	Prefix string `json:"prefix"`
	Color  string `json:"color"`
}

type Warehouse struct {
	ID       int    `json:"id"`
	Name     string `json:"name"`
	Location string `json:"location"`
	Keeper   string `json:"keeper"`
	Notes    string `json:"notes"`
}

type Supplier struct {
	ID        int    `json:"id"`
	Code      string `json:"code"`
	Name      string `json:"name"`
	Phone     string `json:"phone"`
	Email     string `json:"email"`
	Address   string `json:"address"`
	Notes     string `json:"notes"`
	CreatedAt string `json:"createdAt"`
}

type Item struct {
	ID            int     `json:"id"`
	Code          string  `json:"code"`
	Barcode       string  `json:"barcode"`
	Name          string  `json:"name"`
	CategoryID    int     `json:"categoryId"`
	Unit          string  `json:"unit"`
	MinStock      float64 `json:"minStock"`
	PurchasePrice float64 `json:"purchasePrice"`
	SalePrice     float64 `json:"salePrice"`
	Location      string  `json:"location"`
	WarehouseID   int     `json:"warehouseId"`
	SupplierID    int     `json:"supplierId"`
	TrackExpiry   bool    `json:"trackExpiry"`
	Notes         string  `json:"notes"`
	Active        bool    `json:"active"`
	CreatedAt     string  `json:"createdAt"`
}

type Movement struct {
	ID          int     `json:"id"`
	No          string  `json:"no"`
	Date        string  `json:"date"`
	Type        string  `json:"type"`
	ItemID      int     `json:"itemId"`
	Qty         float64 `json:"qty"`
	UnitPrice   float64 `json:"unitPrice"`
	WarehouseID int     `json:"warehouseId"`
	SupplierID  int     `json:"supplierId"`
	Party       string  `json:"party"`
	Expiry      string  `json:"expiry"`
	RefNo       string  `json:"refNo"`
	Notes       string  `json:"notes"`
	UserID      int     `json:"userId"`
	CreatedAt   string  `json:"createdAt"`
}

type AuditLog struct {
	ID       int    `json:"id"`
	Time     string `json:"time"`
	UserID   int    `json:"userId"`
	Username string `json:"username"`
	Action   string `json:"action"`
	Details  string `json:"details"`
}

type DB struct {
	Version    int            `json:"version"`
	Settings   Settings       `json:"settings"`
	Users      []*User        `json:"users"`
	Categories []*Category    `json:"categories"`
	Warehouses []*Warehouse   `json:"warehouses"`
	Suppliers  []*Supplier    `json:"suppliers"`
	Items      []*Item        `json:"items"`
	Movements  []*Movement    `json:"movements"`
	Logs       []*AuditLog    `json:"logs"`
	Seq        map[string]int `json:"seq"`
}

// Movement types: sign of stock effect
var moveSign = map[string]float64{
	"in":      1,  // إدخال / شراء
	"out":     -1, // إخراج / صرف
	"ret_in":  1,  // مرتجع وارد
	"ret_out": -1, // مرتجع إلى مورد
	"adj_in":  1,  // تسوية بالزيادة
	"adj_out": -1, // تسوية بالعجز / تالف
	"tr_in":   1,  // تحويل وارد
	"tr_out":  -1, // تحويل صادر
}

var movePrefix = map[string]string{
	"in": "IN", "out": "OUT", "ret_in": "RTI", "ret_out": "RTO",
	"adj_in": "ADJ", "adj_out": "ADJ", "transfer": "TRF",
}

func defaultDB() *DB {
	now := nowStr()
	return &DB{
		Version: 1,
		Settings: Settings{
			CompanyName:    "",
			Currency:       "د.ل",
			CodeMode:       "prefix",
			CodeDigits:     4,
			NumericStart:   100001,
			ExpiryWarnDays: 30,
			Port:           47821,
			SessionMinutes: 30,
			BackupKeep:     30,
			Units:          []string{"قطعة", "علبة", "كرتونة", "كيلو", "لتر", "متر", "طقم", "رزمة", "كيس", "جالون"},
		},
		Users: []*User{},
		Categories: []*Category{
			{ID: 1, Name: "أجهزة كهربائية", Prefix: "ELC", Color: "#0E7C86"},
			{ID: 2, Name: "أدوات مكتبية", Prefix: "OFF", Color: "#6D5BD0"},
			{ID: 3, Name: "مواد تنظيف", Prefix: "CLN", Color: "#2F9E44"},
			{ID: 4, Name: "مواد غذائية", Prefix: "FOD", Color: "#E8590C"},
		},
		Warehouses: []*Warehouse{{ID: 1, Name: "المخزن الرئيسي", Location: ""}},
		Suppliers:  []*Supplier{},
		Items:      []*Item{},
		Movements:  []*Movement{},
		Logs:       []*AuditLog{{ID: 1, Time: now, Action: "تهيئة", Details: "تم إنشاء قاعدة البيانات"}},
		Seq:        map[string]int{"category": 4, "warehouse": 1, "log": 1},
	}
}

// ---------- Store ----------

type Store struct {
	mu   sync.RWMutex
	dir  string
	path string
	db   *DB
}

func OpenStore(dir string) (*Store, error) {
	s := &Store{dir: dir, path: filepath.Join(dir, "data.json")}
	if err := os.MkdirAll(filepath.Join(dir, "backups"), 0o755); err != nil {
		return nil, err
	}
	b, err := os.ReadFile(s.path)
	if errors.Is(err, os.ErrNotExist) {
		s.db = defaultDB()
		s.migrate()
		return s, s.saveLocked()
	}
	if err != nil {
		return nil, err
	}
	db := &DB{}
	if err := json.Unmarshal(b, db); err != nil {
		// keep the damaged file aside and try the latest backup
		_ = os.Rename(s.path, s.path+".damaged-"+time.Now().Format("20060102-150405"))
		if bk := latestBackup(dir); bk != "" {
			if b2, e2 := os.ReadFile(bk); e2 == nil && json.Unmarshal(b2, db) == nil {
				s.db = db
				s.normalize()
				return s, s.saveLocked()
			}
		}
		return nil, fmt.Errorf("ملف البيانات تالف ولم يتم العثور على نسخة احتياطية صالحة: %v", err)
	}
	s.db = db
	s.normalize()
	if s.migrate() {
		if err := s.saveLocked(); err != nil {
			return nil, err
		}
	}
	return s, nil
}

// migrate upgrades older data files; returns true when something changed.
func (s *Store) migrate() bool {
	d := s.db
	changed := false
	if d.Version < 2 {
		// v1.1 data-format bump (company name/logo are set by the user from الإعدادات)
		d.Version = 2
		changed = true
	}
	return changed
}

func (s *Store) normalize() {
	d := s.db
	if d.Seq == nil {
		d.Seq = map[string]int{}
	}
	def := defaultDB().Settings
	st := &d.Settings
	if st.Currency == "" {
		st.Currency = def.Currency
	}
	if st.CodeMode == "" {
		st.CodeMode = def.CodeMode
	}
	if st.CodeDigits <= 0 {
		st.CodeDigits = def.CodeDigits
	}
	if st.NumericStart <= 0 {
		st.NumericStart = def.NumericStart
	}
	if st.ExpiryWarnDays <= 0 {
		st.ExpiryWarnDays = def.ExpiryWarnDays
	}
	if st.Port <= 0 {
		st.Port = def.Port
	}
	if st.BackupKeep <= 0 {
		st.BackupKeep = def.BackupKeep
	}
	if len(st.Units) == 0 {
		st.Units = def.Units
	}
	for _, x := range []*[]*AuditLog{&d.Logs} {
		if *x == nil {
			*x = []*AuditLog{}
		}
	}
	if d.Users == nil {
		d.Users = []*User{}
	}
	if d.Items == nil {
		d.Items = []*Item{}
	}
	if d.Movements == nil {
		d.Movements = []*Movement{}
	}
	if d.Suppliers == nil {
		d.Suppliers = []*Supplier{}
	}
	if d.Categories == nil {
		d.Categories = []*Category{}
	}
	if d.Warehouses == nil || len(d.Warehouses) == 0 {
		d.Warehouses = []*Warehouse{{ID: 1, Name: "المخزن الرئيسي"}}
		if d.Seq["warehouse"] < 1 {
			d.Seq["warehouse"] = 1
		}
	}
}

func (s *Store) saveLocked() error {
	b, err := json.Marshal(s.db)
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	f, err := os.Create(tmp)
	if err != nil {
		return err
	}
	if _, err := f.Write(b); err != nil {
		f.Close()
		return err
	}
	if err := f.Sync(); err != nil {
		f.Close()
		return err
	}
	f.Close()
	// antivirus/indexers on Windows can briefly lock the file: retry the swap
	var rerr error
	for i := 0; i < 8; i++ {
		if rerr = os.Rename(tmp, s.path); rerr == nil {
			return nil
		}
		time.Sleep(time.Duration(40*(i+1)) * time.Millisecond)
	}
	return rerr
}

// View runs fn with a read lock.
func (s *Store) View(fn func(db *DB)) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	fn(s.db)
}

// Update runs fn with a write lock and persists the result.
func (s *Store) Update(fn func(db *DB) error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := fn(s.db); err != nil {
		return err
	}
	return s.saveLocked()
}

func (d *DB) nextID(kind string) int {
	d.Seq[kind]++
	return d.Seq[kind]
}

func (d *DB) log(u *User, action, details string) {
	l := &AuditLog{ID: d.nextID("log"), Time: nowStr(), Action: action, Details: details}
	if u != nil {
		l.UserID = u.ID
		l.Username = u.FullName
		if l.Username == "" {
			l.Username = u.Username
		}
	}
	d.Logs = append(d.Logs, l)
	if len(d.Logs) > 8000 {
		d.Logs = d.Logs[len(d.Logs)-8000:]
	}
}

// ---------- Lookups ----------

func (d *DB) item(id int) *Item {
	for _, x := range d.Items {
		if x.ID == id {
			return x
		}
	}
	return nil
}
func (d *DB) user(id int) *User {
	for _, x := range d.Users {
		if x.ID == id {
			return x
		}
	}
	return nil
}
func (d *DB) userByName(name string) *User {
	for _, x := range d.Users {
		if strings.EqualFold(x.Username, name) {
			return x
		}
	}
	return nil
}
func (d *DB) category(id int) *Category {
	for _, x := range d.Categories {
		if x.ID == id {
			return x
		}
	}
	return nil
}
func (d *DB) warehouse(id int) *Warehouse {
	for _, x := range d.Warehouses {
		if x.ID == id {
			return x
		}
	}
	return nil
}
func (d *DB) supplier(id int) *Supplier {
	for _, x := range d.Suppliers {
		if x.ID == id {
			return x
		}
	}
	return nil
}

// ---------- Stock computations ----------

// balances: itemID -> warehouseID -> qty
func (d *DB) balances() map[int]map[int]float64 {
	m := map[int]map[int]float64{}
	for _, mv := range d.Movements {
		w := m[mv.ItemID]
		if w == nil {
			w = map[int]float64{}
			m[mv.ItemID] = w
		}
		w[mv.WarehouseID] += moveSign[mv.Type] * mv.Qty
	}
	return m
}

func totalOf(w map[int]float64, wh int) float64 {
	if wh > 0 {
		return round3(w[wh])
	}
	t := 0.0
	for _, v := range w {
		t += v
	}
	return round3(t)
}

type Batch struct {
	ItemID      int     `json:"itemId"`
	WarehouseID int     `json:"warehouseId"`
	Expiry      string  `json:"expiry"`
	Remaining   float64 `json:"remaining"`
	MoveNo      string  `json:"moveNo"`
	Date        string  `json:"date"`
}

// batches computes remaining quantities per expiry batch. Movements are replayed
// chronologically and each outflow consumes the earliest-expiring batch available
// at that moment (FEFO).
func (d *DB) batches() []Batch {
	type key struct{ item, wh int }
	moves := make([]*Movement, len(d.Movements))
	copy(moves, d.Movements)
	sort.SliceStable(moves, func(i, j int) bool {
		if moves[i].Date != moves[j].Date {
			return moves[i].Date < moves[j].Date
		}
		return moves[i].ID < moves[j].ID
	})
	exp := func(s string) string {
		if s == "" {
			return "9999-12-31"
		}
		return s
	}
	stock := map[key][]*Batch{}
	for _, mv := range moves {
		k := key{mv.ItemID, mv.WarehouseID}
		if moveSign[mv.Type] > 0 {
			stock[k] = append(stock[k], &Batch{ItemID: mv.ItemID, WarehouseID: mv.WarehouseID, Expiry: mv.Expiry, Remaining: mv.Qty, MoveNo: mv.No, Date: mv.Date})
			continue
		}
		list := stock[k]
		sort.SliceStable(list, func(i, j int) bool { return exp(list[i].Expiry) < exp(list[j].Expiry) })
		left := mv.Qty
		for _, b := range list {
			if left <= 0 {
				break
			}
			take := b.Remaining
			if take > left {
				take = left
			}
			b.Remaining -= take
			left -= take
		}
	}
	var res []Batch
	for _, list := range stock {
		for _, b := range list {
			if b.Remaining > 0.0005 && b.Expiry != "" {
				c := *b
				c.Remaining = round3(c.Remaining)
				res = append(res, c)
			}
		}
	}
	sort.Slice(res, func(i, j int) bool {
		if res[i].Expiry != res[j].Expiry {
			return res[i].Expiry < res[j].Expiry
		}
		return res[i].ItemID < res[j].ItemID
	})
	return res
}

// ---------- Codes ----------

func (d *DB) nextItemCode(catID int) string {
	st := d.Settings
	if st.CodeMode == "numeric" {
		max := st.NumericStart - 1
		for _, it := range d.Items {
			var n int
			if _, err := fmt.Sscanf(it.Code, "%d", &n); err == nil && fmt.Sprint(n) == it.Code && n > max {
				max = n
			}
		}
		return fmt.Sprint(max + 1)
	}
	prefix := "ITM"
	if c := d.category(catID); c != nil && c.Prefix != "" {
		prefix = strings.ToUpper(c.Prefix)
	}
	max := 0
	for _, it := range d.Items {
		if strings.HasPrefix(strings.ToUpper(it.Code), prefix+"-") {
			var n int
			if _, err := fmt.Sscanf(it.Code[len(prefix)+1:], "%d", &n); err == nil && n > max {
				max = n
			}
		}
	}
	return fmt.Sprintf("%s-%0*d", prefix, st.CodeDigits, max+1)
}

func (d *DB) nextSupplierCode() string {
	max := 0
	for _, s := range d.Suppliers {
		var n int
		if strings.HasPrefix(s.Code, "SUP-") {
			if _, err := fmt.Sscanf(s.Code[4:], "%d", &n); err == nil && n > max {
				max = n
			}
		}
	}
	return fmt.Sprintf("SUP-%03d", max+1)
}

func (d *DB) nextVoucherNo(kind string) string {
	p := movePrefix[kind]
	if p == "" {
		p = "MV"
	}
	n := d.nextID("vno_" + p)
	return fmt.Sprintf("%s-%06d", p, n)
}

// ---------- Backups ----------

func latestBackup(dir string) string {
	files, _ := filepath.Glob(filepath.Join(dir, "backups", "backup-*.json"))
	if len(files) == 0 {
		return ""
	}
	sort.Strings(files)
	return files[len(files)-1]
}

func (s *Store) Backup(tag string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.backupLocked(tag)
}

func (s *Store) backupLocked(tag string) (string, error) {
	b, err := json.Marshal(s.db)
	if err != nil {
		return "", err
	}
	name := "backup-" + time.Now().Format("20060102-150405")
	if tag != "" {
		name += "-" + tag
	}
	name += ".json"
	p := filepath.Join(s.dir, "backups", name)
	if err := os.WriteFile(p, b, 0o644); err != nil {
		return "", err
	}
	s.db.Settings.LastBackup = nowStr()
	_ = s.saveLocked()
	// retention
	files, _ := filepath.Glob(filepath.Join(s.dir, "backups", "backup-*.json"))
	sort.Strings(files)
	keep := s.db.Settings.BackupKeep
	if keep < 3 {
		keep = 3
	}
	for len(files) > keep {
		_ = os.Remove(files[0])
		files = files[1:]
	}
	return name, nil
}

func (s *Store) AutoBackupLoop() {
	check := func() {
		var last string
		s.View(func(db *DB) { last = db.Settings.LastBackup })
		t, err := time.ParseInLocation("2006-01-02 15:04:05", last, time.Local)
		if last == "" || err != nil || time.Since(t) > 20*time.Hour {
			if _, err := s.Backup("auto"); err != nil {
				logger.Println("auto backup failed:", err)
			}
		}
	}
	time.Sleep(15 * time.Second)
	check()
	for range time.Tick(time.Hour) {
		check()
	}
}

// ---------- helpers ----------

func nowStr() string   { return time.Now().Format("2006-01-02 15:04:05") }
func todayStr() string { return time.Now().Format("2006-01-02") }

func round3(f float64) float64 {
	if f < 0 {
		return -round3(-f)
	}
	return float64(int64(f*1000+0.5)) / 1000
}
