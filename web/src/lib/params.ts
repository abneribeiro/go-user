// Digits only: Number alone would also take "1e3", "0x10" or " 1".
export function parseIntParam(raw: string | null | undefined, min: number, max = Number.MAX_SAFE_INTEGER): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return n >= min && n <= max ? n : null;
}
