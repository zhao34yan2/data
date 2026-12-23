from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np
from math import sin,cos,pi
from pathlib import Path
import os
os.chdir(Path(__file__).parent)
icon=Image.new('RGBA',(256,256))
d=ImageDraw.Draw(icon)
d.rounded_rectangle((0,0,255,255),57,'#0066cc')
d.rounded_rectangle((40,60,198,162),19,outline='white',width=10)
d.rounded_rectangle((60,86,218,194),19,'white',outline='#0066cc',width=8)
d.rounded_rectangle((83,149,124,159),4,'#0066cc')
d.ellipse((162,133,190,161),'#0066cc')
icon.save('icon.png')
icon.save('icon.ico',sizes=[(x,x) for x in (16,32,48,64,128,256)])
rng=np.random.default_rng(137)
S=3
W,H=320*S,202*S
a=Image.new('RGBA',(600*S,376*S))
y,x=np.indices((H,W))/S
for i,(cx,cy,deg,base) in enumerate([(241,156,16,[192,199,210]),(352,150,-13,[41,102,183]),(286,218,4,[43,46,52])]):
    surface=8*np.sin(x/52+y/120)+22*np.cos(x/113+y/81)+rng.normal(size=(H,W))*4
    light=np.clip(1-np.abs(x+y*.7-80)/75,0,1)*11
    arr=np.array(base)+(surface+light)[:,:,None]
    card=Image.fromarray(np.clip(arr,0,255).astype('uint8'))
    mask=Image.new('L',card.size)
    ImageDraw.Draw(mask).rounded_rectangle((0,0,W-1,H-1),16*S,255)
    d=ImageDraw.Draw(card,'RGBA')
    for j in range(56):
        line=[(int(t*S),int(S*(149+j*1.22+42*sin(t/65+j*.037)+10*cos(t/30+j*.018)-t*.23))) for t in range(-1,326)]
        d.line(line,(234,241,255, int((.73+.25*cos(j/11))*115)),2)
    d.rounded_rectangle((1,1,W-2,H-2),16*S, outline=(255,255,255,120),width=2)
    def box(b,r,c,**kw): d.rounded_rectangle(tuple(int(k*S) for k in b),int(r*S),c,**kw)
    box((24,65,63,95),6,'#c1bbb0')
    for j in range(38):
        l=int(173+55*sin(j/9+.13))
        d.line(((25+j)*S,68*S,(25+j)*S,92*S),(l+8,l+5,l-3),S)
    for line in [(24,75,63,75),(24,85,63,85),(36,65,36,95),(51,65,51,95)]:
        d.line(tuple(p*S for p in line),'#736e69',2)
    box((34,73,53,87),3,'#d5d1c8',outline='#736e69',width=2)
    for j in range(4):
        r=(5+j*4)*S
        d.arc((68*S-r,80*S-r,68*S+r,80*S+r),-43,43,(255,255,255,220),4)
    for j in range(12):
        xp=26+(j//4)*65+(j%4)*11
        d.ellipse((xp*S,126*S,(xp+4)*S,130*S),(255,255,255,196))
    font=ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf',14*S)
    d.text((23*S,18*S),'K A J I',font=font,fill=('white' if i else '#444951'))
    for r in (0,17):
        d.ellipse(((244+r)*S,151*S,(276+r)*S,183*S),(252,252,255,145+r*5))
    card.putalpha(mask)
    card=card.rotate(deg,expand=True,resample=Image.Resampling.BICUBIC)
    pos=(cx*S-card.width//2,cy*S-card.height//2)
    shadow=Image.new('RGBA',a.size)
    shadow.paste((0,0,0,88),(pos[0]+2*S,pos[1]+9*S,pos[0]+2*S+card.width,pos[1]+9*S+card.height),card.getchannel('A'))
    a=Image.alpha_composite(a,shadow.filter(ImageFilter.GaussianBlur(10*S)))
    a.alpha_composite(card,pos)
a.resize((1200,752),Image.Resampling.LANCZOS).save('wallet.webp',quality=94)

