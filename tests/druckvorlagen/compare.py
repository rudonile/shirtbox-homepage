#!/usr/bin/env python3
"""Bewertet die Testergebnisse (ergebnisse/<fall>/): Druckteile gegen Soll innerhalb der Schnittlinie, graue Flaechen,
ZIP-Inhalt, PDF (mit pdftoppm gerendert). Schreibt pruefung.json je Fall, ein Kontrollbild und ergebnisse/UEBERSICHT.md."""
import json, os, sys, subprocess, zipfile, io
import numpy as np
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'ergebnisse')
SCHNITT = json.loads(subprocess.check_output(['node', os.path.join(HERE, 'schnitte.js')]))
KEYS = ['front', 'back', 'sleeveL', 'sleeveR']
NAMEN = {'front': 'Vorderteil', 'back': 'Rueckenteil', 'sleeveL': 'Aermel-links', 'sleeveR': 'Aermel-rechts'}

def maske(pts, w, h, inset=0):
    m = Image.new('L', (w, h), 0); ImageDraw.Draw(m).polygon([(x * (w - 1), y * (h - 1)) for x, y in pts], fill=255)
    a = np.asarray(m) > 0
    if inset:  # Naht/Kante nicht bewerten (1 cm Nahtzugabe verschwindet in der Naht)
        from PIL import ImageFilter
        a = np.asarray(m.filter(ImageFilter.MinFilter(inset * 2 + 1))) > 0
    return a
def grau(a):  # neutral graue Stellen (wie Vorlage/Hintergrund), die im Soll nicht grau sind
    mx, mn = a.max(2), a.min(2); return ((mx - mn) < 14) & (a.mean(2) > 70) & (a.mean(2) < 200)

def pruefe(fall):
    d = os.path.join(OUT, fall); b = json.load(open(os.path.join(d, 'bericht.json'))); m = b['fall']['modell']
    erg = {'fall': fall, 'modul': b['flatVersion'], 'ki_aufrufe': b['aiAufrufe'], 'fehler': b['fehler'], 'teile': {}, 'dateien': b['dateien']}
    reihen = []
    for k in KEYS:
        sp = os.path.join(d, f'soll_{k}.png'); tp = os.path.join(d, f'druckteil_{k}.png')
        cut = next(v for v in SCHNITT[m].values() if v['art'] == k)
        soll = Image.open(sp).convert('RGB')
        if not os.path.exists(tp): erg['teile'][k] = {'vorhanden': False}; continue
        ist = Image.open(tp).convert('RGB').resize(soll.size, Image.BILINEAR)
        A = np.asarray(soll).astype(float); B = np.asarray(ist).astype(float)
        px_cm = soll.width / cut['w']; M = maske(cut['pts'], soll.width, soll.height, inset=int(px_cm * 1.0))
        diff = np.abs(A - B).mean(2)[M]
        g = (grau(B) & ~grau(A))[M]
        erg['teile'][k] = {'vorhanden': True, 'mae': round(float(diff.mean()), 1), 'fehlpixel_pct': round(float((diff > 60).mean() * 100), 2), 'grau_pct': round(float(g.mean() * 100), 2)}
        # Kontrollbild: Soll | Ist mit Schnittlinie
        h = 260; s2 = soll.resize((int(soll.width * h / soll.height), h)); i2 = ist.resize(s2.size)
        for im in (s2, i2): ImageDraw.Draw(im).line([(x * (im.width - 1), y * (im.height - 1)) for x, y in cut['pts'] + [cut['pts'][0]]], fill=(255, 0, 255), width=2)
        reihen.append((s2, i2))
    # Kragen (Soll = Stoff des Designs, Ist = Druckteil bg): nur auf graue/leere Flaechen pruefen
    bgp = os.path.join(d, 'druckteil_bg.png')
    if os.path.exists(bgp):
        B = np.asarray(Image.open(bgp).convert('RGB')).astype(float); A = np.asarray(Image.open(os.path.join(d, 'soll_bg.png')).convert('RGB').resize((B.shape[1], B.shape[0]))).astype(float)
        erg['teile']['bg'] = {'vorhanden': True, 'grau_pct': round(float((grau(B) & ~grau(A)).mean() * 100), 2), 'farbabstand_mittel': round(float(np.abs(A.mean((0, 1)) - B.mean((0, 1))).mean()), 1)}
    # ZIP + PDF
    z = [f for f in b['dateien'] if f.endswith('.zip')]
    if z:
        zf = zipfile.ZipFile(os.path.join(d, z[0])); namen = zf.namelist(); erg['zip'] = {'dateien': len(namen), 'test': zf.testzip() is None, 'inhalt': namen}
        teile = [n for n in namen if n.startswith('Groesse-')]
        gruppen = {}
        for n in teile: gruppen.setdefault(n.split('/')[0], []).append(n)
        erg['zip']['groessen'] = {g: len(v) for g, v in gruppen.items()}
        zgr = {}
        for n in teile:
            im = Image.open(io.BytesIO(zf.read(n))).convert('RGBA'); a = np.asarray(im).astype(float)
            inside = a[..., 3] > 0 if im.mode == 'RGBA' and (a[..., 3] < 255).any() else np.ones(a.shape[:2], bool)
            zgr[n] = round(float(grau(a[..., :3])[inside].mean() * 100), 2)
        erg['zip']['grau_pct_je_datei'] = zgr
        pdfs = [n for n in namen if n.endswith('.pdf')]
        if pdfs:
            pp = os.path.join(d, 'druckbogen.pdf'); open(pp, 'wb').write(zf.read(pdfs[0]))
            r = subprocess.run(['pdftoppm', '-r', '12', '-png', pp, os.path.join(d, 'pdfseite')], capture_output=True, text=True)
            seiten = sorted(f for f in os.listdir(d) if f.startswith('pdfseite'))
            erg['pdf'] = {'ok': r.returncode == 0, 'seiten': len(seiten), 'cutcontour': b'CutContour' in zf.read(pdfs[0]), 'stderr': r.stderr[-200:]}
        zf.extract('Uebersicht.jpg', d) if 'Uebersicht.jpg' in namen else None
    pdfs = [f for f in b['dateien'] if f.endswith('.pdf')]
    if pdfs and 'pdf' not in erg:
        r = subprocess.run(['pdftoppm', '-r', '12', '-png', os.path.join(d, pdfs[0]), os.path.join(d, 'pdfseite')], capture_output=True, text=True)
        erg['pdf'] = {'ok': r.returncode == 0, 'seiten': len([f for f in os.listdir(d) if f.startswith('pdfseite')])}
    if reihen:
        W = sum(s.width for s, _ in reihen) + 12 * len(reihen); c = Image.new('RGB', (W, 2 * 260 + 40), (40, 40, 40)); x = 0
        dr = ImageDraw.Draw(c); dr.text((4, 2), f'{fall}: oben Soll, unten Ergebnis (magenta = Schnittlinie)', fill=(255, 255, 255))
        for s2, i2 in reihen: c.paste(s2, (x, 16)); c.paste(i2, (x, 16 + 270)); x += s2.width + 12
        c.save(os.path.join(d, 'kontrolle_soll_ist.jpg'), quality=88)
    json.dump(erg, open(os.path.join(d, 'pruefung.json'), 'w'), indent=2)
    return erg

