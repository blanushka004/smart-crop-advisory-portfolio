export function estimateHarvestSale(
  quantity?: number,
  price?: number,
  sellingCosts?: number,
  investmentMin?: number,
  investmentMax?: number,
) {
  const addSellingCosts = (investment?: number) =>
    investment !== undefined && sellingCosts !== undefined && Number.isFinite(investment + sellingCosts)
      ? investment + sellingCosts : undefined;
  const costMin = addSellingCosts(investmentMin);
  const costMax = addSellingCosts(investmentMax);
  const gross = quantity !== undefined && price !== undefined && Number.isFinite(quantity * price)
    ? quantity * price : undefined;
  const balance = (cost?: number) =>
    gross !== undefined && cost !== undefined ? gross - cost : undefined;
  const minimumPrice = (cost?: number) => {
    if (!quantity || cost === undefined) return undefined;
    const rate = cost / quantity;
    if (!Number.isFinite(rate)) return undefined;
    const wholeRupees = Math.ceil(rate);
    return Number.isSafeInteger(wholeRupees) ? wholeRupees : undefined;
  };
  return {
    totalYieldMin: quantity,
    totalYieldMax: quantity,
    totalCostMin: costMin,
    totalCostMax: costMax,
    revenueMin: gross,
    revenueMax: gross,
    profitMin: balance(costMax),
    profitMax: balance(costMin),
    breakEvenPriceMin: minimumPrice(costMin),
    breakEvenPriceMax: minimumPrice(costMax),
  };
}
