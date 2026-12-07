# Drei Icon-Entwürfe als Pixel-Art (32x32 Raster), gerendert als PNG in mehreren Größen + Vorschau-Blatt.
from PIL import Image, ImageDraw
import math
BG=(15,14,26); SURF=(24,23,39); SURF2=(32,31,51); SURF3=(42,41,66); LINE=(52,51,90); LINES=(106,104,166)
P1=(108,184,255); P2=(255,148,204); BRAND=(255,203,5); DARK=(7,6,15); TXT=(239,238,250); DANGER=(255,97,120); OK=(67,217,138)
N=32

def rr_inside(x,y,x0,y0,x1,y1,r):
    # Pixelmittelpunkt in abgerundetem Rechteck?
    cx=min(max(x+0.5,x0+r),x1-r); cy=min(max(y+0.5,y0+r),y1-r)
    return (x+0.5-cx)**2+(y+0.5-cy)**2 <= r*r+0.01 and x0<=x+0.5<=x1 and y0<=y+0.5<=y1

def base(img, bg=SURF, border=LINES):
    px=img.load()
    for y in range(N):
        for x in range(N):
            if rr_inside(x,y,0,0,N,N,6): px[x,y]=border
            if rr_inside(x,y,1.5,1.5,N-1.5,N-1.5,5): px[x,y]=bg
    return px

def ring(x,y,box,r,t):
    x0,y0,x1,y1=box
    return rr_inside(x,y,x0,y0,x1,y1,r) and not rr_inside(x,y,x0+t,y0+t,x1-t,y1-t,max(r-t,0.5))

# ---------- A: zwei verschränkte Kettenglieder (blau/pink) ----------
def concept_a():
    img=Image.new('RGBA',(N,N),(0,0,0,0)); px=base(img, bg=BG)
    L=(4.5,9.5,19.5,22.5); R=(12.5,9.5,27.5,22.5)
    for y in range(N):
        for x in range(N):
            inL=ring(x,y,L,5,3); inR=ring(x,y,R,5,3)
            if inL and inR:
                px[x,y]= P2 if y<16 else P1     # oben liegt pink drüber, unten blau -> verschränkt
            elif inL: px[x,y]=P1
            elif inR: px[x,y]=P2
    # dunkle Kante unter den Gliedern (Pixel-Schatten)
    for y in range(N-1,0,-1):
        for x in range(N):
            if px[x,y] in (BG,) and px[x,y-1] in (P1,P2): px[x,y]=DARK
    # gelber Funke oben rechts
    for (x,y) in [(25,5),(24,6),(25,6),(26,6),(25,7)]: px[x,y]=BRAND
    return img

# ---------- B: Handheld im neuen Look ----------
def concept_b():
    img=Image.new('RGBA',(N,N),(0,0,0,0)); px=img.load()
    for y in range(N):
        for x in range(N):
            if rr_inside(x,y,3,1,29,31,4): px[x,y]=DARK
            if rr_inside(x,y,4,2,28,30,3.5): px[x,y]=SURF3
    for y in range(4,15):
        for x in range(6,26): px[x,y]=DARK
    for y in range(5,14):
        for x in range(7,25): px[x,y]=BG
    # zwei kleine Glieder im Bildschirm
    L=(8.5,6.5,17.5,12.5); R=(14.5,6.5,23.5,12.5)
    for y in range(N):
        for x in range(N):
            inL=ring(x,y,L,2.5,2); inR=ring(x,y,R,2.5,2)
            if inL and inR: px[x,y]=P2 if y<9.5 else P1
            elif inL: px[x,y]=P1
            elif inR: px[x,y]=P2
    # Steuerkreuz
    for (x,y) in [(8,20),(8,21),(8,22),(7,21),(9,21),(8,23),(8,19),(6,21),(10,21)]: px[x,y]=DARK
    # Knöpfe
    for (cx,cy,c) in [(22,19,BRAND),(25,21,P2),(19,21,P1),(22,23,OK)]:
        for y in range(cy-1,cy+1):
            for x in range(cx-1,cx+1): px[x,y]=c
    for x in range(13,19): px[x,26]=LINES
    return img

