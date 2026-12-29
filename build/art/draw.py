# Draws the parachute in the sizes the app needs (same drawing as the brand boards).
import os, sys; from canopy import canopy
H=sys.argv[1]
U=H+'/src/ui/art'; os.makedirs(U,exist_ok=True); os.makedirs(H+'/build/out',exist_ok=True)
svg=lambda v,b:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s">%s</svg>'%(v,b)
open(U+'/mark.svg','w').write(svg('0 0 100 100',canopy(50,56,48,52,gores=4,bands=(0,48,90),drop=41,lw=3.4,discr=.2,seed=2)))
open(U+'/canopy.svg','w').write(svg('0 0 100 100',canopy(50,46,47,41,gores=7,bands=(0,30,58,90),drop=52,lw=.7,seed=5)))
def tray(c): return svg('0 0 36 36','<path d="M2.5 17C2.5 8.5 9 3 18 3s15.5 5.500 15.500 14l-5.200-2.600-5.100 2.600-5.200-2.600-5.200 2.600-5.100-2.600z" fill="%s"/><path d="M3.500 17.500 18 33 32.500 17.500M12.800 18 18 33l5.200-15" fill="none" stroke="%s" stroke-width="1.900" stroke-linejoin="round"/>'%(c,c))
open(H+'/build/out/trayTemplate.svg','w').write(tray('#000')); open(H+'/build/out/tray.svg','w').write(tray('#8b6cf0'))
# The app icon, on its tile
def art(m,r): # m = clear edge around the tile, r = corner radius
    s=1024-2*m; return '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbfaff"/><stop offset="1" stop-color="#cfc2f5"/></linearGradient></defs><rect x="%d" y="%d" width="%d" height="%d" rx="%d" fill="url(#g)"/>%s</svg>'%(m,m,s,s,r,canopy(512,512+s*.03,s*.36,s*.37,gores=5,bands=(0,36,64,90),drop=s*.33,lw=s*.013,discr=.21,seed=2))
open(H+'/build/out/icon-mac.svg','w').write(art(100,186)); open(H+'/build/out/icon-win.svg','w').write(art(24,200))
