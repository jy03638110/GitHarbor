"""Generate the GitHarbor application icon (build/icon.ico + build/icon.png).

The mark is a custom "G" harbor ring on deep ink with an amber beacon dot.
Run:  python scripts/make_icon.py
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
BUILD.mkdir(exist_ok=True)

SS = 4  # supersample factor
S = 1024  # logical size
N = S * SS

INK_TOP = (25, 38, 49)
INK_BOTTOM = (10, 17, 23)
CREAM = (247, 241, 227)
AMBER = (243, 176, 75)
AMBER_DEEP = (226, 144, 36)


def sc(*vals):
    return tuple(int(round(v * SS)) for v in vals)


def make_master():
    # Vertical ink gradient
    grad = Image.new("RGB", (1, 256))
    for y in range(256):
        t = y / 255.0
        grad.putpixel(
            (0, y),
            tuple(int(INK_TOP[i] * (1 - t) + INK_BOTTOM[i] * t) for i in range(3)),
        )
    bg = grad.resize((N, N), Image.Resampling.BICUBIC)

    # Rounded-square mask
    mask = Image.new("L", (N, N), 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle(sc(40, 40, 984, 984), radius=224 * SS, fill=255)
    img = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    img.paste(bg, (0, 0), mask)

    # Subtle warm glow in the upper right corner
    glow = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse(sc(560, -160, 1180, 460), fill=(243, 176, 75, 46))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=110 * SS))
    clipped = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    clipped.paste(glow, (0, 0), mask)
    img = Image.alpha_composite(img, clipped)

    # Inner top highlight stroke for depth
    hl = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    hd = ImageDraw.Draw(hl)
    hd.rounded_rectangle(sc(48, 48, 976, 976), radius=218 * SS, outline=(255, 255, 255, 22), width=3 * SS)
    img = Image.alpha_composite(img, hl)

    draw = ImageDraw.Draw(img)

    # Harbor ring "G": thick cream arc, clockwise from 4deg to 316deg,
    # leaving an open gap in the upper-right quadrant.
    cx, cy = 512, 512
    outer = 268
    width = 94
    box = sc(cx - outer, cy - outer, cx + outer, cy + outer)
    ring = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring)
    rd.arc(box, start=4, end=316, fill=CREAM, width=width * SS)
    img = Image.alpha_composite(img, ring)
    draw = ImageDraw.Draw(img)

    # Crossbar of the G
    bar_left, bar_right = 552, 786
    bar_top, bar_bottom = cy - width // 2, cy + width // 2
    draw.rounded_rectangle(
        sc(bar_left, bar_top, bar_right, bar_bottom),
        radius=(width // 2) * SS,
        fill=CREAM,
    )

    # Amber beacon dot inside the counter
    dot_r = 58
    dot_cx, dot_cy = 470, cy
    # soft amber glow
    dot_glow = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    dgd = ImageDraw.Draw(dot_glow)
    dgd.ellipse(sc(dot_cx - dot_r - 16, dot_cy - dot_r - 16, dot_cx + dot_r + 16, dot_cy + dot_r + 16), fill=(243, 176, 75, 90))
    dot_glow = dot_glow.filter(ImageFilter.GaussianBlur(radius=18 * SS))
    img = Image.alpha_composite(img, dot_glow)
    draw = ImageDraw.Draw(img)
    draw.ellipse(sc(dot_cx - dot_r, dot_cy - dot_r, dot_cx + dot_r, dot_cy + dot_r), fill=AMBER)
    # small specular highlight
    draw.ellipse(sc(dot_cx - 24, dot_cy - 32, dot_cx + 6, dot_cy - 2), fill=(255, 223, 168))

    # Outer protection to keep antialiasing inside the canvas
    out = img.resize((S, S), Image.Resampling.LANCZOS)
    return out


def main():
    master = make_master()
    master.save(BUILD / "icon.png")
    sizes = [256, 128, 64, 48, 32, 24, 16]
    frames = [master.resize((s, s), Image.Resampling.LANCZOS) for s in sizes]
    frames[0].save(
        BUILD / "icon.ico",
        format="ICO",
        sizes=[(s, s) for s in sizes],
        append_images=frames[1:],
    )
    # Small preview sheet for review
    sheet = Image.new("RGBA", (560, 560), (244, 242, 236, 255))
    big = master.resize((360, 360), Image.Resampling.LANCZOS)
    sheet.paste(big, (24, 24), big)
    y = 30
    for s in [128, 64, 32, 16]:
        small = master.resize((s, s), Image.Resampling.LANCZOS)
        sheet.paste(small, (420, y), small)
        y += s + 22
    sheet.save(BUILD / "icon-preview.png")
    print("icon generated:", BUILD / "icon.ico", (BUILD / "icon.ico").stat().st_size, "bytes")


if __name__ == "__main__":
    main()
