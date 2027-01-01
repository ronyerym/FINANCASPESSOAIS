import { fmt, fmtPct, parseMasked } from './money.js';
import { CATEGORIES } from './calculations.js';
import { MONTHS } from './transfers.js';
import { monthAnalysis } from './finance.js';
import { $, esc, confirmDialog, expenseDialog, toast } from './ui.js';
import * as sync from './sync.js';

const INCOME = [['salary', 'Salário'], ['dividends', 'Dividendos'], ['extra', 'Extra']];
let current = null;  // mês exibido (objeto calculado)

export function buildMonth(root, month) {
  root.innerHTML = `
    <h1>${MONTHS[month - 1]} de 2027</h1>
    <section class="card result" id="result" aria-live="polite"></section>
    <section class="card income"><h2>Receitas do mês <small>quanto recebi</small></h2>
      <div class="income-grid">
        ${INCOME.map(([f, l], i) => `<label><span><b>${i + 1}</b> ${l}</span><input data-money data-income="${f}" inputmode="numeric" value="${fmt(0)}"></label>`).join('')}
        <label><span><b>4</b> Saldo <em>automático</em></span><input id="carry" readonly tabindex="-1"><small id="carry-origin"></small></label>
      </div>
      <div class="total pos"><span>Total geral de receitas</span><strong id="income-total"></strong></div>
    </section>
    <div class="month-grid">
      <section><h2>Despesas do mês <small>quanto gastei</small></h2><div id="expenses"></div></section>
      <aside><section class="card" id="distribution"></section><section class="card" id="top"></section></aside>
    </div>
    <section class="card report" id="report"></section>`;

  const timers = {};
  const save = input => {
    clearTimeout(timers[input.dataset.income]);
    const cents = parseMasked(input.value);
    if (current && cents !== current[input.dataset.income]) sync.setIncome(current.id, input.dataset.income, cents);
  };
  root.querySelectorAll('[data-income]').forEach(input => {
    input.addEventListener('input', () => {
      clearTimeout(timers[input.dataset.income]);
      timers[input.dataset.income] = setTimeout(() => save(input), 700);
    });
    input.addEventListener('change', () => save(input));
  });

  root.onchange = e => {
    const box = e.target.closest('[data-check]');
    if (box) sync.setCompleted(box.dataset.check, box.checked);
  };

  root.onclick = async e => {
    const btn = e.target.closest('[data-action]');
    if (!btn || !current) return;
    const { action, id, category } = btn.dataset;
    const item = current.items.find(x => x.id === id);
    if (action === 'add') {
      const monthId = current.id;
      expenseDialog({ title: 'Adicionar despesa', categories: CATEGORIES, category,
        onSave: d => { sync.addExpense({ monthId, ...d }); toast('Despesa adicionada.'); } });
    } else if (action === 'edit' && item) {
      expenseDialog({ title: 'Editar despesa', categories: CATEGORIES, ...item,
        onSave: d => { sync.editExpense(id, d); toast('Despesa atualizada.'); } });
    } else if (action === 'copy' && item) {
      sync.addExpense({ monthId: current.id, category: item.category, description: item.description, amount: item.amount });
      toast('Lançamento duplicado.');
    } else if (action === 'delete' && item) {
      if (await confirmDialog('Excluir lançamento?', `${item.description} — ${fmt(item.amount)}`, 'Excluir')) {
        sync.deleteExpense(id); toast('Lançamento excluído.');
      }
    }
  };
}

const row = (e, max) => `<li class="${e.isCarryover ? 'auto' : e.completed ? 'done' : ''}">
  ${e.isCarryover ? '' : `<label class="check"><input type="checkbox" data-check="${e.id}" ${e.completed ? 'checked' : ''} aria-label="Concluído: ${esc(e.description)}"></label>`}
  <div class="desc"><span>${esc(e.description)}</span>
    ${e.isCarryover ? '<em class="tag">transferência automática</em>' : ''}${e.amount === max ? '<em class="tag big">maior gasto</em>' : ''}${e.pending ? '<em class="tag">a enviar</em>' : ''}</div>
  <strong>${fmt(e.amount)}</strong>
  ${e.isCarryover ? '' : `<div class="row-actions">
    <button data-action="edit" data-id="${e.id}" aria-label="Editar ${esc(e.description)}">✏️</button>
    <button data-action="copy" data-id="${e.id}" aria-label="Duplicar ${esc(e.description)}">⧉</button>
    <button data-action="delete" data-id="${e.id}" aria-label="Excluir ${esc(e.description)}">🗑️</button></div>`}
</li>`;

