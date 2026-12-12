# Browser-Test Druckvorlagen (nicht Teil der Homepage)

```
node tests/druckvorlagen/run.js          # alle Fälle (ca. 6 Min.), Ergebnisse in tests/druckvorlagen/ergebnisse/
python3 tests/druckvorlagen/compare.py   # Bewertung -> ergebnisse/UEBERSICHT.md, kontrolle_soll_ist.jpg je Fall
```
Voraussetzung: Node mit `playwright` (Chromium), Python 3 mit Pillow + numpy, `pdftoppm`.

Ablauf je Fall mit echtem `designhilfe.html` und `bestellen.html`: Modell wählen → Beschreibung → Rechte → „T-Shirt designen“ →
Vorschau (Screenshot) → „T-Shirt zur Bestellung“ (Druckteile) → `ShirtboxPrint.erstelle()` wie beim Absenden → ZIP/PDF.
Die KI wird durch einen Stub ersetzt: Er liefert ein Vorschaubild, das aus bekannten Soll-Druckteilen mit dem 3D-Modell und
derselben Beleuchtung wie die Vorlagen gerendert ist (`testdesigns.js`), optional verschoben/skaliert/unscharf/JPG
(„ki-abweichung“). Damit kann jedes Schnittteil mit dem Soll verglichen werden. **Es wird nichts bestellt oder gesendet:**
alle Anfragen ausser localhost werden blockiert.

Fälle: Polo Elefant / Zürich / Weiss+Logo / Messraster, T-Shirt Elefant / Raster, Zip Zürich / Raster, je teils mit
KI-Abweichung; „vorher-…“ = Stand 12.12.2026 (Modul fehlt, alte druckvorbereitung.js); „reparatur-…“ = Design mit
kaputtem Stand erstellt, Bestellung mit Reparatur.

`nachweis/` enthält die ausgewählten Ergebnisse (Screenshots, Druckbogen-Übersichten, Soll/Ist-Kontrollen, Prüfwerte,
ein vollständiges Druckvorlagen-ZIP und das fehlerhafte Vorher-PDF).
