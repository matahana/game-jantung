"""Buat ikon PWA CardioType 3D (jantung merah di kotak gelap)."""
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw


def heart_points(cx, cy, s, n=200):
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((cx + x * s, cy - y * s))
    return pts


def icon(size, maskable=False):
    im = Image.new("RGBA", (size, size), (15, 17, 21, 255))
    d = ImageDraw.Draw(im)
    if not maskable:
        im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        d.rounded_rectangle([0, 0, size - 1, size - 1], radius=size // 5, fill=(15, 17, 21, 255))
    scale = size / (64 if maskable else 48)
    d.polygon(heart_points(size / 2, size * 0.47, scale), fill=(255, 77, 79, 255))
    # garis "ketik" di bawah jantung
    w = size * (0.30 if maskable else 0.42)
    y = size * (0.74 if maskable else 0.80)
    d.rounded_rectangle([size / 2 - w / 2, y, size / 2 + w / 2, y + size * 0.035], radius=size // 60, fill=(242, 207, 99, 255))
    return im


out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
icon(192).save(out / "icon-192.png")
icon(512).save(out / "icon-512.png")
icon(512, maskable=True).save(out / "icon-512-maskable.png")
