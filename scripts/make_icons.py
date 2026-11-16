"""Make PWA icons: icon-192.png, icon-512.png, apple-touch-icon.png (180).

Usage: python -I make_icons.py <out_dir> [--text "AB"] [--bg "#0b0e11"] [--fg "#ffffff"]

Draws a full-bleed square (iOS rounds the corners itself) with 1-3 centered letters.
Use the user's real logo instead if they have one. Needs Pillow.
"""
import argparse
import os
from PIL import Image, ImageDraw, ImageFont

SIZE = 1024


def find_font(size):
    for p in (r"C:\Windows\Fonts\segoeuib.ttf", "/System/Library/Fonts/Helvetica.ttc",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"):
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--text", default="APP")
    ap.add_argument("--bg", default="#0b0e11")
    ap.add_argument("--fg", default="#ffffff")
    a = ap.parse_args()

    img = Image.new("RGB", (SIZE, SIZE), a.bg)
    d = ImageDraw.Draw(img)
    # largest font that keeps the text inside the central ~70% of the icon
    size = 520
    while size > 40:
        font = find_font(size)
        l, t, r, b = d.textbbox((0, 0), a.text, font=font)
        if (r - l) <= SIZE * 0.70 and (b - t) <= SIZE * 0.70:
            break
        size -= 10
    l, t, r, b = d.textbbox((0, 0), a.text, font=font)
    d.text(((SIZE - (r - l)) / 2 - l, (SIZE - (b - t)) / 2 - t), a.text, font=font, fill=a.fg)

    os.makedirs(a.out, exist_ok=True)
    for name, px in (("icon-512.png", 512), ("icon-192.png", 192), ("apple-touch-icon.png", 180)):
        img.resize((px, px), Image.LANCZOS).save(os.path.join(a.out, name))
    print("ok ->", a.out)


if __name__ == "__main__":
    main()