export const bar = (usage, status, label) => `<div class="bar ${status}" role="progressbar" aria-label="${label}" aria-valuenow="${Math.round(Math.min(usage, 999))}" aria-valuemin="0" aria-valuemax="100"><i style="width:${Math.min(usage, 100)}%"></i></div>`;

function leisurePanel(m, count) {
  const r = m.budget.rows[3];
  if (!m.budget.hasSalary) return '<p class="hint">Informe o salário para calcular o limite de lazer.</p>';
  return `<div class="leisure ${r.status.key}">
    <dl><div><dt>Limite</dt><dd>${fmt(r.limit)}</dd></div><div><dt>Gasto</dt><dd>${fmt(r.spent)}</dd></div>
    <div><dt>Disponível</dt><dd class="${r.remaining < 0 ? 'neg' : ''}">${fmt(r.remaining)}</dd></div>
    <div><dt>Consumido</dt><dd>${Number.isFinite(r.usage) ? fmtPct(r.usage) : 'acima'}</dd></div>
    <div><dt>Lançamentos</dt><dd>${count}</dd></div></dl>
    ${bar(r.usage, r.status.key, 'Consumo do orçamento de lazer')}
    <p class="status-line ${r.status.key}">${r.status.label}</p>
    ${r.remaining > 0 && m.balance < r.remaining ? `<p class="hint">Atenção: o saldo do mês (${fmt(m.balance)}) é menor que o disponível para lazer.</p>` : ''}
  </div>`;
}

