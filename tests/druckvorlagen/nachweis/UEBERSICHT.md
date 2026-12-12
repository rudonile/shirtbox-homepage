# Testergebnisse Druckvorlagen

MAE = mittlere Farbabweichung zum Soll (0-255) innerhalb der Schnittlinie (ohne 1 cm Naht); Fehl% = Anteil Pixel mit Abweichung > 60; Grau% = neutral graue Stellen, die im Soll nicht grau sind.

| Fall | Modul | KI-Aufrufe | Vorderteil MAE / Fehl% / Grau% | Rueckenteil | Aermel L | Aermel R | Kragen Grau% | ZIP | PDF |
|---|---|---|---|---|---|---|---|---|---|
| polo-elefant | r18 | 1 | 19.2 / 6.11 / 0.21 | 19.7 / 6.41 / 0.18 | 27.8 / 10.63 / 0.23 | 28.8 / 11.67 / 0.22 | 0.37 | 15 Dateien, ok | 2 S., CutContour |
| polo-elefant-ki-abweichung | r18 | 1 | 21.3 / 7.84 / 0.19 | 21.3 / 7.63 / 0.13 | 29.3 / 12.47 / 0.18 | 30.0 / 13.37 / 0.22 | 0.19 | 15 Dateien, ok | 2 S., CutContour |
| reparatur-polo-elefant-altes-design | None | 1 | fehlt | fehlt | fehlt | fehlt | - | 15 Dateien, ok | 2 S., CutContour |
| tshirt-elefant | r18 | 1 | 18.2 / 5.06 / 0.23 | 19.8 / 6.45 / 0.17 | 27.7 / 10.71 / 0.22 | 29.0 / 11.86 / 0.21 | 0.17 | 13 Dateien, ok | 2 S., CutContour |
| vorher-polo-elefant | None | 1 | fehlt | fehlt | fehlt | fehlt | - | - | 2 S. |
