/** Чистые формулы калькуляторов. Проценты передаются долями: 1% = 0.01. */

export function cushion(monthlyExpenses: number, months: number, saved: number, monthlySaving: number) {
  const target = monthlyExpenses * months;
  const missing = Math.max(0, target - saved);
  // null: взноса нет, поэтому срок назвать нельзя.
  const monthsLeft = missing === 0 ? 0 : monthlySaving > 0 ? Math.ceil(missing / monthlySaving) : null;
  return { target, missing, monthsLeft };
}

export function goalContribution(goal: number, saved: number, months: number, annualRate: number) {
  const rate = annualRate / 12;
  const growth = (1 + rate) ** months;
  const missing = Math.max(0, goal - saved * growth);
  const annuity = rate === 0 ? months : (growth - 1) / rate;
  const contribution = missing / annuity;
  const paid = contribution * months;
  return { contribution, paid, interest: contribution > 0 ? goal - saved - paid : saved * (growth - 1) };
}

export function realReturn(nominal: number, inflation: number): number {
  return (1 + nominal) / (1 + inflation) - 1;
}

export function monthlyFees(deals: number, amount: number, feePerSide: number, spread: number, deposit: number) {
  const fees = deals * amount * feePerSide * 2;
  const spreadCost = deals * amount * spread;
  const total = fees + spreadCost;
  return { fees, spreadCost, total, shareOfDeposit: total / deposit };
}

export function positionSize(account: number, risk: number, entry: number, stop: number) {
  const riskMoney = account * risk;
  const distance = Math.abs(entry - stop);
  const units = riskMoney / distance;
  const value = units * entry;
  return { riskMoney, distance, units, value, shareOfAccount: value / account };
}

export function leverageLoss(own: number, leverage: number, adverseMove: number) {
  const position = own * leverage;
  const loss = position * adverseMove;
  return { position, loss, shareOfOwn: loss / own, wipeoutMove: 1 / leverage, lossWithoutLeverage: own * adverseMove };
}
