# The parachute, folded from flat facets. Every size of it in the app comes from here.
import math, random
RAMP=['#2a1a5e','#382174','#4b2fa3','#6244cf','#7d64e0','#9984f0','#b8a9ff','#d8cfff','#efeaff']
def mix(t):
    t=max(0,min(.9999,t))*8; i=int(t); f=t-i; a,b=RAMP[i],RAMP[i+1]
    return '#%02x%02x%02x'%tuple(round(int(a[k:k+2],16)*(1-f)+int(b[k:k+2],16)*f) for k in(1,3,5))
def P(p): return 'M'+'L'.join('%.1f %.1f'%q for q in p)+'Z'
def canopy(cx,cy,R,H,gores=6,bands=(0,34,62,90),drop=None,line='#4b2fa3',lw=1.6,discr=.27,seed=4,disc=True):
    r=random.Random(seed); drop=drop or R*1.12; th=[-90+180*i/gores for i in range(gores+1)]; o=[]
    def pt(t,l):
        t,l=math.radians(t),math.radians(l); return (cx+R*math.sin(t)*math.cos(l)**.82,cy-H*math.sin(l)**.92)
    o.append('<path d="%s" fill="none" stroke="%s" stroke-width="%s" stroke-linecap="round"/>'%(''.join('M%.1f %.1fL%.1f %.1f'%(*pt(t,0),cx,cy+drop) for t in th),line,lw))
    if disc: o.append('<circle cx="%.1f" cy="%.1f" r="%.1f" fill="#f0935a"/>'%(cx,cy+drop*.30,R*discr))
    o.append('<path d="%s" fill="%s"/>'%(P([pt(-90,0),pt(90,0),(cx+R*.5,cy-H*.32),(cx-R*.5,cy-H*.32)]),RAMP[0]))
    for g in range(gores):
        a,b=th[g],th[g+1]; m=(a+b)/2
        for k in range(len(bands)-1):
            l0,l1=bands[k],bands[k+1]; A,B,C,D=pt(a,l0),pt(b,l0),pt(b,l1),pt(a,l1)
            if k==0: h=pt(m,0); M=(h[0],h[1]-H*.17); Q=[([A,M,D],-1),([M,B,C],1),([M,C,D],.15)]
            elif l1>=90: Q=[([A,B,C],.7)]
            else: Q=[([A,B,C],.8),([A,C,D],-.35)] if g%2 else [([A,B,D],-.35),([B,C,D],.8)]
            for p,s in Q:
                f=mix(.50+.37*math.sin(math.radians(m+28.5))-.06*(2-k)+s*.13+r.uniform(-.04,.04))
                o.append('<path d="%s" fill="%s" stroke="%s" stroke-width="%.2f" stroke-linejoin="round"/>'%(P(p),f,f,max(.25,R/300)))
    return ''.join(o)
