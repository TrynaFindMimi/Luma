export function calculateVisitProgress(stampsCount: number, visitsRequired: number) {
  if (!Number.isSafeInteger(stampsCount) || stampsCount < 0) throw new Error("Los sellos deben ser un entero no negativo.");
  if (![5, 10].includes(visitsRequired)) throw new Error("La recompensa se configura para 5 o 10 visitas.");
  const total = stampsCount + 1;
  return {
    stampsAfter: total % visitsRequired,
    rewardsEarned: Math.floor(total / visitsRequired)
  };
}

export function calculateDiscount(purchaseAmountMinor: number, discountPercent: number) {
  if (!Number.isSafeInteger(purchaseAmountMinor) || purchaseAmountMinor < 1) {
    throw new Error("El importe de compra debe ser positivo.");
  }
  if (!Number.isFinite(discountPercent) || discountPercent <= 0 || discountPercent > 100) {
    throw new Error("El porcentaje de descuento debe estar entre 0 y 100.");
  }
  return Math.floor((purchaseAmountMinor * discountPercent) / 100);
}
