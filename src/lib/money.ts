/**
 * Money is stored as integer paise (₹1 = 100 paise) to avoid float errors.
 * Display uses the Indian digit-grouping system (₹1,24,999).
 */
const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const inrExact = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Whole-rupee prices stay compact (₹4,999); a price with paise is never rounded (₹4,999.50). */
export function formatINR(paise: number): string {
  return paise % 100 === 0 ? inr.format(paise / 100) : inrExact.format(paise / 100);
}

export const rupees = (amount: number): number => Math.round(amount * 100);
