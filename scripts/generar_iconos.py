# -*- coding: utf-8 -*-
"""generar_iconos.py — genera los iconos del .exe/Tauri a partir de un PNG grande.

Uso:
    python generar_iconos.py logo_512.png

Crea en src-tauri/icons/: 32x32.png, 128x128.png, 128x128@2x.png, icon.ico, icon.png.
Requiere Pillow:  pip install pillow
"""
import sys, os
from PIL import Image

def main(origen: str):
    if not os.path.exists(origen):
        print(f"No existe: {origen}"); return
    img = Image.open(origen).convert("RGBA")
    out = os.path.join("src-tauri", "icons")
    os.makedirs(out, exist_ok=True)

    tam = {"32x32.png": 32, "128x128.png": 128, "128x128@2x.png": 256, "icon.png": 512}
    for nombre, px in tam.items():
        img.resize((px, px), Image.LANCZOS).save(os.path.join(out, nombre))

    # ICO multi-tamaño para Windows
    img.save(os.path.join(out, "icon.ico"),
             sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print(f"Iconos generados en {out}")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Uso: python generar_iconos.py <logo.png>")
    else:
        main(sys.argv[1])
