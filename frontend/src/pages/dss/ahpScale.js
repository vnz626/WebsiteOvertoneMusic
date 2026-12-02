/** Skala Saaty dan perhitungan AHP sisi klien (hanya untuk umpan balik langsung; angka resmi dihitung server). */
export const SAATY_OPTIONS = [
  { value: 1, label: "1 - Sama Penting" },
  { value: 2, label: "2 - Nilai Antara (1 & 3)" },
  { value: 3, label: "3 - Sedikit Lebih Penting" },
  { value: 4, label: "4 - Nilai Antara (3 & 5)" },
  { value: 5, label: "5 - Lebih Penting (Kuat)" },
  { value: 6, label: "6 - Nilai Antara (5 & 7)" },
  { value: 7, label: "7 - Sangat Lebih Penting" },
  { value: 8, label: "8 - Nilai Antara (7 & 9)" },
  { value: 9, label: "9 - Mutlak Lebih Penting" },
  { value: 0.5, label: "1/2 - Kebalikan 2" },
  { value: 0.3333, label: "1/3 - Kebalikan 3" },
  { value: 0.25, label: "1/4 - Kebalikan 4" },
  { value: 0.2, label: "1/5 - Kebalikan 5" },
  { value: 0.1667, label: "1/6 - Kebalikan 6" },
  { value: 0.1429, label: "1/7 - Kebalikan 7" },
  { value: 0.125, label: "1/8 - Kebalikan 8" },
  { value: 0.1111, label: "1/9 - Kebalikan 9" },
];

const RI = { 1: 0, 2: 0, 3: 0.58, 4: 0.9, 5: 1.12, 6: 1.24, 7: 1.32, 8: 1.41, 9: 1.45, 10: 1.49 };

/** Opsi skala terdekat untuk nilai tersimpan (mis. 0.333 -> 0.3333). */
export function nearestSaatyValue(v) {
  const n = Number(v);
  if (!(n > 0)) return 1;
  let best = SAATY_OPTIONS[0];
  SAATY_OPTIONS.forEach((o) => {
    if (Math.abs(Math.log(o.value / n)) < Math.abs(Math.log(best.value / n))) best = o;
  });
  return best.value;
}

/** comparisons: { "C1_C2": 3, ... } (pasangan i<j). Mengembalikan bobot, lambda_max, CI, CR. */
export function computeAhpClient(comparisons, codes) {
  const n = codes.length;
  const m = codes.map((a, i) =>
    codes.map((b, j) => {
      if (i === j) return 1;
      if (i < j) return Number(comparisons[`${a}_${b}`]) || 1;
      return 1 / (Number(comparisons[`${b}_${a}`]) || 1);
    })
  );
  const colSum = codes.map((_, j) => m.reduce((s, row) => s + row[j], 0));
  const w = m.map((row) => row.reduce((s, v, j) => s + v / colSum[j], 0) / n);
  const aw = m.map((row) => row.reduce((s, v, j) => s + v * w[j], 0));
  const lambdaMax = aw.reduce((s, v, i) => s + v / w[i], 0) / n;
  const ci = n > 1 ? (lambdaMax - n) / (n - 1) : 0;
  const ri = RI[n] ?? 1.12;
  const cr = ri > 0 ? ci / ri : 0;
  return { weights: w, lambdaMax, ci, cr, isConsistent: cr <= 0.1 };
}
