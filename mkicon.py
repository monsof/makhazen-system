from PIL import Image, ImageDraw, ImageFilter
S=1024
img=Image.new('RGBA',(S,S),(0,0,0,0))
# gradient rounded square
grad=Image.new('RGBA',(S,S))
gd=ImageDraw.Draw(grad)
for y in range(S):
    t=y/S
    r=int(0x16*(1-t)+0x08*t); g=int(0xA8*(1-t)+0x5A*t); b=int(0xB3*(1-t)+0x63*t)
    gd.line([(0,y),(S,y)],fill=(r,g,b,255))
mask=Image.new('L',(S,S),0); ImageDraw.Draw(mask).rounded_rectangle([40,40,S-40,S-40],radius=230,fill=255)
img.paste(grad,(0,0),mask)
# soft highlight
hl=Image.new('RGBA',(S,S),(0,0,0,0)); ImageDraw.Draw(hl).ellipse([-200,-500,S+200,420],fill=(255,255,255,40))
hm=Image.new('L',(S,S),0); hm.paste(mask)
img=Image.alpha_composite(img,Image.composite(hl,Image.new('RGBA',(S,S),(0,0,0,0)),hm))
d=ImageDraw.Draw(img)
cx,cy=S//2,S//2+20; w=250; h=145; dep=290
top=[(cx,cy-h-dep//2+40),(cx+w,cy-dep//2+40),(cx,cy+h-dep//2+40),(cx-w,cy-dep//2+40)]
T=top
left=[T[3],T[2],(T[2][0],T[2][1]+dep),(T[3][0],T[3][1]+dep)]
right=[T[2],T[1],(T[1][0],T[1][1]+dep),(T[2][0],T[2][1]+dep)]
d.polygon(left,fill=(255,255,255,235))
d.polygon(right,fill=(214,240,242,255))
d.polygon(T,fill=(255,255,255,255))
# tape stripe on top
mid1=((T[0][0]+T[3][0])//2,(T[0][1]+T[3][1])//2); mid2=((T[1][0]+T[2][0])//2,(T[1][1]+T[2][1])//2)
d.line([mid1,mid2],fill=(14,124,134,255),width=34)
# edges
for poly in (left,right,T):
    d.line(poly+[poly[0]],fill=(10,104,112,255),width=14,joint='curve')
img.save('icon-1024.png')
img.resize((256,256),Image.LANCZOS).save('icon.png')
img.resize((64,64),Image.LANCZOS).save('/home/claude/makhazen/web/favicon.png')
img.save('app.ico',sizes=[(256,256),(128,128),(64,64),(48,48),(32,32),(24,24),(16,16)])
print('ok')
