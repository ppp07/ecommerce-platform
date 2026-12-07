/**
 * Money is stored as integer paise (₹1 = 100 paise) to avoid float errors.
 * Display uses the Indian digit-grouping system (₹1,24,999).
 */
const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export function formatINR(paise: number): string {
  return inr.format(paise / 100);
}

export const rupees = (amount: number): number => Math.round(amount * 100);
