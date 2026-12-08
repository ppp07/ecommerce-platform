/** Pure pricing rules, shared by the checkout page, the order transaction and the tests. All amounts are integer paise. */
export const FREE_SHIPPING_THRESHOLD_PAISE = 99_900; // ₹999
export const SHIPPING_PAISE = 7_900; // ₹79

export const shippingFor = (subtotalPaise: number): number => (subtotalPaise === 0 || subtotalPaise >= FREE_SHIPPING_THRESHOLD_PAISE ? 0 : SHIPPING_PAISE);

/** Prices include 18% GST: the tax portion of a GST-inclusive amount is amount × 18 / 118. */
export const gstIncluded = (totalPaise: number): number => Math.round((totalPaise * 18) / 118);

export const totals = (subtotalPaise: number) => {
  const shippingPaise = shippingFor(subtotalPaise);
  const totalPaise = subtotalPaise + shippingPaise;
  return { subtotalPaise, shippingPaise, totalPaise, taxPaise: gstIncluded(totalPaise) };
};
