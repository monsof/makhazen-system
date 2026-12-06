package main

import (
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
)

func hDashboard(w http.ResponseWriter, r *http.Request, u *User) {
	canPrice := u.Can("prices.view")
	res := map[string]any{}
	store.View(func(db *DB) {
		items := buildItemViews(db, u)
		today := todayStr()
		var active, low, outc, expiring, expired int
		var value, saleValue float64
		lowList := []ItemView{}
		catVal := map[int]float64{}
		catCnt := map[int]int{}
		for _, it := range items {
			if !it.Active {
				continue
			}
			active++
			if it.Balance > 0 {
				value += it.Balance * it.PurchasePrice
				saleValue += it.Balance * it.SalePrice
				catVal[it.CategoryID] += it.Balance * it.PurchasePrice
			}
			catCnt[it.CategoryID]++
			switch it.Status {
			case "low":
				low++
				lowList = append(lowList, it)
			case "out":
				outc++
				if it.MinStock > 0 || it.HasMoves {
					lowList = append(lowList, it)
				}
			}
		}
		sort.SliceStable(lowList, func(i, j int) bool {
			ri := lowList[i].Balance - lowList[i].MinStock
			rj := lowList[j].Balance - lowList[j].MinStock
			return ri < rj
		})
		if len(lowList) > 7 {
			lowList = lowList[:7]
		}
		warn := time.Now().AddDate(0, 0, db.Settings.ExpiryWarnDays).Format("2006-01-02")
		expList := []map[string]any{}
		for _, b := range db.batches() {
			if b.Expiry < today {
				expired++
			} else if b.Expiry <= warn {
				expiring++
			} else {
				continue
			}
			if len(expList) < 7 {
				it := db.item(b.ItemID)
				wh := db.warehouse(b.WarehouseID)
				e := map[string]any{"expiry": b.Expiry, "qty": b.Remaining, "expired": b.Expiry < today, "days": daysUntil(b.Expiry)}
				if it != nil {
					e["name"], e["code"], e["unit"] = it.Name, it.Code, it.Unit
				}
				if wh != nil {
					e["warehouse"] = wh.Name
				}
				expList = append(expList, e)
			}
		}

		// last 14 days series
		type day struct {
			Date     string  `json:"date"`
			InVal    float64 `json:"inVal"`
			OutVal   float64 `json:"outVal"`
			InCount  int     `json:"inCount"`
			OutCount int     `json:"outCount"`
		}
		series := make([]day, 14)
		idx := map[string]int{}
		for i := 0; i < 14; i++ {
			d := time.Now().AddDate(0, 0, i-13).Format("2006-01-02")
			series[i].Date = d
			idx[d] = i
		}
		monthStart := time.Now().Format("2006-01") + "-01"
		since30 := time.Now().AddDate(0, 0, -30).Format("2006-01-02")
		var todayIn, todayOut int
		var monthIn, monthOut float64
		topOut := map[int]float64{}
		for _, m := range db.Movements {
			sign := moveSign[m.Type]
			isTr := m.Type == "tr_in" || m.Type == "tr_out"
			if i, ok := idx[m.Date]; ok && !isTr {
				if sign > 0 {
					series[i].InVal += m.Qty * m.UnitPrice
					series[i].InCount++
				} else {
					series[i].OutVal += m.Qty * m.UnitPrice
					series[i].OutCount++
				}
			}
			if m.Date == today && !isTr {
				if sign > 0 {
					todayIn++
				} else {
					todayOut++
				}
			}
			if m.Date >= monthStart {
				if m.Type == "in" {
					monthIn += m.Qty * m.UnitPrice
				} else if m.Type == "out" {
					monthOut += m.Qty * m.UnitPrice
				}
			}
			if m.Type == "out" && m.Date >= since30 {
				topOut[m.ItemID] += m.Qty
			}
		}
		for i := range series {
			series[i].InVal, series[i].OutVal = round3(series[i].InVal), round3(series[i].OutVal)
			if !canPrice {
				series[i].InVal, series[i].OutVal = 0, 0
			}
		}
		type kv struct {
			id int
			q  float64
		}
		tops := []kv{}
		for k, v := range topOut {
			tops = append(tops, kv{k, v})
		}
		sort.Slice(tops, func(i, j int) bool { return tops[i].q > tops[j].q })
		topList := []map[string]any{}
		for i, t := range tops {
			if i >= 6 {
				break
			}
			if it := db.item(t.id); it != nil {
				topList = append(topList, map[string]any{"name": it.Name, "code": it.Code, "qty": round3(t.q), "unit": it.Unit})
			}
		}
		cats := []map[string]any{}
		for _, c := range db.Categories {
			cats = append(cats, map[string]any{"name": c.Name, "color": c.Color, "value": round3(catVal[c.ID]), "count": catCnt[c.ID]})
		}
		if catCnt[0] > 0 {
			cats = append(cats, map[string]any{"name": "بدون تصنيف", "color": "#94A3B8", "value": round3(catVal[0]), "count": catCnt[0]})
		}
		recent := []MoveView{}
		for i := len(db.Movements) - 1; i >= 0 && len(recent) < 8; i-- {
			recent = append(recent, viewMove(db, db.Movements[i], canPrice))
		}
		if !canPrice {
			value, saleValue, monthIn, monthOut = 0, 0, 0, 0
		}
		res = map[string]any{
			"itemsCount": active, "lowCount": low, "outCount": outc, "expiringCount": expiring, "expiredCount": expired,
			"stockValue": round3(value), "saleValue": round3(saleValue), "todayIn": todayIn, "todayOut": todayOut,
			"monthIn": round3(monthIn), "monthOut": round3(monthOut), "suppliersCount": len(db.Suppliers),
			"warehousesCount": len(db.Warehouses), "series": series, "categories": cats, "topOut": topList,
			"lowItems": lowList, "expiring": expList, "recent": recent, "movesCount": len(db.Movements),
		}
	})
	writeJSON(w, res)
}

