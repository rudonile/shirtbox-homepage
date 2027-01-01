// Grössentabelle des Herstellers (POLO.pdf), Masse in cm.
// A = Körperlänge (ab höchstem Schulterpunkt/Halsansatz bis Saum)
// B = halbe Brustweite (flach gemessen, direkt unter dem Ärmel)
// C = Ärmellänge Raglan (ab Halsnaht bis Ärmelsaum)
// D = Ärmelöffnung (flach gemessen = halber Umfang)
//
// Die Kindertabelle enthält kein D. Dort wird D aus C geschätzt
// (Verhältnis D/C der Erwachsenentabelle, im Mittel 0.47) und als
// "geschätzt" markiert.

export const ADULT_SIZES = {
  '2XS': { A: 67, B: 47.5, C: 38, D: 17 },
  XS: { A: 69.5, B: 49, C: 38.5, D: 17.5 },
  S: { A: 72, B: 51.5, C: 39, D: 18 },
  M: { A: 74.5, B: 53, C: 39.5, D: 18.5 },
  L: { A: 77, B: 55.5, C: 40, D: 19 },
  XL: { A: 79.5, B: 58, C: 40.5, D: 19.5 },
  '2XL': { A: 82, B: 60.5, C: 41, D: 20 },
  '3XL': { A: 84.5, B: 63, C: 41.5, D: 20.5 },
  '4XL': { A: 87, B: 65.5, C: 42, D: 21 },
  '5XL': { A: 89.5, B: 68, C: 42.5, D: 21.5 },
  '6XL': { A: 92, B: 70.5, C: 43.5, D: 22 },
  '7XL': { A: 94.5, B: 73, C: 44.5, D: 22.5 },
  '8XL': { A: 97, B: 75.5, C: 45, D: 23 },
};

const KID_TABLE = {
  2: { A: 37, B: 28, C: 23 },
  4: { A: 44, B: 31, C: 25 },
  6: { A: 47, B: 33.5, C: 26 },
  8: { A: 51, B: 36, C: 27 },
  10: { A: 55, B: 38.5, C: 28 },
  12: { A: 59, B: 41, C: 29 },
  14: { A: 63, B: 43.5, C: 30 },
  16: { A: 66, B: 46, C: 31 },
};

export const KID_D_RATIO = 0.47;

export const KID_SIZES = Object.fromEntries(
  Object.entries(KID_TABLE).map(([k, v]) => [
    `Kind ${k}`,
    { ...v, D: Math.round(v.C * KID_D_RATIO * 2) / 2, estimatedD: true },
  ]),
);

export const ALL_SIZES = { ...ADULT_SIZES, ...KID_SIZES };
export const SIZE_ORDER = [...Object.keys(ADULT_SIZES), ...Object.keys(KID_SIZES)];
