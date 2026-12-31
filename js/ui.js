import { fmt, parseMasked } from './money.js';

export const $ = (sel, el = document) => el.querySelector(sel);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function toast(text) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  $('#toasts').replaceChildren(el);  // um aviso por vez, sem cobrir a tela
  setTimeout(() => el.remove(), 4500);
}

/** Máscara monetária brasileira em qualquer <input data-money>. */
document.addEventListener('input', e => {
  if (!e.target.matches('input[data-money]')) return;
  e.target.value = fmt(parseMasked(e.target.value));
}, true);

// Ao tocar no campo, o valor inteiro é selecionado: o que se digita substitui, sem embaralhar os dígitos.
for (const type of ['focus', 'click']) {
  document.addEventListener(type, e => {
    if (e.target.matches?.('input[data-money]:not([readonly])')) e.target.select();
  }, true);
}

function open(html) {
  const d = document.createElement('dialog');
  d.innerHTML = html;
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}

export function confirmDialog(title, text, ok = 'Confirmar', cancel = 'Cancelar') {
  return new Promise(resolve => {
    const d = open(`<form method="dialog"><h3>${esc(title)}</h3><p>${esc(text)}</p><div class="actions">
      <button value="no" class="btn ghost">${esc(cancel)}</button><button value="yes" class="btn danger">${esc(ok)}</button></div></form>`);
    d.addEventListener('close', () => resolve(d.returnValue === 'yes'));
  });
}

export function expenseDialog({ title, categories, category, description = '', amount = 0, onSave }) {
  const d = open(`<form novalidate><h3>${esc(title)}</h3>
    <label>Categoria<select name="category">${categories.map(c => `<option value="${c.key}" ${c.key === category ? 'selected' : ''}>${c.label}</option>`).join('')}</select></label>
    <label>Descrição<input name="description" maxlength="120" value="${esc(description)}" placeholder="Ex.: Energia" autocomplete="off"></label>
    <label>Valor<input name="amount" data-money inputmode="numeric" value="${fmt(amount)}"></label>
    <p class="form-error" role="alert"></p>
    <div class="actions"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button class="btn primary">Salvar</button></div></form>`);
  const f = d.querySelector('form');
  f.querySelector('[data-cancel]').onclick = () => d.close();
  f.onsubmit = e => {
    e.preventDefault();
    const data = { category: f.category.value, description: f.description.value.trim(), amount: parseMasked(f.amount.value) };
    const error = !data.description ? 'Digite a descrição.' : data.amount <= 0 ? 'Informe um valor maior que zero.' : '';
    if (error) { f.querySelector('.form-error').textContent = error; return; }
    onSave(data);
    d.close();
  };
  f.description.focus();
}
