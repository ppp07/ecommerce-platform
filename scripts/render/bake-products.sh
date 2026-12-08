#!/bin/zsh
# Bakes every catalogue product (2 angles) into public/products/<slug>-{a,b}.png
# usage: scripts/render/bake-products.sh [slug-filter]
cd "$(dirname "$0")/../.."
SIZE=${SIZE:-1000}; SPP=${SPP:-3}
# slug:scene:variant
LIST=(
open-back-studio-headphones:0:2 wireless-anc-headphones:0:0 true-wireless-earbuds:10:0
bookshelf-bluetooth-speaker:9:0 usb-c-podcast-microphone:11:0 75-hot-swap-mechanical-keyboard:1:0
compact-65-aluminium-keyboard:1:1 ergonomic-wireless-mouse:12:0 articulating-desk-lamp:13:0
led-monitor-light-bar:14:0 pocket-handheld-console:2:0 retro-style-handheld:15:0
wireless-game-controller:16:0 arcade-fight-pad:17:0 gaming-headset:0:1 instant-film-camera:3:0
compact-mirrorless-camera:18:0 50mm-prime-lens:7:0 35mm-wide-lens:7:1 pocket-action-camera:19:0
20000-mah-power-bank:4:0 10000-mah-slim-power-bank:4:1 65w-gan-charger:8:1 smart-fitness-band:20:0
magnetic-wireless-charger:21:0 )
for e in $LIST; do
  slug=${e%%:*}; rest=${e#*:}; scene=${rest%%:*}; var=${rest##*:}
  [[ -n "$1" && "$slug" != *$1* ]] && continue
  [[ -f public/products/$slug-b.png && -z "$FORCE" && $(stat -f%z public/products/$slug-b.png) -gt 40000 ]] && continue
  for pair in a:0.5 b:-0.62; do
    suf=${pair%%:*}; ang=${pair##*:}; out=public/products/$slug-$suf.png
    for try in 1 2 3; do
      VAR=$var node scripts/render/render-products.mjs $scene $ang $SIZE $SPP $out >/dev/null 2>&1
      [[ -f $out && $(stat -f%z $out) -gt 40000 ]] && break
    done
    echo "$slug-$suf $(stat -f%z $out)"
  done
done
echo DONE
