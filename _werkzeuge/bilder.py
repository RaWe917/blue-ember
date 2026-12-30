#!/usr/bin/env python3
"""Hält die Bilder der Webseite schlank.

1. Originale in assets/img: zu große Bilder werden auf die größte sinnvolle
   Anzeigegröße verkleinert und neu gespeichert (nur wenn die Datei dadurch
   deutlich kleiner wird).
     - Breite Bildleisten (Seitenverhältnis über 2,2 : 1): höchstens 2200 px breit
     - alle anderen Fotos: längste Seite höchstens 1200 px (reicht auch für Facebook-Vorschauen)
     - Plattenschrank-Schilder: 480 px breit (angezeigt mit 240 px)
2. Vorschaubilder im sparsamen WebP-Format, die Originale bleiben unverändert:
     - assets/karten: 420 px breit für Artikelkarten und Listen
     - assets/karten/gross: 720 px breit für den Aufmacher und den großen
       ersten Beitrag bei „Über den Blues hinaus“
   Der Dateiname ist der des Originals plus „.webp“. Die Seite nimmt automatisch
   die kleine Fassung, wenn es sie gibt, sonst das Original.
3. Facebook-Bilder in assets/og: Facebook zeigt Linkvorschauen im Querformat
   (1200 x 630) und schneidet quadratische Bilder oben und unten ab. Darum wird
   für jedes nicht breite Bild eine Querformat-Fassung angelegt: das ganze Bild
   in der Mitte, links und rechts das Creme des Seitenhintergrunds. Das Layout nimmt sie für
   og:image, wenn es sie gibt. Breite Bilder bleiben, wie sie sind.

Läuft automatisch über .github/workflows/bilder.yml, sobald neue Bilder hochgeladen werden.
Bereits bearbeitete Bilder werden nicht erneut verschlechtert.
"""
import io
import os
import sys
from PIL import Image, ImageOps

ORDNER = "assets/img"
KARTEN = "assets/karten"
KARTE_BREITE = 420
KARTEN_GROSS = "assets/karten/gross"
KARTE_GROSS_BREITE = 720
WEBP_QUALITAET = 78
OG = "assets/og"
OG_W, OG_H = 1200, 630
OG_FARBE = (0xf3, 0xf1, 0xed)  # Creme wie der Seitenhintergrund (neues Design 2027)
JPG_QUALITAET = 80
MIN_ERSPARNIS = 0.10  # nur ersetzen, wenn mindestens 10 % kleiner


def jpg_bytes(im, **kw):
    b = io.BytesIO()
    im.convert("RGB").save(b, "JPEG", quality=JPG_QUALITAET, progressive=True, optimize=True, **kw)
    return b.getvalue()


def png_bytes(im):
    b = io.BytesIO()
    im.save(b, "PNG", optimize=True)
    return b.getvalue()


def verkleinert(im, max_breite=None, max_seite=None):
    w, h = im.size
    f = 1.0
    if max_breite and w > max_breite:
        f = max_breite / w
    if max_seite and max(w, h) * f > max_seite:
        f = max_seite / max(w, h)
    if f < 1.0:
        im = im.resize((round(w * f), round(h * f)), Image.LANCZOS)
    return im


def original_pruefen(pfad, name):
    alt = os.path.getsize(pfad)
    im = Image.open(pfad)
    im = ImageOps.exif_transpose(im)
    ist_png = name.lower().endswith(".png")
    if name.startswith("plattenschrank"):
        neu = png_bytes(verkleinert(im, max_breite=480))
    elif ist_png:
        return 0  # Logos/Grafiken mit Transparenz bleiben unangetastet
    else:
        w, h = im.size
        if w / h > 2.2:
            im = verkleinert(im, max_breite=2200)
        else:
            im = verkleinert(im, max_seite=1200)
        neu = jpg_bytes(im)
    if len(neu) <= alt * (1 - MIN_ERSPARNIS):
        with open(pfad, "wb") as f:
            f.write(neu)
        print(f"verkleinert: {name}  {alt // 1024} KB -> {len(neu) // 1024} KB")
        return alt - len(neu)
    return 0


