"""Builds shots/contact-sheet.png from the 15 room renders in shots/rooms/ (needs Pillow)."""
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "shots"
COLS, THUMB_W, THUMB_H, GAP, PAD = 5, 400, 281, 18, 36
HEADER_H, LABEL_H, FOOTER_H = 120, 32, 44

BG = (10, 13, 19)
PANEL = (22, 30, 41)
TEXT = (232, 238, 248)
MUTED = (127, 139, 156)
MUTED2 = (139, 151, 168)

FONT_DIRS = [
    Path("C:/Windows/Fonts"),
    Path("/usr/share/fonts/truetype/dejavu"),
    Path("/usr/share/fonts/truetype/liberation"),
    Path("/Library/Fonts"),
    Path("/System/Library/Fonts/Supplemental"),
]


def load_font(names, size):
    for d in FONT_DIRS:
        for n in names:
            p = d / n
            if p.exists():
                try:
                    return ImageFont.truetype(str(p), size)
                except OSError:
                    pass
    return ImageFont.load_default()


def hex_rgb(s):
    s = s.lstrip("#")
    return tuple(int(s[i : i + 2], 16) for i in (0, 2, 4))


def spaced(draw, xy, text, font, fill, tracking=2):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=font, fill=fill)
        x += draw.textlength(ch, font=font) + tracking


def fit(draw, text, font_names, size, max_w):
    while size > 9:
        f = load_font(font_names, size)
        if draw.textlength(text, font=f) <= max_w:
            return f, text
        size -= 1
    f = load_font(font_names, size)
    while len(text) > 1 and draw.textlength(text + "…", font=f) > max_w:
        text = text[:-1]
    return f, text + "…"


def main():
    index = json.loads((ROOT / "rooms" / "rooms.json").read_text(encoding="utf-8"))
    rooms = index["rooms"]
    rows = (len(rooms) + COLS - 1) // COLS
    w = PAD * 2 + COLS * THUMB_W + (COLS - 1) * GAP
    h = HEADER_H + rows * (THUMB_H + LABEL_H) + (rows - 1) * GAP + FOOTER_H

    img = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(img)

    f_eyebrow = load_font(["consola.ttf", "DejaVuSansMono.ttf", "Menlo.ttc"], 13)
    f_title = load_font(["georgia.ttf", "DejaVuSerif.ttf", "Times New Roman.ttf"], 38)
    f_meta = load_font(["consola.ttf", "DejaVuSansMono.ttf", "Menlo.ttc"], 12)
    f_idx = load_font(["consolab.ttf", "consola.ttf", "DejaVuSansMono-Bold.ttf", "DejaVuSansMono.ttf"], 13)
    f_cat = load_font(["consola.ttf", "DejaVuSansMono.ttf", "Menlo.ttc"], 10)
    f_foot = load_font(["consola.ttf", "DejaVuSansMono.ttf", "Menlo.ttc"], 11)
    name_fonts = ["seguisb.ttf", "segoeuib.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf", "Helvetica.ttc"]

    spaced(d, (PAD, 26), "DUNGEON ARCHIVE · ROOM KIT", f_eyebrow, MUTED, 2)
    d.text((PAD, 50), "15 rooms, one kit", font=f_title, fill=TEXT)
    meta = "GLTF 2.0 + OBJ · UNITY-READY · 1 GRID SQUARE = 1.5 M"
    d.text((w - PAD - d.textlength(meta, font=f_meta), 74), meta, font=f_meta, fill=MUTED2)

    for i, room in enumerate(rooms):
        col, row = i % COLS, i // COLS
        x = PAD + col * (THUMB_W + GAP)
        y = HEADER_H + row * (THUMB_H + LABEL_H + GAP)
        accent = hex_rgb(room.get("accent", "#e0a458"))

        shot = Image.open(SHOTS / "rooms" / f"{room['slug']}.png").convert("RGB")
        thumb = shot.resize((THUMB_W, THUMB_H), Image.LANCZOS)
        img.paste(thumb, (x, y))
        d.rectangle([x, y, x + THUMB_W - 1, y + THUMB_H - 1], outline=PANEL)
        d.rectangle([x, y, x + 2, y + THUMB_H - 1], fill=accent)

        ly = y + THUMB_H + 7
        d.text((x + 2, ly), f"{i + 1:02d}", font=f_idx, fill=accent)
        cat = room["category"].upper()
        cat_w = d.textlength(cat, font=f_cat)
        d.text((x + THUMB_W - cat_w, ly + 2), cat, font=f_cat, fill=MUTED)
        f_name, name = fit(d, room["name"], name_fonts, 16, THUMB_W - 34 - cat_w - 12)
        d.text((x + 28, ly - 2), name, font=f_name, fill=TEXT)

    fy = h - FOOTER_H + 12
    d.line([PAD, fy - 8, w - PAD, fy - 8], fill=PANEL, width=1)
    d.text((PAD, fy + 2), "DUNGEON ARCHIVE — ROOM KIT · GLTF 2.0 + OBJ · 15 ROOMS", font=f_foot, fill=MUTED)
    right = "v1.0.0"
    d.text((w - PAD - d.textlength(right, font=f_foot), fy + 2), right, font=f_foot, fill=MUTED)

    out = SHOTS / "contact-sheet.png"
    img.save(out, optimize=True)
    print(f"contact sheet: {out.relative_to(ROOT)}  {w}x{h}  {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
