export const lengthUnits = {
  µm: 0.001,
  mm: 1,
  cm: 10,
  m: 1000,
  mil: 0.0254,
  in: 25.4,
  ft: 304.8,
  yd: 914.4,
} as const;
export type LengthUnit = keyof typeof lengthUnits;
export const isLengthUnit = (unit: string): unit is LengthUnit =>
  Object.hasOwn(lengthUnits, unit);
export const fromMillimetres = (millimetres: number, unit: LengthUnit) =>
  millimetres / lengthUnits[unit];
export const toMillimetres = (value: number, unit: LengthUnit) =>
  value * lengthUnits[unit];

export function replaceDimension(
  dimensionsMm: readonly number[],
  index: number,
  shownValue: number,
  unit: LengthUnit,
  linked: boolean,
) {
  const edited = toMillimetres(shownValue, unit);
  return dimensionsMm.map((base, axis) =>
    axis === index
      ? edited
      : linked
        ? base * (edited / dimensionsMm[index])
        : base,
  );
}