def ist_grafik(name):
    # Eigene Grafiken (Albumgrafik, Stempel): verlustfrei, sonst wird die feine orange Linie blass
    return name.startswith(("albumgrafik-", "neuerscheinungen-stempel", "hoertipp-stempel"))


def webp_bytes(im, verlustfrei=False):
    b = io.BytesIO()
    im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
    if verlustfrei:
        im.save(b, "WEBP", lossless=True, method=6)
    else:
        im.save(b, "WEBP", quality=WEBP_QUALITAET, method=6)
    return b.getvalue()


def karte_anlegen(pfad, name, ordner, breite):
    ziel = os.path.join(ordner, name + ".webp")
    if os.path.exists(ziel) and os.path.getmtime(ziel) >= os.path.getmtime(pfad):
        return
    im = ImageOps.exif_transpose(Image.open(pfad))
    daten = webp_bytes(verkleinert(im, max_breite=breite), ist_grafik(name))
    if len(daten) > os.path.getsize(pfad) * 0.85:
        if os.path.exists(ziel):
            os.remove(ziel)  # veraltete Fassung, sonst zeigt die Seite weiter das alte Bild
        return  # Original ist schon klein genug
    with open(ziel, "wb") as f:
        f.write(daten)
    print(f"Vorschaubild: {ziel}  {os.path.getsize(pfad) // 1024} KB -> {len(daten) // 1024} KB")


def og_name(name):
    return os.path.splitext(name)[0] + ".jpg"


def og_anlegen(pfad, name):
    ziel = os.path.join(OG, og_name(name))
    if os.path.exists(ziel) and os.path.getmtime(ziel) >= os.path.getmtime(pfad):
        return
    im = ImageOps.exif_transpose(Image.open(pfad))
    w, h = im.size
    if w / h >= 1.6:
        return  # schon Querformat, Facebook zeigt es fast vollständig
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        grund = Image.new("RGBA", im.size, OG_FARBE + (255,))
        im = Image.alpha_composite(grund, im)
    im = im.convert("RGB")
    im.thumbnail((OG_W, OG_H), Image.LANCZOS)
    bild = Image.new("RGB", (OG_W, OG_H), OG_FARBE)
    bild.paste(im, ((OG_W - im.width) // 2, (OG_H - im.height) // 2))
    with open(ziel, "wb") as f:
        f.write(jpg_bytes(bild))
    print(f"Facebook-Bild: {og_name(name)}")


def main():
    os.makedirs(KARTEN_GROSS, exist_ok=True)
    os.makedirs(OG, exist_ok=True)
    gespart = 0
    for name in sorted(os.listdir(ORDNER)):
        if not name.lower().endswith((".jpg", ".jpeg", ".png")):
            continue
        pfad = os.path.join(ORDNER, name)
        try:
            gespart += original_pruefen(pfad, name)
            if not name.startswith("plattenschrank"):
                karte_anlegen(pfad, name, KARTEN, KARTE_BREITE)
                karte_anlegen(pfad, name, KARTEN_GROSS, KARTE_GROSS_BREITE)
                og_anlegen(pfad, name)
        except Exception as e:  # ein defektes Bild soll den Rest nicht aufhalten
            print(f"übersprungen: {name} ({e})", file=sys.stderr)
    # Vorschaubilder ohne Original (oder im alten Format) wieder entfernen
    for ordner in (KARTEN, KARTEN_GROSS):
        for name in os.listdir(ordner):
            pfad = os.path.join(ordner, name)
            if os.path.isdir(pfad):
                continue
            if not name.endswith(".webp") or not os.path.exists(os.path.join(ORDNER, name[:-5])):
                os.remove(pfad)
                print(f"entfernt: {pfad}")
    originale = {og_name(n) for n in os.listdir(ORDNER)}
    for name in os.listdir(OG):
        if name not in originale:
            os.remove(os.path.join(OG, name))
            print(f"entfernt: {OG}/{name}")
    print(f"Originale insgesamt {gespart // 1024} KB kleiner.")


if __name__ == "__main__":
    main()
