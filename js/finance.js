export const MONTHS = [
  "Janeiro","Fevereiro","Março","Abril","Maio","Junho",
  "Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"
];
export const CATEGORIES = [
  { key:"fixed", label:"Despesas fixas", color:"#3867e8" },
  { key:"girls", label:"Despesas com as meninas", color:"#d17a39" },
  { key:"investment", label:"Investimentos", color:"#7856c7" },
  { key:"other", label:"Outros", color:"#8792a5" },
  { key:"leisure", label:"Lazer", color:"#16845b" }
];
export const money = value => new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(value||0));
export const num = value => Math.round((Number(value)||0)*100)/100;
export const monthKey = month => `${2027}-${String(month).padStart(2,"0")}`;

export function calculateBudget(salary, fixedSpent, girlsSpent) {
  const s = Math.max(0, Number(salary)||0);
  const fixedCombined = Math.max(0, Number(fixedSpent)||0) + Math.max(0, Number(girlsSpent)||0);
  const combinedPct = s > 0 ? fixedCombined / s * 100 : 0;
  const excess = Math.max(0, combinedPct - 50);
  const scale = Math.max(0, (50 - excess) / 50);
  const fixedPct = s > 0 ? Math.min(combinedPct, 100) : 0;
  const investmentPct = s > 0 ? 25 * scale : 0;
  const otherPct = s > 0 ? 12.5 * scale : 0;
  const leisurePct = s > 0 ? 12.5 * scale : 0;
  return {
    fixedPct, investmentPct, otherPct, leisurePct,
    fixedLimit: s * .5,
    investmentLimit: s * investmentPct / 100,
    otherLimit: s * otherPct / 100,
    leisureLimit: s * leisurePct / 100,
    combinedPct, excess,
    original: { fixed:50, investment:25, other:12.5, leisure:12.5 },
    adjusted: { fixed:fixedPct, investment:investmentPct, other:otherPct, leisure:leisurePct }
  };
}

export function summarize(month, expenses) {
  const by = Object.fromEntries(CATEGORIES.map(c=>[c.key,0]));
  expenses.forEach(e=>{ if (by[e.category] !== undefined) by[e.category] += Number(e.amount)||0; });
  const income = num(Number(month.salary||0)+Number(month.dividends||0)+Number(month.extra||0)+Number(month.carryover_balance||0));
  const totalExpenses = num(Object.values(by).reduce((a,b)=>a+b,0));
  const balance = num(income-totalExpenses);
  const salary = Number(month.salary)||0;
  const budget = calculateBudget(salary,by.fixed,by.girls);
  const spentPct = income > 0 ? totalExpenses/income*100 : 0;
  const savedPct = income > 0 ? balance/income*100 : 0;
  return {by,income,totalExpenses,balance,budget,spentPct,savedPct};
}

export function analysisText(summary) {
  const {balance,by,budget,income,totalExpenses}=summary;
  const parts=[];
  if (income===0 && totalExpenses===0) return "Ainda não há movimentações registradas neste mês. Adicione suas receitas e despesas para gerar a análise financeira.";
  if (balance>0) parts.push(`Você encerrou o mês com saldo positivo de ${money(balance)}. Esse valor será transportado para o próximo mês.`);
  else if (balance<0) parts.push(`Você encerrou o mês com saldo negativo de ${money(Math.abs(balance))}. O déficit será lançado em Outros no mês seguinte.`);
  else parts.push("Você encerrou o mês em equilíbrio: as receitas foram iguais às despesas.");
  if (income>0) parts.push(`As despesas representam ${summary.spentPct.toFixed(1).replace(".",",")}% das receitas do mês.`);
  if (budget.combinedPct>50) parts.push(`Despesas Fixas + Meninas consumiram ${budget.combinedPct.toFixed(1).replace(".",",")}% do salário, acima do limite original de 50%. Os limites de investimentos, outros e lazer foram ajustados proporcionalmente.`);
  if (budget.combinedPct>100) parts.push("A soma de Despesas Fixas + Meninas ultrapassou 100% do salário. Os demais limites foram zerados e o orçamento exige revisão.");
  if (by.leisure>budget.leisureLimit) parts.push(`O lazer ultrapassou o limite ajustado em ${money(by.leisure-budget.leisureLimit)}.`);
  else parts.push(`Ainda há ${money(Math.max(0,budget.leisureLimit-by.leisure))} disponíveis no orçamento de lazer.`);
  return parts.join(" ");
}