# ---------- C: zwei Seelen-Flammen, verbunden ----------
FLAME=[
"....#....",
"...##....",
"...###...",
"..####...",
"..#####..",
".######..",
".#######.",
"#########",
"####.####",
"###...###",
"###...###",
".##...##.",
"..#####..",
]
def concept_c():
    img=Image.new('RGBA',(N,N),(0,0,0,0)); px=base(img, bg=BG)
    def draw(ox,oy,col,flip):
        for j,row in enumerate(FLAME):
            for i,ch in enumerate(row):
                if ch=='#':
                    x=ox+(len(row)-1-i if flip else i); px[x,oy+j]=col
    draw(5,7,P1,False); draw(18,7,P2,True)
    # Augen
    for (x,y) in [(8,15),(10,15),(21,15),(23,15)]: px[x,y]=DARK
    # gelbe Kette zwischen den beiden
    for x in range(13,19): px[x,18]=BRAND
    for (x,y) in [(14,17),(14,19),(17,17),(17,19)]: px[x,y]=BRAND
    # Boden-Schimmer
    for x in range(6,26): px[x,25]=LINE
    return img

concepts={'A':concept_a(),'B':concept_b(),'C':concept_c()}
for k,im in concepts.items():
    for s in (16,32,48,256,512): im.resize((s,s),Image.NEAREST).save(f'icon-{k}-{s}.png')

# Vorschau-Blatt
from PIL import ImageFont
W,H=1500,760
sheet=Image.new('RGB',(W,H),(15,14,26)); d=ImageDraw.Draw(sheet)
def font(sz):
    for f in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']:
        try: return ImageFont.truetype(f,sz)
        except: pass
    return ImageFont.load_default()
names={'A':'A  Kettenglieder','B':'B  Handheld neu','C':'C  Zwei Seelen'}
for n,(k,im) in enumerate(concepts.items()):
    x0=40+n*490
    d.text((x0,24),names[k],fill=TXT,font=font(34))
    sheet.paste(im.resize((256,256),Image.NEAREST),(x0,80),im.resize((256,256),Image.NEAREST))
    # Taskleisten-Größen
    tb=Image.new('RGB',(200,60),(32,32,36)); tb.paste(im.resize((32,32),Image.NEAREST),(14,14),im.resize((32,32),Image.NEAREST)); tb.paste(im.resize((16,16),Image.NEAREST),(70,22),im.resize((16,16),Image.NEAREST)); tb.paste(im.resize((48,48),Image.NEAREST),(110,6),im.resize((48,48),Image.NEAREST))
    sheet.paste(tb,(x0+270,80)); d.text((x0+270,146),'Taskleiste 32/16/48',fill=(152,150,194),font=font(18))
    # YouTube-Rund
    av=Image.new('RGB',(180,180),(32,31,51)); icon=im.resize((150,150),Image.NEAREST); av.paste(icon,(15,15),icon)
    mask=Image.new('L',(180,180),0); ImageDraw.Draw(mask).ellipse((0,0,179,179),fill=255)
    sheet.paste(av,(x0+280,200),mask); d.text((x0+270,390),'YouTube (rund)',fill=(152,150,194),font=font(18))
    # auf hellem Desktop
    lite=Image.new('RGB',(256,120),(230,232,240)); ic=im.resize((96,96),Image.NEAREST); lite.paste(ic,(12,12),ic); ic2=im.resize((48,48),Image.NEAREST); lite.paste(ic2,(130,36),ic2)
    sheet.paste(lite,(x0,420)); d.text((x0,548),'auf hellem Hintergrund',fill=(152,150,194),font=font(18))
    d.text((x0,600),'SOULLINK',fill=BRAND,font=font(40)); d.text((x0,650),'TRACKER · BY JONIX',fill=(189,187,224),font=font(20))
sheet.save('concepts-sheet.png')
print('ok')