export function updateMonth(root, m) {
  current = m;
  root.querySelectorAll('[data-income]').forEach(i => { if (document.activeElement !== i) i.value = fmt(m[i.dataset.income]); });
  $('#carry', root).value = fmt(m.carryIn);
  $('#carry-origin', root).textContent = m.month === 1 ? 'Primeiro mês do ano'
    : m.carryIn > 0 ? `↪ Veio de ${MONTHS[m.month - 2].toLowerCase()}` : `Sem saldo positivo de ${MONTHS[m.month - 2].toLowerCase()}`;
  $('#income-total', root).textContent = fmt(m.income);

  $('#result', root).className = `card result ${m.status.key}`;
  $('#result', root).innerHTML = `<h2>Resultado financeiro do mês</h2><strong>${fmt(m.balance)}</strong><span>${m.status.label}</span>
    <div><span>Receitas ${fmt(m.income)}</span><span>Despesas ${fmt(m.spent)}</span></div>`;

  const max = Math.max(0, ...m.items.filter(e => !e.isCarryover).map(e => e.amount));
  const focused = document.activeElement?.dataset?.check;  // mantém o foco do teclado no checkbox
  $('#expenses', root).innerHTML = CATEGORIES.map(c => {
    const items = m.items.filter(e => e.category === c.key);
    const catMax = items.length > 1 ? Math.max(...items.filter(e => !e.isCarryover).map(e => e.amount), 0) : -1;
    return `<article class="card category cat-${c.key}" data-cat="${c.key}">
      <header><h3>${c.label}</h3><strong>${fmt(m.totals[c.key])}</strong></header>
      ${c.key === 'lazer' ? leisurePanel(m, items.length) : ''}
      ${items.length ? `<ul>${items.map(e => row(e, catMax)).join('')}</ul>` : '<p class="hint">Nenhum lançamento.</p>'}
      <button class="btn add" data-action="add" data-category="${c.key}">+ Adicionar despesa</button></article>`;
  }).join('') + `<div class="card total neg"><span>Total geral de despesas</span><strong>${fmt(m.spent)}</strong></div>`;

  if (focused) $(`[data-check="${focused}"]`, root)?.focus({ preventScroll: true });

  const b = m.budget;
  $('#distribution', root).innerHTML = `<h2>Análise de distribuição orçamentária</h2>
    <p class="hint">“Ajustado” é o limite calculado; “Gasto” é o que foi realmente lançado. Base: somente o salário.</p>
    ${!b.hasSalary ? '<p class="alert warn">Informe o salário para calcular os limites.</p>' : ''}
    ${b.critical ? '<p class="alert over"><b>Alerta crítico:</b> orçamento comprometido. Fixas + Meninas superam 100% do salário.</p>'
      : b.redistributed ? `<p class="alert warn">Excedente de ${fmtPct(b.excessPct)} redistribuído entre Investimentos, Outros e Lazer.</p>` : ''}
    ${b.rows.map(r => {
      const over = r.status.key === 'over';
      // investir até o limite é a meta, não um risco
      const st = r.key === 'investimentos' && !over ? 'invest' : r.status.key;
      return `<div class="dist"><header><b>${r.label}</b><span class="status-line ${st}">${over ? 'Acima' : 'Dentro'}</span></header>
      <table><tr><th></th><th>Original</th><th>Ajustado</th><th>Gasto</th></tr>
      <tr><th>%</th><td>${fmtPct(r.originalPct)}</td><td>${fmtPct(r.adjustedPct)}</td><td>${fmtPct(r.spentPct)}</td></tr>
      <tr><th>R$</th><td>${fmt(r.originalLimit)}</td><td>${fmt(r.limit)}</td><td>${fmt(r.spent)}</td></tr></table>
      ${bar(r.usage, st, `Gasto de ${r.label}`)}
      <small>Diferença (limite − gasto): <b class="${r.remaining < 0 ? 'neg' : 'pos'}">${fmt(r.remaining)}</b></small></div>`;
    }).join('')}`;

  const top = m.items.filter(e => e.category !== 'investimentos').sort((a, c) => c.amount - a.amount).slice(0, 5);
  $('#top', root).innerHTML = `<h2>Maiores gastos</h2>${top.length
    ? `<ol>${top.map(e => `<li><span>${esc(e.description)}</span><b>${fmt(e.amount)}</b></li>`).join('')}</ol>` : '<p class="hint">Nada lançado ainda.</p>'}`;

  const committed = m.income > 0 ? (m.spent * 100) / m.income : NaN;
  const lines = [
    ['Total recebido', fmt(m.income)], ['Total gasto', fmt(m.spent)], ['Total investido', fmt(m.totals.investimentos)],
    ['Despesas fixas', fmt(m.totals.fixas)], ['Com as meninas', fmt(m.totals.meninas)], ['Outros', fmt(m.totals.outros)],
    ['Lazer', fmt(m.totals.lazer)], ['Saldo final', fmt(m.balance)], ['Receita comprometida', fmtPct(committed)],
    [m.balance < 0 ? 'Percentual deficitário' : 'Percentual economizado', fmtPct(m.income > 0 ? (Math.abs(m.balance) * 100) / m.income : NaN)],
    ['Situação', m.filled ? m.status.label : 'Mês não preenchido'],
  ];
  $('#report', root).innerHTML = `<h2>Relatório analítico — ${m.name} de 2027</h2>
    <dl class="report-grid">${lines.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <h3>Previsto × realizado</h3><div class="scroll"><table><tr><th>Categoria</th><th>Previsto</th><th>Realizado</th><th>Diferença</th></tr>
    ${b.rows.map(r => `<tr><td>${r.label}</td><td>${fmt(r.limit)}</td><td>${fmt(r.spent)}</td><td class="${r.remaining < 0 ? 'neg' : 'pos'}">${fmt(r.remaining)}</td></tr>`).join('')}</table></div>
    ${monthAnalysis(m).map(t => `<p>${esc(t)}</p>`).join('')}`;
}
