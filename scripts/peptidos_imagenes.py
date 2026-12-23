"""Recorta el blanco sobrante de los renders de Aeternal, los normaliza y los deja
como WebP en public/peptidos/. Los originales (3712x4608, ~15 MB) no se tocan."""
import os
from PIL import Image, ImageChops

ORIGEN = r"h:/WEB projects/PROYECTOS POSTA/_peptidos_fuente/assets"
DESTINO = r"h:/WEB projects/PROYECTOS POSTA/vitaverse/public/peptidos"
ALTO = 1200          # alto final en px
MARGEN = 0.04        # aire alrededor del vial

MAPA = {
    "BALANCE/BALANCE-001.png": "dsip",
    "BALANCE/BALANCE-002.png": "kpv",
    "BEAUTY/BEAUTY-001.png": "ghk-cu",
    "BEAUTY/BEAUTY-002.png": "glow-70",
    "DRIVE/DRIVE-001.png": "pt-141",
    "LONGEVITY/LONG-001.png": "epithalon",
    "LONGEVITY/LONG-002.png": "nad-plus",
    "MIND/MIND-001.png": "selank",
    "MIND/MIND-002.png": "semax",
    "PERFORMANCE/PERFORMANCE-001.png": "bpc-157",
    "PERFORMANCE/PERFORMANCE-002.png": "mots-c",
    "PERFORMANCE/PERFORMANCE-003.png": "tb-500",
    "SCULPT/SCULPT-001.png": "cjc-1295-ipamorelin",
    "SCULPT/SCULPT-002.png": "retatrutida",
    "SCULPT/SCULPT-003.png": "tesamorelina",
    "SCULPT/SCULPT-004.png": "tirzepatida",
}

os.makedirs(DESTINO, exist_ok=True)
total_antes = total_despues = 0

for rel, slug in MAPA.items():
    src = os.path.join(ORIGEN, rel)
    im = Image.open(src).convert("RGB")
    fondo = Image.new("RGB", im.size, im.getpixel((0, 0)))
    # umbral 20: con 8 algunas imagenes traen una mancha de fondo casi invisible
    # que ensancha el recorte y descuadra la proporcion frente al resto
    caja = ImageChops.difference(im, fondo).convert("L").point(lambda p: 255 if p > 20 else 0).getbbox()
    im = im.crop(caja)

    # lienzo con aire, fondo blanco puro
    pad_x, pad_y = int(im.width * MARGEN), int(im.height * MARGEN)
    lienzo = Image.new("RGB", (im.width + 2 * pad_x, im.height + 2 * pad_y), (255, 255, 255))
    lienzo.paste(im, (pad_x, pad_y))

    ancho = round(lienzo.width * ALTO / lienzo.height)
    lienzo = lienzo.resize((ancho, ALTO), Image.LANCZOS)

    dst = os.path.join(DESTINO, f"{slug}.webp")
    lienzo.save(dst, "WEBP", quality=86, method=6)

    antes, despues = os.path.getsize(src), os.path.getsize(dst)
    total_antes += antes
    total_despues += despues
    print(f"{slug:22s} {lienzo.size}  {antes//1024:6d} KB -> {despues//1024:4d} KB")

print(f"\nTOTAL  {total_antes/1024/1024:.1f} MB -> {total_despues/1024:.0f} KB")
