import json, urllib.request, http.cookiejar, sys, datetime
B="http://127.0.0.1:47999"
def client():
    cj=http.cookiejar.CookieJar(); op=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    def call(m,u,b=None,raw=None):
        data=json.dumps(b).encode() if b is not None else raw
        r=urllib.request.Request(B+u,data=data,method=m,headers={"X-Requested-With":"makhazen","Content-Type":"application/json"})
        try:
            with op.open(r) as resp: t=resp.read(); return resp.status, (json.loads(t) if t and t[:1] in b'[{' else t)
        except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b'{}')
    return call
ok=0; fail=0
def check(name, cond, extra=""):
    global ok, fail
    if cond: ok+=1
    else: fail+=1; print("FAIL:", name, extra)
a=client()
s,r=a("POST","/api/setup",{"company":"شركة الاختبار","companySub":"فرع طرابلس","fullName":"منصف أبوبكر","username":"admin","password":"1234"}); check("setup",s==200,r)
s,r=a("POST","/api/setup",{"username":"x","password":"1234"}); check("setup twice blocked",s==400)
s,meta=a("GET","/api/meta"); check("meta",s==200 and len(meta["categories"])==4)
s,c=a("GET","/api/items/nextcode?categoryId=1"); check("nextcode",c["code"]=="ELC-0001",c)
s,i1=a("POST","/api/items",{"name":"مكيف سبليت 18000","categoryId":1,"unit":"قطعة","minStock":3,"purchasePrice":1500,"salePrice":1900}); check("item1",s==200 and i1["code"]=="ELC-0001",i1)
s,i2=a("POST","/api/items",{"name":"حليب بودرة 900غ","categoryId":4,"unit":"علبة","minStock":20,"purchasePrice":28,"salePrice":35,"trackExpiry":True}); check("item2",i2.get("code")=="FOD-0001",i2)
s,i3=a("POST","/api/items",{"name":"ورق A4","categoryId":2,"unit":"رزمة","minStock":10,"purchasePrice":18,"salePrice":24}); check("item3",i3.get("code")=="OFF-0001")
s,r=a("POST","/api/items",{"name":"مكرر","code":"ELC-0001"}); check("dup code",s==400)
s,sup=a("POST","/api/suppliers",{"name":"شركة الأمل للتوريدات","phone":"0912345678"}); check("supplier",sup.get("code")=="SUP-001",sup)
today=datetime.date.today().isoformat(); soon=(datetime.date.today()+datetime.timedelta(days=10)).isoformat(); later=(datetime.date.today()+datetime.timedelta(days=200)).isoformat(); past=(datetime.date.today()-datetime.timedelta(days=3)).isoformat()
s,v=a("POST","/api/vouchers",{"type":"in","warehouseId":1,"supplierId":sup["id"],"refNo":"INV-55","lines":[{"itemId":i1["id"],"qty":10,"unitPrice":1450},{"itemId":i2["id"],"qty":30,"unitPrice":28,"expiry":soon},{"itemId":i2["id"],"qty":50,"unitPrice":27,"expiry":later},{"itemId":i3["id"],"qty":40}],"updatePrices":True}); check("voucher in",s==200 and v["no"]=="IN-000001",v)
s,r=a("POST","/api/vouchers",{"type":"out","warehouseId":1,"lines":[{"itemId":i1["id"],"qty":11}]}); check("out exceeds blocked",s==400 and "الرصيد" in r.get("error",""),r)
s,v2=a("POST","/api/vouchers",{"type":"out","warehouseId":1,"party":"قسم المبيعات","lines":[{"itemId":i1["id"],"qty":8},{"itemId":i2["id"],"qty":25}]}); check("voucher out",s==200 and v2["no"]=="OUT-000001",v2)
s,r=a("POST","/api/warehouses",{"name":"مخزن الفرع"}); check("wh2",s==200)
s,v3=a("POST","/api/vouchers",{"type":"transfer","warehouseId":1,"toWarehouseId":2,"lines":[{"itemId":i3["id"],"qty":15}]}); check("transfer",s==200 and v3["no"].startswith("TRF"),v3)
s,r=a("POST","/api/vouchers",{"type":"adj_in","warehouseId":1,"lines":[{"itemId":i2["id"],"qty":5,"expiry":past}]}); check("adj expired batch",s==200)
s,items=a("GET","/api/items"); m={x["code"]:x for x in items}
check("bal ELC", m["ELC-0001"]["balance"]==2 and m["ELC-0001"]["status"]=="low", m["ELC-0001"])
check("price updated", m["ELC-0001"]["purchasePrice"]==1450)
check("bal FOD", m["FOD-0001"]["balance"]==60, m["FOD-0001"]["balance"])
check("FOD expired flag", m["FOD-0001"]["expired"] and m["FOD-0001"]["nearestExpiry"]==past, m["FOD-0001"])
check("OFF per wh", m["OFF-0001"]["wh"].get("1")==25 and m["OFF-0001"]["wh"].get("2")==15, m["OFF-0001"]["wh"])
s,exp=a("GET","/api/reports/expiry?days=30"); check("expiry report", len(exp)==2 and exp[0]["expired"], exp)
# FEFO: out 25 consumed from soon batch (30) -> remaining 5 soon
check("FEFO remaining", any(e["qty"]==5 and e["expiry"]==soon for e in exp), exp)
s,d=a("GET","/api/dashboard"); check("dashboard", s==200 and d["itemsCount"]==3 and d["lowCount"]>=1, {k:d[k] for k in ("itemsCount","lowCount","outCount","expiringCount","expiredCount")})
s,l=a("GET",f"/api/reports/ledger?itemId={i1['id']}"); check("ledger", l["closing"]==2 and len(l["rows"])==2, l)
s,sm=a("GET",f"/api/reports/summary?from={today}&to={today}"); check("summary", len(sm)==3)
s,val=a("GET","/api/reports/value"); check("value report", s==200 and len(val)>=3, val)
s,ps=a("GET","/api/reports/purchases"); check("purchases", len(ps)==4)
s,ss=a("GET","/api/reports/suppliers"); check("suppliers rep", ss[0]["vouchers"]==1)
s,lo=a("GET","/api/reports/low"); check("low rep", any(x["code"]=="ELC-0001" for x in lo))
# users & permissions
s,r=a("POST","/api/users",{"username":"keeper1","fullName":"أمين المخزن","role":"keeper","password":"5555","perms":["items.edit","moves.create","reports.view"]}); check("create user",s==200,r)
k=client(); s,r=k("POST","/api/login",{"username":"keeper1","password":"bad"}); check("bad login",s==401)
s,r=k("POST","/api/login",{"username":"keeper1","password":"5555"}); check("keeper login",s==200)
s,its=k("GET","/api/items"); check("keeper no prices", all(x["purchasePrice"]==0 for x in its))
s,r=k("GET","/api/users"); check("keeper users forbidden", s==403)
s,r=k("DELETE",f"/api/movements/1"); check("keeper delete forbidden", s==403)
s,r=k("GET","/api/reports/stock"); check("keeper stock report money stripped", s==200 and all(x["value"]==0 for x in r))
s,r=k("PUT","/api/settings",{}); check("keeper settings forbidden", s==403)
# csrf
req=urllib.request.Request(B+"/api/login",data=b'{}',method="POST",headers={"Content-Type":"application/json"})
try: urllib.request.urlopen(req); check("csrf",False)
except urllib.error.HTTPError as e: check("csrf blocked", e.code==403)
# cannot delete last admin / self
s,r=a("DELETE","/api/users/1"); check("no self delete", s==400)
# delete item with moves -> deactivated
s,r=a("DELETE",f"/api/items/{i3['id']}"); check("deactivate", r.get("deactivated")==True, r)
# backups
s,r=a("POST","/api/backups"); check("backup",s==200,r)
s,r=a("GET","/api/backups"); check("backup list", len(r["backups"])>=1)
s,dl=a("GET","/api/backups/download"); raw=json.dumps(dl,ensure_ascii=False).encode(); check("download", s==200 and "movements" in dl)
s,r=a("POST","/api/backups/restore",raw=raw); check("restore", s==200, r)
s,r=a("GET","/api/items"); check("after restore session dropped", s==401)
a2=client(); a2("POST","/api/login",{"username":"admin","password":"1234"})
s,r=a2("GET","/api/items"); check("data after restore", len(r)==3)
# import
s,r=a2("POST","/api/items/import",{"warehouseId":1,"items":[{"name":"منظف أرضيات","category":"مواد تنظيف","unit":"جالون","openingQty":12,"purchasePrice":9,"minStock":5},{"name":"قلم أزرق","category":"أدوات مكتبية","openingQty":100},{"name":"حليب بودرة 900غ"}]}); check("import", r.get("added")==2 and r.get("skipped")==1, r)
s,r=a2("GET","/api/items"); codes=sorted(x["code"] for x in r); check("import codes", "CLN-0001" in codes and "OFF-0002" in codes, codes)
s,r=a2("DELETE","/api/vouchers/OUT-000001"); check("delete voucher",s==200)
s,r=a2("GET","/api/items"); m={x["code"]:x for x in r}; check("bal after delete", m["ELC-0001"]["balance"]==10, m["ELC-0001"]["balance"])
s,r=a2("GET","/api/logs"); check("logs", len(r)>10)
# v1.1 weekly / monthly reports
import datetime as _dt
td=_dt.date.today(); ws=td-_dt.timedelta(days=(td.weekday()+1)%7); we=ws+_dt.timedelta(days=6)
s,r=a2("GET",f"/api/reports/weekly?from={ws}&to={we}"); m={x["code"]:x for x in r["rows"]}
check("weekly ELC", m["ELC-0001"]["in"]==10 and m["ELC-0001"]["out"]==0 and m["ELC-0001"]["closing"]==10 and m["ELC-0001"]["value"]==14500, m["ELC-0001"])
check("weekly FOD", m["FOD-0001"]["in"]==80 and m["FOD-0001"]["out"]==0 and m["FOD-0001"]["adj"]==5 and m["FOD-0001"]["closing"]==85, m["FOD-0001"])
check("weekly transfers ignored overall", m["OFF-0001"]["in"]==40 and m["OFF-0001"]["out"]==0 and m["OFF-0001"]["closing"]==40, m["OFF-0001"])
check("weekly kpi", r["kpi"]["inValue"]>=14500 and r["kpi"]["vouchers"]>=3, r["kpi"])
s,r=a2("GET",f"/api/reports/weekly?from={ws}&to={we}&warehouseId=2"); m={x["code"]:x for x in r["rows"]}
check("weekly wh2 transfer in", m["OFF-0001"]["in"]==15 and m["OFF-0001"]["closing"]==15, m["OFF-0001"])
pws=ws-_dt.timedelta(days=7); s,r=a2("GET",f"/api/reports/weekly?from={pws}&to={pws+_dt.timedelta(days=6)}&moved=1"); check("prev week empty with moved", r["rows"]==[], r["rows"][:2])
nws=ws+_dt.timedelta(days=7); s,r=a2("GET",f"/api/reports/weekly?from={nws}&to={nws+_dt.timedelta(days=6)}"); m={x["code"]:x for x in r["rows"]}
check("next week opening", m["ELC-0001"]["opening"]==10 and m["ELC-0001"]["in"]==0 and m["ELC-0001"]["closing"]==10, m["ELC-0001"])
ms=td.replace(day=1); s,r=a2("GET",f"/api/reports/monthly?from={ms}&to={td}&moved=1"); check("monthly moved", len(r["rows"])==5 and all(x["in"]>0 or x["adj"]>0 for x in r["rows"]), [ (x["code"],x["in"]) for x in r["rows"]])
s,meta=a2("GET","/api/meta"); st=meta["settings"]; check("no preset logo (set by user)", st["logo"]=="", st["logo"][:30])
check("setup name kept", st["companyName"]=="شركة الاختبار", st["companyName"])
print(f"\n{ok} passed, {fail} failed")