func daysUntil(d string) int {
	t, err := time.ParseInLocation("2006-01-02", d, time.Local)
	if err != nil {
		return 0
	}
	now, _ := time.ParseInLocation("2006-01-02", todayStr(), time.Local)
	return int(t.Sub(now).Hours() / 24)
}

// ---------- reports ----------

func hReport(w http.ResponseWriter, r *http.Request, u *User) {
	name := r.PathValue("name")
	q := r.URL.Query()
	from, to := q.Get("from"), q.Get("to")
	if to == "" {
		to = "9999-12-31"
	}
	wh, _ := strconv.Atoi(q.Get("warehouseId"))
	cat, _ := strconv.Atoi(q.Get("categoryId"))
	sup, _ := strconv.Atoi(q.Get("supplierId"))
	itemID, _ := strconv.Atoi(q.Get("itemId"))
	days, _ := strconv.Atoi(q.Get("days"))
	canPrice := u.Can("prices.view")

	var res any
	var errMsg string
	store.View(func(db *DB) {
		switch name {
		case "stock", "low", "value":
			bal := db.balances()
			rows := []map[string]any{}
			groups := map[int]map[string]any{}
			for _, it := range db.Items {
				if !it.Active || cat > 0 && it.CategoryID != cat {
					continue
				}
				b := totalOf(bal[it.ID], wh)
				c := db.category(it.CategoryID)
				cn := "بدون تصنيف"
				if c != nil {
					cn = c.Name
				}
				if name == "low" && !(it.MinStock > 0 && b <= it.MinStock) && !(b <= 0 && bal[it.ID] != nil) {
					continue
				}
				row := map[string]any{"code": it.Code, "name": it.Name, "category": cn, "unit": it.Unit, "balance": b,
					"minStock": it.MinStock, "location": it.Location, "purchasePrice": it.PurchasePrice, "salePrice": it.SalePrice,
					"value": round3(maxf(b, 0) * it.PurchasePrice), "saleValue": round3(maxf(b, 0) * it.SalePrice),
					"need": round3(maxf(it.MinStock*2-b, 0))}
				if s := db.supplier(it.SupplierID); s != nil {
					row["supplier"], row["supplierPhone"] = s.Name, s.Phone
				}
				if name == "value" {
					g := groups[it.CategoryID]
					if g == nil {
						g = map[string]any{"category": cn, "count": 0, "qty": 0.0, "value": 0.0, "saleValue": 0.0}
						groups[it.CategoryID] = g
					}
					g["count"] = g["count"].(int) + 1
					g["qty"] = round3(g["qty"].(float64) + maxf(b, 0))
					g["value"] = round3(g["value"].(float64) + row["value"].(float64))
					g["saleValue"] = round3(g["saleValue"].(float64) + row["saleValue"].(float64))
					continue
				}
				rows = append(rows, row)
			}
			if name == "value" {
				for _, c := range append(db.Categories, &Category{ID: 0}) {
					if g := groups[c.ID]; g != nil {
						g["profit"] = round3(g["saleValue"].(float64) - g["value"].(float64))
						rows = append(rows, g)
					}
				}
			} else {
				sort.SliceStable(rows, func(i, j int) bool { return rows[i]["code"].(string) < rows[j]["code"].(string) })
			}
			res = rows

		case "ledger":
			it := db.item(itemID)
			if it == nil {
				errMsg = "اختر الصنف"
				return
			}
			opening := 0.0
			rows := []map[string]any{}
			moves := make([]*Movement, 0)
			for _, m := range db.Movements {
				if m.ItemID != itemID || wh > 0 && m.WarehouseID != wh {
					continue
				}
				moves = append(moves, m)
			}
			sort.SliceStable(moves, func(i, j int) bool {
				if moves[i].Date != moves[j].Date {
					return moves[i].Date < moves[j].Date
				}
				return moves[i].ID < moves[j].ID
			})
			run := 0.0
			totalIn, totalOut := 0.0, 0.0
			for _, m := range moves {
				s := moveSign[m.Type]
				if m.Date < from {
					opening += s * m.Qty
					run = opening
					continue
				}
				if m.Date > to {
					continue
				}
				run += s * m.Qty
				in, out := 0.0, 0.0
				if s > 0 {
					in = m.Qty
					totalIn += m.Qty
				} else {
					out = m.Qty
					totalOut += m.Qty
				}
				v := viewMove(db, m, canPrice)
				rows = append(rows, map[string]any{"date": m.Date, "no": m.No, "type": m.Type, "in": in, "out": out, "balance": round3(run),
					"party": firstNonEmpty(v.SupplierName, m.Party), "warehouse": v.WarehouseName, "unitPrice": v.UnitPrice, "notes": m.Notes, "expiry": m.Expiry, "user": v.UserName})
			}
			res = map[string]any{"item": it, "opening": round3(opening), "rows": rows, "totalIn": round3(totalIn), "totalOut": round3(totalOut), "closing": round3(opening + totalIn - totalOut)}

		case "purchases", "issues", "moves":
			rows := []MoveView{}
			for _, m := range db.Movements {
				if m.Date < from || m.Date > to || wh > 0 && m.WarehouseID != wh {
					continue
				}
				if name == "purchases" && m.Type != "in" || name == "issues" && m.Type != "out" {
					continue
				}
				if sup > 0 && m.SupplierID != sup || itemID > 0 && m.ItemID != itemID {
					continue
				}
				if cat > 0 {
					if it := db.item(m.ItemID); it == nil || it.CategoryID != cat {
						continue
					}
				}
				rows = append(rows, viewMove(db, m, canPrice))
			}
			sort.SliceStable(rows, func(i, j int) bool {
				if rows[i].Date != rows[j].Date {
					return rows[i].Date < rows[j].Date
				}
				return rows[i].ID < rows[j].ID
			})
			res = rows

		case "summary":
			type acc struct{ open, in, out float64 }
			m := map[int]*acc{}
			for _, mv := range db.Movements {
				if wh > 0 && mv.WarehouseID != wh || mv.Date > to {
					continue
				}
				a := m[mv.ItemID]
				if a == nil {
					a = &acc{}
					m[mv.ItemID] = a
				}
				s := moveSign[mv.Type]
				if mv.Date < from {
					a.open += s * mv.Qty
				} else if s > 0 {
					a.in += mv.Qty
				} else {
					a.out += mv.Qty
				}
			}
			rows := []map[string]any{}
			for _, it := range db.Items {
				if cat > 0 && it.CategoryID != cat {
					continue
				}
				a := m[it.ID]
				if a == nil {
					if !it.Active {
						continue
					}
					a = &acc{}
				}
				close := a.open + a.in - a.out
				rows = append(rows, map[string]any{"code": it.Code, "name": it.Name, "unit": it.Unit, "opening": round3(a.open), "in": round3(a.in),
					"out": round3(a.out), "closing": round3(close), "value": round3(maxf(close, 0) * it.PurchasePrice)})
			}
			sort.SliceStable(rows, func(i, j int) bool { return rows[i]["code"].(string) < rows[j]["code"].(string) })
			res = rows

		case "weekly", "monthly":
			// تقرير دوري: حركة كل صنف خلال أسبوع أو شهر
			moved := q.Get("moved") == "1"
			type acc struct{ open, in, retIn, out, retOut, adj, inVal, outVal float64 }
			m := map[int]*acc{}
			vouchers := map[string]bool{}
			nIn, nOut := 0, 0
			for _, mv := range db.Movements {
				if wh > 0 && mv.WarehouseID != wh || mv.Date > to {
					continue
				}
				isTr := mv.Type == "tr_in" || mv.Type == "tr_out"
				if isTr && wh == 0 {
					continue // التحويل بين المخازن ما يغيرش إجمالي المخزون
				}
				a := m[mv.ItemID]
				if a == nil {
					a = &acc{}
					m[mv.ItemID] = a
				}
				s := moveSign[mv.Type]
				if mv.Date < from {
					a.open += s * mv.Qty
					continue
				}
				vouchers[mv.No] = true
				switch mv.Type {
				case "in", "tr_in":
					a.in += mv.Qty
					a.inVal += mv.Qty * mv.UnitPrice
					nIn++
				case "ret_in":
					a.retIn += mv.Qty
				case "out", "tr_out":
					a.out += mv.Qty
					a.outVal += mv.Qty * mv.UnitPrice
					nOut++
				case "ret_out":
					a.retOut += mv.Qty
				case "adj_in", "adj_out":
					a.adj += s * mv.Qty
				}
			}
			rows := []map[string]any{}
			var tOpenVal, tCloseVal, tInVal, tOutVal float64
			activeItems := 0
			for _, it := range db.Items {
				if cat > 0 && it.CategoryID != cat {
					continue
				}
				a := m[it.ID]
				if a == nil {
					if !it.Active || moved {
						continue
					}
					a = &acc{}
				}
				hasMove := a.in != 0 || a.retIn != 0 || a.out != 0 || a.retOut != 0 || a.adj != 0
				if moved && !hasMove {
					continue
				}
				if hasMove {
					activeItems++
				}
				close := a.open + a.in + a.retIn - a.out - a.retOut + a.adj
				cv := round3(maxf(close, 0) * it.PurchasePrice)
				ov := round3(maxf(a.open, 0) * it.PurchasePrice)
				tOpenVal += ov
				tCloseVal += cv
				tInVal += a.inVal
				tOutVal += a.outVal
				rows = append(rows, map[string]any{"code": it.Code, "name": it.Name, "unit": it.Unit,
					"opening": round3(a.open), "in": round3(a.in), "retIn": round3(a.retIn), "out": round3(a.out), "retOut": round3(a.retOut),
					"adj": round3(a.adj), "closing": round3(close), "inValue": round3(a.inVal), "outValue": round3(a.outVal), "value": cv, "openValue": ov})
			}
			sort.SliceStable(rows, func(i, j int) bool { return rows[i]["code"].(string) < rows[j]["code"].(string) })
			kpi := map[string]any{"vouchers": len(vouchers), "inCount": nIn, "outCount": nOut, "movedItems": activeItems,
				"inValue": round3(tInVal), "outValue": round3(tOutVal), "openValue": round3(tOpenVal), "value": round3(tCloseVal)}
			if !canPrice {
				stripMoney(rows)
				stripMoney(kpi)
			}
			res = map[string]any{"rows": rows, "kpi": kpi, "from": from, "to": to}

		case "suppliers":
			rows := []map[string]any{}
			for _, s := range db.Suppliers {
				nos := map[string]bool{}
				var qty, val, ret float64
				last := ""
				for _, m := range db.Movements {
					if m.SupplierID != s.ID || m.Date < from || m.Date > to {
						continue
					}
					if m.Type == "in" {
						nos[m.No] = true
						qty += m.Qty
						val += m.Qty * m.UnitPrice
						if m.Date > last {
							last = m.Date
						}
					} else if m.Type == "ret_out" {
						ret += m.Qty * m.UnitPrice
					}
				}
				rows = append(rows, map[string]any{"code": s.Code, "name": s.Name, "phone": s.Phone, "vouchers": len(nos), "qty": round3(qty),
					"value": round3(val), "returns": round3(ret), "net": round3(val - ret), "lastDate": last})
			}
			sort.SliceStable(rows, func(i, j int) bool { return rows[i]["value"].(float64) > rows[j]["value"].(float64) })
			res = rows

		case "expiry":
			if days <= 0 {
				days = db.Settings.ExpiryWarnDays
			}
			limit := time.Now().AddDate(0, 0, days).Format("2006-01-02")
			today := todayStr()
			rows := []map[string]any{}
			for _, b := range db.batches() {
				if b.Expiry > limit || wh > 0 && b.WarehouseID != wh {
					continue
				}
				it := db.item(b.ItemID)
				if it == nil || cat > 0 && it.CategoryID != cat {
					continue
				}
				whn := ""
				if x := db.warehouse(b.WarehouseID); x != nil {
					whn = x.Name
				}
				rows = append(rows, map[string]any{"code": it.Code, "name": it.Name, "unit": it.Unit, "warehouse": whn, "expiry": b.Expiry,
					"qty": b.Remaining, "days": daysUntil(b.Expiry), "expired": b.Expiry < today, "batch": b.MoveNo, "value": round3(b.Remaining * it.PurchasePrice)})
			}
			res = rows
		default:
			errMsg = "تقرير غير معروف"
		}
	})
	if errMsg != "" {
		writeErr(w, http.StatusBadRequest, errMsg)
		return
	}
	if !canPrice {
		res = stripMoney(res)
	}
	writeJSON(w, res)
}

var moneyKeys = map[string]bool{"inValue": true, "outValue": true, "openValue": true, "purchasePrice": true, "salePrice": true, "value": true, "saleValue": true, "profit": true, "unitPrice": true, "returns": true, "net": true}

func stripMoney(v any) any {
	switch x := v.(type) {
	case []map[string]any:
		for _, row := range x {
			for k := range row {
				if moneyKeys[k] {
					row[k] = 0
				}
			}
		}
	case map[string]any:
		for k, vv := range x {
			if moneyKeys[k] {
				x[k] = 0
			} else if k == "rows" {
				stripMoney(vv)
			} else if k == "item" {
				if it, ok := vv.(*Item); ok {
					c := *it
					c.PurchasePrice, c.SalePrice = 0, 0
					x[k] = &c
				}
			}
		}
	}
	return v
}

func maxf(a, b float64) float64 {
	if a > b {
		return a
	}
	return b
}

func firstNonEmpty(s ...string) string {
	for _, x := range s {
		if strings.TrimSpace(x) != "" {
			return x
		}
	}
	return ""
}
