// All money is stored as integer agorot (1 ILS = 100). Never use floats for amounts.
export function formatMoney(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}₪${Math.floor(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
}

/** "12.5" -> 1250. Returns null for anything that is not a valid amount (max 2 decimals). */
export function parseMoneyToCents(input: string): number | null {
  const s = input.trim().replace(",", ".");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

export const centsToInput = (cents: number) => (cents / 100).toFixed(2);