if __name__ == '__main__':
    faelle = sorted(f for f in os.listdir(OUT) if os.path.isfile(os.path.join(OUT, f, 'bericht.json')) and (len(sys.argv) < 2 or sys.argv[1] in f))
    zeilen = ['| Fall | Modul | KI-Aufrufe | Vorderteil MAE / Fehl% / Grau% | Rueckenteil | Aermel L | Aermel R | Kragen Grau% | ZIP | PDF |', '|' + '---|' * 10]
    for f in faelle:
        e = pruefe(f); t = e['teile']
        cell = lambda k: (f"{t[k]['mae']} / {t[k]['fehlpixel_pct']} / {t[k]['grau_pct']}" if t.get(k, {}).get('vorhanden') else 'fehlt')
        zeilen.append(f"| {f} | {e['modul']} | {e['ki_aufrufe']} | {cell('front')} | {cell('back')} | {cell('sleeveL')} | {cell('sleeveR')} | {t.get('bg', {}).get('grau_pct', '-')} | {('%d Dateien, ok' % e['zip']['dateien']) if e.get('zip', {}).get('test') else '-'} | {('%d S.' % e['pdf']['seiten'] + (', CutContour' if e['pdf'].get('cutcontour') else '')) if e.get('pdf', {}).get('ok') else '-'} |")
        print(zeilen[-1])
    open(os.path.join(OUT, 'UEBERSICHT.md'), 'w').write('# Testergebnisse Druckvorlagen\n\nMAE = mittlere Farbabweichung zum Soll (0-255) innerhalb der Schnittlinie (ohne 1 cm Naht); Fehl% = Anteil Pixel mit Abweichung > 60; Grau% = neutral graue Stellen, die im Soll nicht grau sind.\n\n' + '\n'.join(zeilen) + '\n')
