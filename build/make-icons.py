# Regenerates the app icons in public/: python3 build/make-icons.py public  (needs Pillow)
from PIL import Image, ImageDraw
import sys
FB=(0x42,0x48,0x74); LAV=(0xdc,0xd6,0xf7); PER=(0xa6,0xb1,0xe1)
def draw(size, rounded, scale):
    S=1024; img=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(img)
    if rounded: d.rounded_rectangle([0,0,S-1,S-1], radius=220, fill=FB)
    else: d.rectangle([0,0,S,S], fill=FB)
    c=S/2; k=scale
    def R(x0,y0,x1,y1,col,r):
        d.rounded_rectangle([c+x0*k, c+y0*k, c+x1*k, c+y1*k], radius=r*k, fill=col)
    R(-340,-26,340,26,LAV,18)                       # bar with sleeves
    for sgn in (-1,1):
        a,b=sorted([sgn*140, sgn*210]); R(a,-190,b,190,LAV,28)      # big plate
        a,b=sorted([sgn*226, sgn*282]); R(a,-128,b,128,PER,24)      # small plate
    return img.resize((size,size), Image.LANCZOS)
out=sys.argv[1]
draw(192,True,1.0).save(f'{out}/icon-192.png')
draw(512,True,1.0).save(f'{out}/icon-512.png')
draw(512,False,0.74).save(f'{out}/icon-maskable-512.png')
draw(180,False,0.86).convert('RGB').save(f'{out}/apple-touch-icon.png')
draw(64,True,1.05).save(f'{out}/favicon.png')
draw(1024,True,1.0).save(f'{out}/../build/icon-preview.png')
