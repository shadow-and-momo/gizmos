# Prepares the supplied artwork for the game. Only crops, masks, resizes and
# retouches the supplied PNGs (removing baked sample text / painted marbles);
# nothing is drawn from scratch.
from PIL import Image, ImageDraw, ImageFilter
import shutil, os
S='/home/claude/art/assets/'; O='/home/claude/gizmos/public/img/art/'
def save(im,name,q=None):
    im.save(O+name, optimize=True)
# straight copies (textures, icons, headers, card backs, illustrations)
for n in ['board-bg','panel-bg','parchment','metal','panel-frame','section-header','divider','slot','slot-active',
          'header-build','header-converters','header-file','header-machine','header-pick','header-upgrades',
          'icon-archive','icon-research','icon-vp','vp-token','L1-back','L2-back','L3-back',
          'invention-01','invention-02','invention-03']:
    shutil.copy(S+n+'.png', O+n+'.png')
# portraits, downsized for the sidebar
for i in range(1,7):
    im=Image.open(S+f'portrait-0{i}.png').convert('RGB'); im.thumbnail((112,142),Image.LANCZOS); save(im,f'portrait-0{i}.png')
# logo without the stray caption at the bottom
im=Image.open(S+'logo.png').convert('RGB'); save(im.crop((0,0,466,180)),'logo.png')
# energy marbles (keep alpha), 64px
for c in ['red','yellow','blue','black']:
    im=Image.open(S+f'energy-{c}.png').convert('RGBA'); im=im.resize((64,64),Image.LANCZOS); save(im,f'energy-{c}.png')
# "any colour": the four supplied marbles in a 2x2 cluster
any_=Image.new('RGBA',(64,64),(0,0,0,0))
for k,c in enumerate(['red','yellow','blue','black']):
    m=Image.open(S+f'energy-{c}.png').convert('RGBA').resize((32,32),Image.LANCZOS); any_.alpha_composite(m,((k%2)*32,(k//2)*32))
save(any_,'energy-any.png')
# key out the dark-blue backdrop from gear and corner crops
def keyout(name,thr=60):
    im=Image.open(S+name+'.png').convert('RGBA'); px=im.load(); w,h=im.size
    for y in range(h):
        for x in range(w):
            r,g,b,a=px[x,y]
            # backdrop is dark navy: low red, blue >= red
            lum=(r+g+b)/3
            if r<thr and b>=r and lum<75: px[x,y]=(r,g,b,0)
            elif r<thr+25 and b>=r and lum<95: px[x,y]=(r,g,b,110)
    save(im,name+'.png')
for n in ['gear-lg','gear-sm','corner']: keyout(n)
# buttons with the sample label removed: each row's label span is refilled from its own plain run
def cleanbtn(n,x0=42,x1=200,y0=9,y1=40,src=(14,40)):
    im=Image.open(S+n+'.png').convert('RGB'); px=im.load()
    tile=[[px[x,y] for x in range(*src)] for y in range(im.size[1])]
    for y in range(y0,y1):
        t=tile[y]
        for x in range(x0,x1):
            px[x,y]=t[(x-x0)%len(t)]
    im=im.filter(ImageFilter.SMOOTH) if False else im
    save(im,n+'.png')
for n in ['button-primary','button-secondary','button-disabled']: cleanbtn(n)
# card furniture from the templates: level plate and a blank VP medallion
for lv in (1,2,3):
    t=Image.open(S+f'L{lv}-template.png').convert('RGBA')
    save(t.crop((15,10,55,40)),f'plate-L{lv}.png')
t=Image.open(S+'L1-template.png').convert('RGBA'); med=t.crop((144,7,186,49))
mask=Image.new('L',med.size,0); ImageDraw.Draw(mask).ellipse((1,1,40,40),fill=255); med.putalpha(mask); save(med,'vp-medallion.png')
# dispenser: erase the painted marbles in the track by tiling clean glass from between them
d=Image.open(S+'dispenser.png').convert('RGBA'); px=d.load()
glass=[[px[x,y] for x in range(257,264)] for y in range(d.size[1])]
for y in range(201,256):
    for x in range(150,432):
        px[x,y]=glass[y][(x-150)%7]
d=d.crop((0,8,470,292))           # also drops a caption fragment at the top
save(d,'dispenser-empty.png')
# pieces for a stretchable tube (desktop: globe + extended tube; phone: tube only)
y0,y1=186-8,272-8
save(d.crop((0,0,262,d.size[1])),'disp-globe.png')
save(d.crop((257,y0,264,y1)),'tube-mid.png')
save(d.crop((425,y0,470,y1)),'tube-right.png')
save(d.crop((95,y0,152,y1)),'tube-left.png')
print('ok', len(os.listdir(O)))
