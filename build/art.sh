#!/bin/bash
# Redraws the parachute, the menu bar icon, the app icons and the installer picture. Only needed if you change the drawing. Needs Python 3 and Google Chrome, on a Mac.
set -e; cd "$(dirname "$0")/.."; O=build/out; mkdir -p $O; python3 build/art/draw.py "$PWD"; C="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
shot(){ "$C" --headless=new --disable-gpu --hide-scrollbars --user-data-dir="$(mktemp -d)" --default-background-color=00000000 --window-size=$3 --screenshot="$PWD/$2" "file://$PWD/$1" >/dev/null 2>&1; }
png(){ printf '<body style="margin:0"><img style="display:block;width:%spx;height:%spx" src="%s.svg">' $3 $3 "$1" > "$O/$1-$3.html"; shot "$O/$1-$3.html" "$2" $3,$3; }
echo '<body style="margin:0;width:560px;height:380px;background:linear-gradient(135deg,#fbfaff,#ddd3f8);display:grid;place-items:center"><svg width="60" height="40" viewBox="0 0 60 40" fill="none" stroke="#593bbf" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 20h46M40 8l12 12-12 12"/></svg>' > $O/dmg.html
png trayTemplate assets/trayTemplate.png 18 & png trayTemplate assets/trayTemplate@2x.png 36 & png tray assets/tray.png 32 & png icon-mac build/res/icon-mac.png 1024 & png icon-win build/res/icon-win.png 1024 & shot $O/dmg.html build/res/dmg.png 560,380 & wait
