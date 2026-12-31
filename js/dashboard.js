import { fmt, fmtPct } from './money.js';
import { CATEGORIES } from './calculations.js';
import { annualAnalysis } from './finance.js';
import { annualSummary } from './transfers.js';
import { bar } from './month.js';
import { esc } from './ui.js';

const COLORS = { green: '#15803d', red: '#dc2626', blue: '#2563eb', purple: '#7c3aed', orange: '#ea580c', gray: '#6b7280', teal: '#0d9488', pink: '#db2777' };
let charts = [];

function chart(id, type, labels, datasets, { money = true, ...extra } = {}) {
  const canvas = document.getElementById(id);
  if (!canvas || !window.Chart) { if (canvas) canvas.replaceWith('Gráfico indisponível sem conexão.'); return; }
  const show = v => (money ? fmt(Math.round(v * 100)) : fmtPct(v));
  charts.push(new window.Chart(canvas, {
    type,
    data: { labels, datasets },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      plugins: {
        legend: { display: type === 'doughnut' || datasets.length > 1, position: 'bottom' },
        tooltip: { callbacks: { label: c => `${c.dataset.label || c.label}: ${show(c.raw)}` } },
      },
      ...(type === 'doughnut' ? {} : { scales: { y: { ticks: { callback: v => (money ? 'R$ ' + Intl.NumberFormat('pt-BR', { notation: 'compact' }).format(v) : v + '%') } } } }),
      ...extra,
    },
  }));
}
export function destroyCharts() { charts.forEach(c => c.destroy()); charts = []; }

const kpi = (label, value, tone) => `<div class="card kpi ${tone}"><span>${label}</span><strong>${value}</strong></div>`;
const box = (id, title) => `<section class="card"><h2>${title}</h2><div class="chart"><canvas id="${id}" aria-label="${title}" role="img"></canvas></div></section>`;

export function renderDashboard(root, year) {
  destroyCharts();
  const s = annualSummary(year);
  root.innerHTML = `<h1>Dashboard Geral 2027</h1>
    <div class="kpis">
      ${kpi('Recebido no ano', fmt(s.received), 'green')}${kpi('Gasto no ano', fmt(s.spent), 'red')}
      ${kpi('Saldo acumulado', fmt(s.balance), s.balance > 0 ? 'green' : s.balance < 0 ? 'red' : 'gray')}
      ${kpi('Investido', fmt(s.totals.investimentos), 'purple')}${kpi('Despesas fixas', fmt(s.totals.fixas), 'blue')}
      ${kpi('Com as meninas', fmt(s.totals.meninas), 'blue')}${kpi('Outros', fmt(s.totals.outros), 'gray')}
      ${kpi('Lazer', fmt(s.totals.lazer), 'orange')}${kpi('Média de receitas/mês', fmt(s.avgReceived), 'green')}
      ${kpi('Média de despesas/mês', fmt(s.avgSpent), 'red')}
    </div>
    <p class="hint">Totais anuais contam só o que foi digitado: saldos transportados entre meses não são somados de novo. Médias consideram os meses preenchidos.</p>
    <div class="charts">${box('c1', 'Evolução das receitas')}${box('c2', 'Evolução das despesas')}${box('c3', 'Evolução do saldo')}
      ${box('c4', 'Despesas por categoria')}${box('c5', 'Investimentos mensais')}${box('c6', 'Orçamento consumido (%)')}</div>
    <section class="card"><h2>Acompanhamento mensal</h2><div class="scroll"><table>
      <tr><th>Mês</th><th>Receitas</th><th>Despesas</th><th>Investimentos</th><th>Resultado</th></tr>
      ${year.map(m => `<tr><td><a href="#/mes/${m.month}">${m.name}</a></td><td>${fmt(m.income)}</td><td>${fmt(m.spent)}</td><td>${fmt(m.totals.investimentos)}</td><td class="${m.balance < 0 ? 'neg' : m.balance > 0 ? 'pos' : ''}">${fmt(m.balance)}</td></tr>`).join('')}
    </table></div><p class="hint">Cada linha inclui o saldo ou déficit recebido do mês anterior.</p></section>`;

  const labels = year.map(m => m.name.slice(0, 3));
  const v = f => year.map(m => f(m) / 100);
  chart('c1', 'bar', labels, [{ label: 'Receitas', data: v(m => m.income), backgroundColor: COLORS.green }]);
  chart('c2', 'bar', labels, [{ label: 'Despesas', data: v(m => m.spent), backgroundColor: COLORS.red }]);
  chart('c3', 'line', labels, [{ label: 'Saldo', data: year.map(m => (m.filled || m.carryIn || m.deficit ? m.balance / 100 : null)), borderColor: COLORS.blue, backgroundColor: COLORS.blue, tension: .25 }]);
  chart('c4', 'doughnut', CATEGORIES.map(c => c.label), [{ data: CATEGORIES.map(c => s.totals[c.key] / 100), backgroundColor: [COLORS.blue, COLORS.pink, COLORS.purple, COLORS.gray, COLORS.orange] }]);
  chart('c5', 'bar', labels, [{ label: 'Investimentos', data: v(m => m.totals.investimentos), backgroundColor: COLORS.purple }]);
  chart('c6', 'bar', s.budgets.map(b => b.label), [{ label: 'Consumido', data: s.budgets.map(b => Math.round(b.usage * 10) / 10),
    backgroundColor: s.budgets.map(b => (b.usage > 100 ? COLORS.red : b.key === 'investimentos' ? COLORS.purple : b.usage > 70 ? COLORS.orange : COLORS.blue)) }], { money: false });
}

export function renderAnalysis(root, year) {
  destroyCharts();
  const s = annualSummary(year);
  const top = year.flatMap(m => m.items.filter(e => !e.isCarryover && e.category !== 'investimentos').map(e => ({ ...e, month: m.name })))
    .sort((a, b) => b.amount - a.amount).slice(0, 10);
  root.innerHTML = `<h1>Análise Financeira Anual</h1>
    <section class="card report">${annualAnalysis(year, s).map(t => `<p>${esc(t)}</p>`).join('')}</section>
    <section class="card"><h2>Orçamento previsto × realizado</h2><p class="hint">Soma dos meses preenchidos, sem os déficits transportados.</p>
      ${s.budgets.map(b => `<div class="dist"><header><b>${b.label}</b><span>${fmt(b.spent)} de ${fmt(b.limit)}</span></header>
      ${bar(b.usage || (b.spent ? 101 : 0), b.usage > 100 || (!b.limit && b.spent) ? 'over' : b.key === 'investimentos' ? 'invest' : b.usage > 70 ? 'warn' : 'ok', b.label)}</div>`).join('')}</section>
    <section class="card"><h2>Maiores gastos do ano</h2>${top.length
      ? `<ol>${top.map(e => `<li><span>${esc(e.description)} <small>${e.month}</small></span><b>${fmt(e.amount)}</b></li>`).join('')}</ol>` : '<p class="hint">Nada lançado ainda.</p>'}</section>
    <section class="card"><h2>Mês a mês</h2><div class="scroll"><table><tr><th>Mês</th><th>Receita nova</th><th>Saídas</th><th>Economia</th><th>Situação</th></tr>
      ${year.filter(m => m.filled).map(m => `<tr><td>${m.name}</td><td>${fmt(m.newIncome)}</td><td>${fmt(m.manualSpent)}</td><td>${m.newIncome ? fmtPct(((m.newIncome - m.manualSpent) * 100) / m.newIncome) : '—'}</td><td>${m.status.label}</td></tr>`).join('')}
    </table></div></section>`;
}
