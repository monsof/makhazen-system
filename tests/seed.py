import json, urllib.request, http.cookiejar, datetime, random
random.seed(7)
B="http://127.0.0.1:48001"
cj=http.cookiejar.CookieJar(); op=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
def call(m,u,b=None):
    r=urllib.request.Request(B+u,data=json.dumps(b).encode() if b is not None else None,method=m,headers={"X-Requested-With":"makhazen","Content-Type":"application/json"})
    try:
        with op.open(r) as resp: return json.loads(resp.read())
    except urllib.error.HTTPError as e: print("ERR",u,e.read().decode()); return {}
call("POST","/api/login",{"username":"admin","password":"1234"})
D=lambda n:(datetime.date.today()-datetime.timedelta(days=n)).isoformat()
F=lambda n:(datetime.date.today()+datetime.timedelta(days=n)).isoformat()
call("POST","/api/warehouses",{"name":"مخزن الفرع - جنزور","location":"جنزور"})
call("POST","/api/categories",{"name":"قطع غيار","prefix":"SPR","color":"#C2255C"})
sups=[call("POST","/api/suppliers",{"name":n,"phone":p,"address":a}) for n,p,a in [("شركة الأمل للتوريدات","0912345678","طرابلس - السراج"),("مؤسسة النور التجارية","0925551122","مصراتة"),("الشركة الليبية للأجهزة","0913337788","طرابلس - قرجي"),("مخازن الوفاء للمواد الغذائية","0946664455","الزاوية")]]
items=[
 ("مكيف سبليت 18000 وحدة",1,"قطعة",3,1450,1890,"A1",False),("ثلاجة 16 قدم",1,"قطعة",2,2100,2650,"A2",False),("غسالة أوتوماتيك 7 كيلو",1,"قطعة",2,1650,2050,"A3",False),("مروحة سقف",1,"قطعة",5,140,195,"A4",False),("سخان مياه 50 لتر",1,"قطعة",3,420,540,"A5",False),
 ("ورق تصوير A4",2,"رزمة",20,18,24,"B1",False),("أقلام حبر جاف (علبة)",2,"علبة",10,9,13,"B2",False),("دباسة مكتبية",2,"قطعة",6,12,18,"B3",False),("ملفات بلاستيك",2,"رزمة",15,22,30,"B4",False),
 ("منظف أرضيات 4 لتر",3,"جالون",12,11,15,"C1",True),("صابون سائل 1 لتر",3,"علبة",24,4.5,6.5,"C2",True),("مناديل ورقية",3,"كرتونة",10,32,41,"C3",False),
 ("حليب بودرة 900 غرام",4,"علبة",30,27,34,"D1",True),("زيت طهي 1.8 لتر",4,"علبة",40,14,18,"D2",True),("أرز بسمتي 5 كيلو",4,"كيس",25,38,47,"D3",True),("معكرونة 500 غرام",4,"كرتونة",15,26,33,"D4",True),("تونة معلبة",4,"كرتونة",12,85,104,"D5",True),
 ("فلتر زيت",5,"قطعة",20,15,24,"E1",False),("بطارية 70 أمبير",5,"قطعة",4,310,390,"E2",False),
]
ids=[]
for n,c,u,mn,pp,sp,loc,te in items:
    r=call("POST","/api/items",{"name":n,"categoryId":c,"unit":u,"minStock":mn,"purchasePrice":pp,"salePrice":sp,"location":"رف "+loc,"trackExpiry":te,"warehouseId":1})
    ids.append((r["id"],mn,pp,te))
# opening purchases 20 days ago
for chunk in range(0,len(ids),6):
    lines=[]
    for iid,mn,pp,te in ids[chunk:chunk+6]:
        q=max(mn*random.randint(2,5),4)
        lines.append({"itemId":iid,"qty":q,"unitPrice":pp,"expiry":F(random.choice([12,25,90,200,400])) if te else ""})
    call("POST","/api/vouchers",{"type":"in","date":D(20),"warehouseId":1,"supplierId":random.choice(sups)["id"],"refNo":"INV-%d"%random.randint(1000,9999),"lines":lines})
parties=["قسم المبيعات","فرع جنزور","الصيانة","مشتريات العملاء","قسم الإدارة"]
for day in range(13,-1,-1):
    for _ in range(random.randint(1,3)):
        sel=random.sample(ids,random.randint(1,4))
        lines=[{"itemId":i,"qty":random.randint(1,max(2,mn//2)),"unitPrice":0} for i,mn,pp,te in sel]
        call("POST","/api/vouchers",{"type":"out","date":D(day),"warehouseId":1,"party":random.choice(parties),"lines":lines})
    if day%3==0:
        sel=random.sample(ids,random.randint(2,4))
        call("POST","/api/vouchers",{"type":"in","date":D(day),"warehouseId":1,"supplierId":random.choice(sups)["id"],"refNo":"INV-%d"%random.randint(1000,9999),"lines":[{"itemId":i,"qty":mn*2,"unitPrice":pp,"expiry":F(random.choice([8,60,300])) if te else ""} for i,mn,pp,te in sel]})
call("POST","/api/vouchers",{"type":"transfer","date":D(2),"warehouseId":1,"toWarehouseId":2,"lines":[{"itemId":ids[5][0],"qty":10},{"itemId":ids[11][0],"qty":5}]})
call("POST","/api/vouchers",{"type":"adj_out","date":D(1),"warehouseId":1,"party":"تالف أثناء النقل","lines":[{"itemId":ids[3][0],"qty":1}]})
call("POST","/api/vouchers",{"type":"adj_in","date":D(5),"warehouseId":1,"party":"جرد","lines":[{"itemId":ids[12][0],"qty":6,"expiry":D(4)}]})
# force a couple of low stock
for iid,mn,pp,te in [ids[1],ids[18]]:
    it=[x for x in call("GET","/api/items") if x["id"]==iid][0]
    q=it["balance"]-max(0,mn-1)
    if q>0: call("POST","/api/vouchers",{"type":"out","date":D(0),"warehouseId":1,"party":"قسم المبيعات","lines":[{"itemId":iid,"qty":q}]})
call("POST","/api/users",{"username":"ahmed","fullName":"أحمد المبروك","role":"keeper","password":"1111","perms":["items.edit","moves.create","suppliers.edit","reports.view"]})
call("POST","/api/users",{"username":"salma","fullName":"سلمى الورفلي","role":"accountant","password":"2222","perms":["reports.view","prices.view","suppliers.edit","logs.view"]})
print("seeded", len(call("GET","/api/movements")))
