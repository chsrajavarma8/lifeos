/** BMI = kg / m². Hidden (null) when age is under 18 or unknown, or inputs are unusable. */
export function bmi(weightKg: number | null, heightCm: number | null, age: number | null): number | null {
  if (age === null || age < 18) return null;
  if (weightKg === null || heightCm === null || !(weightKg > 0) || !(heightCm > 0)) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

export const BMI_FORMULA =
  'BMI = weight in kg ÷ (height in m)². It is a general screening number, not a diagnosis, and does not account for muscle, build or age. Shown only for adults (18+).';

/** WHO adult BMI bands, used only as a neutral label. */
export function bmiBand(value: number): 'below' | 'typical' | 'above' | 'high' {
  if (value < 18.5) return 'below';
  if (value < 25) return 'typical';
  if (value < 30) return 'above';
  return 'high';
}
