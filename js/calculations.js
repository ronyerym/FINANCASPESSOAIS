// Regras financeiras puras (sem tela e sem banco). Valores em centavos.
export const CATEGORIES = [
  { key: 'fixas', label: 'Despesas Fixas' },
  { key: 'meninas', label: 'Despesas com as Meninas' },
  { key: 'investimentos', label: 'Investimentos' },
  { key: 'outros', label: 'Outros' },
  { key: 'lazer', label: 'Lazer' },
];
export const DEFAULT_SETTINGS = { fixed: 50, investment: 25, other: 12.5, leisure: 12.5 };

export const sum = list => list.reduce((a, b) => a + b, 0);

export function categoryTotals(expenses) {
  const totals = Object.fromEntries(CATEGORIES.map(c => [c.key, 0]));
  for (const e of expenses) if (!e.deleted) totals[e.category] += e.amount;
  return totals;
}

/** Divide `total` centavos proporcionalmente aos pesos, sem perder nenhum centavo. */
export function splitProportionally(total, weights) {
  const w = sum(weights);
  if (w <= 0) return weights.map(() => 0);
  const raw = weights.map(p => (total * p) / w);
  const out = raw.map(Math.floor);
  let rest = total - sum(out);
  raw.map((r, i) => [r - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1])
    .forEach(([, i]) => { if (rest > 0 && weights[i] > 0) { out[i]++; rest--; } });
  return out;
}

export const situation = (spent, limit) => {
  if (spent === 0) return { key: 'ok', label: 'Controlado' };
  const p = limit > 0 ? (spent * 100) / limit : Infinity;
  if (p > 100) return { key: 'over', label: 'Orçamento ultrapassado' };
  if (p > 90) return { key: 'near', label: 'Próximo do limite' };
  if (p > 70) return { key: 'warn', label: 'Atenção' };
  return { key: 'ok', label: 'Controlado' };
};

/**
 * Distribuição percentual. A base é SOMENTE o salário.
 * Se Fixas + Meninas passar do limite, o excedente sai de Investimentos, Outros e Lazer
 * na proporção original entre eles (2:1:1 com os percentuais padrão).
 */
export function budget(salary, totals, settings = DEFAULT_SETTINGS) {
  const committed = totals.fixas + totals.meninas;
  const weights = [settings.investment, settings.other, settings.leisure];
  const baseFixed = Math.round((salary * settings.fixed) / 100);
  const originalRest = splitProportionally(salary - baseFixed, weights);
  const adjustedFixed = Math.max(baseFixed, Math.min(committed, salary));
  const adjustedRest = splitProportionally(salary - adjustedFixed, weights);
  const pct = v => (salary > 0 ? (v * 100) / salary : 0);

  const rows = [
    ['fixasMeninas', 'Fixas + Meninas', settings.fixed, baseFixed, adjustedFixed, committed],
    ['investimentos', 'Investimentos', settings.investment, originalRest[0], adjustedRest[0], totals.investimentos],
    ['outros', 'Outros', settings.other, originalRest[1], adjustedRest[1], totals.outros],
    ['lazer', 'Lazer', settings.leisure, originalRest[2], adjustedRest[2], totals.lazer],
  ].map(([key, label, originalPct, originalLimit, limit, spent]) => ({
    key, label, originalPct, originalLimit, limit, spent,
    adjustedPct: salary > 0 ? pct(limit) : originalPct,
    spentPct: salary > 0 ? pct(spent) : NaN,
    remaining: limit - spent,
    usage: limit > 0 ? (spent * 100) / limit : (spent > 0 ? Infinity : 0),
    status: situation(spent, limit),
  }));

  return {
    rows,
    hasSalary: salary > 0,
    redistributed: salary > 0 && committed > baseFixed,
    excessPct: salary > 0 ? Math.max(0, pct(committed) - settings.fixed) : 0,
    critical: salary > 0 && committed > salary,
  };
}

export const resultStatus = balance =>
  balance > 0 ? { key: 'pos', label: 'Saldo positivo' }
  : balance < 0 ? { key: 'neg', label: 'Saldo negativo' }
  : { key: 'zero', label: 'Equilíbrio financeiro' };
