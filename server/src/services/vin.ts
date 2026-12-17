import { badRequest } from '../lib/http.js';

const TRANSLIT: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
const YEAR_CODES = 'ABCDEFGHJKLMNPRSTVWXY123456789';

export function normalizeVin(vin: string) {
  return vin.trim().toUpperCase();
}

export function isWellFormedVin(vin: string) {
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(vin);
}

/** North American check digit (position 9). */
export function vinCheckDigitValid(vin: string) {
  const sum = [...vin].reduce((acc, ch, i) => acc + (/\d/.test(ch) ? Number(ch) : TRANSLIT[ch] ?? 0) * WEIGHTS[i], 0);
  const check = sum % 11 === 10 ? 'X' : String(sum % 11);
  return vin[8] === check;
}

// World manufacturer identifiers we decode locally. A licensed VIN data provider replaces this table in production.
const WMI: Record<string, string> = { '19X': 'Honda', '2HG': 'Honda', '1HG': 'Honda', YV4: 'Volvo', YV1: 'Volvo', '3MW': 'BMW', WBA: 'BMW', '5YJ': 'Tesla', JTD: 'Toyota', '4T1': 'Toyota' };
const MODELS: Record<string, { model: string; trim: string; bodyType: string }> = {
  '19XFC2F6': { model: 'Civic', trim: 'LX Sedan', bodyType: 'Sedan' },
  YV4L12RL: { model: 'XC60', trim: 'B5 Plus', bodyType: 'SUV' },
  YV4102RK: { model: 'XC60', trim: 'B5 Momentum', bodyType: 'SUV' },
  '3MW5R1J0': { model: '330i', trim: 'Sport Line', bodyType: 'Sedan' },
};

function modelYear(code: string) {
  const idx = YEAR_CODES.indexOf(code);
  if (idx < 0) return null;
  // Cycle repeats every 30 years; prefer the most recent year not in the future.
  const thisYear = new Date().getFullYear() + 1;
  let year = 1980 + idx;
  while (year + 30 <= thisYear) year += 30;
  return year;
}

export async function decodeVin(raw: string) {
  const vin = normalizeVin(raw);
  if (!isWellFormedVin(vin)) throw badRequest('A VIN has 17 letters and numbers, and never uses I, O or Q.');
  const make = WMI[vin.slice(0, 3)] ?? null;
  const known = MODELS[vin.slice(0, 8)];
  const year = modelYear(vin[9]);
  return {
    vin,
    matched: Boolean(make && known && year),
    checkDigitValid: vinCheckDigitValid(vin),
    make,
    model: known?.model ?? null,
    trim: known?.trim ?? null,
    bodyType: known?.bodyType ?? null,
    year,
  };
}
