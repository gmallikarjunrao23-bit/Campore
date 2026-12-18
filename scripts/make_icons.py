import os
from PIL import Image, ImageDraw
os.makedirs("assets", exist_ok=True)
for name, size in (("icon", 1024), ("splash", 2732), ("splash-dark", 2732)):
    im = Image.new("RGB", (size, size), "#0B1220")
    d, m, r = ImageDraw.Draw(im), size // 2, (1024 if size == 1024 else 900) // 3
    d.arc([m - r, m - r, m + r, m + r], 40, 320, fill="#38BDF8", width=r // 3)
    d.ellipse([m - r // 4, m - r // 4, m + r // 4, m + r // 4], fill="#2563EB")
    im.save(f"assets/{name}.png")
