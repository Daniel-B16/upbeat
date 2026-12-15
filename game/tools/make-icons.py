#!/usr/bin/env python3
"""Makes the app icons (icons/*.png) from favicon.svg's pixel design.

The icon is the favicon's 11x11 grid of squares (the gold frame, the dark floor
display, the up-arrow). Each icon draws it at a whole number of pixels per
square, centred on the lobby's dark background, so the edges stay crisp.

  icon-192.png, icon-512.png     the plain icons
  icon-maskable-512.png          a smaller design on a full-bleed background: Android may crop
                                 it to a circle or a squircle, so the frame stays inside the
                                 central 80% (the "safe zone")
Run:  python3 tools/make-icons.py      (needs Pillow)
"""
import re, os
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
BACK = (0x14, 0x10, 0x0c, 255)   # the lobby's page colour (--bg in css/style.css)

svg = open(os.path.join(ROOT, 'favicon.svg')).read()
squares = [(int(x), int(y), c) for x, y, c in re.findall(r'<rect x="(\d+)" y="(\d+)" width="1" height="1" fill="(#[0-9a-f]{6})"', svg)]
GRID = 11

def hexrgb(c):
    return (int(c[1:3], 16), int(c[3:5], 16), int(c[5:7], 16), 255)

def make(size, per, name):
    img = Image.new('RGBA', (size, size), BACK)
    off = (size - GRID * per) // 2
    for x, y, c in squares:
        img.paste(Image.new('RGBA', (per, per), hexrgb(c)), (off + x * per, off + y * per))
    img.save(os.path.join(ROOT, 'icons', name))
    print(name, size, f'{per}px a square, margin {off}')

os.makedirs(os.path.join(ROOT, 'icons'), exist_ok=True)
make(192, 14, 'icon-192.png')
make(512, 40, 'icon-512.png')
make(512, 26, 'icon-maskable-512.png')   # 286px: its corners reach 202px from the middle, inside the 205px safe circle
