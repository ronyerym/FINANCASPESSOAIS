// Sincronização: cópia local + fila de alterações (idempotente) + atualização em tempo real.
import { db } from './supabase.js';
import { toCents, toDecimal } from './money.js';
import { DEFAULT_SETTINGS } from './calculations.js';

const YEAR = 2027;
let userId = null, channel = null, timers = [];
let server = { months: [], expenses: [], settings: null };
let queue = [];
let flushing = false, loading = false, reloadAgain = false;
let status = 'saving', lastSync = null, errorText = '';
let onChange = () => {}, onConflict = async () => false, onNotice = () => {};

const key = () => `cf2027:${userId}`;
const persist = () => {
  try { localStorage.setItem(key(), JSON.stringify({ server, queue, lastSync })); } catch { /* armazenamento indisponível */ }
};
const emit = () => onChange();
const setStatus = (s, msg = '') => { status = s; errorText = msg; emit(); };
export const getStatus = () => ({ status, lastSync, pending: queue.length, errorText });

const isNetworkError = e => !navigator.onLine || /fetch|network|load failed/i.test(e?.message || '');

export async function start(user, handlers) {
  userId = user.id;
  ({ onChange, onConflict, onNotice } = handlers);
  server = { months: [], expenses: [], settings: null }; queue = []; lastSync = null;
  try {
    const cache = JSON.parse(localStorage.getItem(key()) || 'null');
    if (cache) ({ server, queue, lastSync } = cache);
  } catch { /* cache inválido: ignora */ }
  emit();
  const ensure = await db.rpc('cf_ensure_account');
  if (ensure.error && !isNetworkError(ensure.error)) setStatus('error', ensure.error.message);
  await refresh();

  channel = db.channel('finance');
  for (const table of ['cf_expenses', 'cf_financial_months', 'cf_financial_settings']) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `user_id=eq.${userId}` }, debouncedRefresh);
  }
  channel.subscribe();
  window.addEventListener('online', refresh);
  window.addEventListener('offline', goOffline);
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', onVisible);
  timers = [setInterval(() => { if (!document.hidden) refresh(); }, 30000)];
}

export function stop({ clear = false } = {}) {
  if (channel) db.removeChannel(channel);
  channel = null;
  timers.forEach(clearInterval);
  window.removeEventListener('online', refresh);
  window.removeEventListener('offline', goOffline);
  window.removeEventListener('focus', refresh);
  document.removeEventListener('visibilitychange', onVisible);
  if (clear && userId) { try { localStorage.removeItem(key()); } catch { /* ignore */ } }
  userId = null; queue = []; server = { months: [], expenses: [], settings: null };
}

const onVisible = () => { if (!document.hidden) refresh(); };
const goOffline = () => setStatus('offline');
let debounce;
function debouncedRefresh() { clearTimeout(debounce); debounce = setTimeout(refresh, 250); }

async function fetchAll(table, filter) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await filter(db.from(table).select('*')).order('id').range(from, from + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

/** Envia o que está pendente e baixa o estado oficial do banco. */
export async function refresh() {
  if (!userId) return;
  if (loading) { reloadAgain = true; return; }
  loading = true;
  try {
    await flush();
    const uid = userId;
    const [months, expenses, settings] = await Promise.all([
      fetchAll('cf_financial_months', q => q.eq('year', YEAR)),
      fetchAll('cf_expenses', q => q.is('deleted_at', null)),
      fetchAll('cf_financial_settings', q => q),
    ]);
    if (uid !== userId) return;
    server = { months, expenses, settings: settings[0] || null };
    lastSync = Date.now();
    persist();
    if (status !== 'error' || !queue.length) setStatus(queue.length ? 'saving' : 'synced');
    else emit();
  } catch (e) {
    setStatus(isNetworkError(e) ? 'offline' : 'error', e.message);
  } finally {
    loading = false;
    if (reloadAgain) { reloadAgain = false; refresh(); }
  }
}

/** Estado que a tela mostra: banco + alterações ainda não confirmadas. */
export function view() {
  const months = server.months.map(m => ({
    id: m.id, month: m.month, salary: toCents(m.salary), dividends: toCents(m.dividends), extra: toCents(m.extra),
  }));
  const expenses = new Map(server.expenses.map(e => [e.id, {
    id: e.id, monthId: e.financial_month_id, category: e.category, description: e.description,
    amount: toCents(e.amount), completed: Boolean(e.completed), isCarryover: e.is_carryover, version: e.version, createdAt: e.created_at,
  }]));
  const s = server.settings;
  let settings = s ? {
    fixed: Number(s.fixed_and_family_percentage), investment: Number(s.investment_percentage),
    other: Number(s.other_percentage), leisure: Number(s.leisure_percentage),
  } : DEFAULT_SETTINGS;

  for (const op of queue) {
    if (op.type === 'income') {
      const m = months.find(x => x.id === op.id);
      if (m) for (const [f, v] of Object.entries(op.patch)) m[f] = toCents(v);
    } else if (op.type === 'settings') {
      settings = op.value;
    } else if (op.type === 'insert') {
      const r = op.row;
      expenses.set(r.id, { id: r.id, monthId: r.financial_month_id, category: r.category, description: r.description,
        amount: toCents(r.amount), completed: Boolean(r.completed), createdAt: op.createdAt, pending: true });
    } else if (op.type === 'check') {
      const e = expenses.get(op.id);
      if (e) e.completed = op.completed;
    } else if (op.type === 'update') {
      const e = expenses.get(op.id);
      if (!e) continue;
      if (op.patch.deleted_at) { expenses.delete(op.id); continue; }
      Object.assign(e, { pending: true, ...op.patch });
      if ('amount' in op.patch) e.amount = toCents(op.patch.amount);
    }
  }
  const list = [...expenses.values()].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  return { months, expenses: list, settings, ready: server.months.length === 12 };
}

function push(op) {
  queue.push(op);
  persist();
  setStatus(navigator.onLine ? 'saving' : 'offline');
  refresh();
}

export function setIncome(monthId, field, cents) {
  const patch = { [field]: toDecimal(cents) };
  const last = queue.at(-1);
  if (last?.type === 'income' && last.id === monthId && !last.sending) {
    Object.assign(last.patch, patch); persist(); refresh(); emit();
  } else push({ type: 'income', id: monthId, patch });
}

export function addExpense({ monthId, category, description, amount }) {
  push({
    type: 'insert', createdAt: new Date().toISOString(),
    row: { id: crypto.randomUUID(), user_id: userId, financial_month_id: monthId, category, description, amount: toDecimal(amount) },
  });
}

function updateRow(id, patch) {
  const insert = queue.find(o => o.type === 'insert' && o.row.id === id && !o.sending);
  if (insert) {
    if (patch.deleted_at) queue = queue.filter(o => o !== insert);
    else Object.assign(insert.row, patch);
    persist(); emit(); refresh();
    return;
  }
  const version = server.expenses.find(e => e.id === id)?.version ?? 1;
  push({ type: 'update', id, patch, version });
}
export const editExpense = (id, { description, amount, category }) =>
  updateRow(id, { description, amount: toDecimal(amount), category });
export const deleteExpense = id => updateRow(id, { deleted_at: new Date().toISOString() });
/** Marca/desmarca "concluído": grava só essa coluna, sem mexer em valores. */
export function setCompleted(id, completed) {
  const waiting = queue.find(o => !o.sending && ((o.type === 'insert' && o.row.id === id) || (o.type === 'check' && o.id === id)));
  if (!waiting) return push({ type: 'check', id, completed });
  if (waiting.type === 'insert') waiting.row.completed = completed;
  else waiting.completed = completed;
  persist(); emit(); refresh();
}
export const saveSettings = value => push({ type: 'settings', value });

async function send(op) {
  if (op.type === 'insert') {
    // id gerado no aparelho + "ignorar duplicados": reenviar nunca cria um segundo lançamento
    return db.from('cf_expenses').upsert(op.row, { onConflict: 'id', ignoreDuplicates: true });
  }
  if (op.type === 'check') return db.from('cf_expenses').update({ completed: op.completed }).eq('id', op.id);
  if (op.type === 'income') return db.from('cf_financial_months').update(op.patch).eq('id', op.id);
  if (op.type === 'settings') {
    const v = op.value;
    return db.from('cf_financial_settings').update({
      fixed_and_family_percentage: v.fixed, investment_percentage: v.investment,
      other_percentage: v.other, leisure_percentage: v.leisure,
    }).eq('user_id', userId);
  }
  const res = await db.from('cf_expenses').update(op.patch).eq('id', op.id).eq('version', op.version).select('version');
  if (res.error) return res;
  if (res.data.length) { bumpQueued(op, res.data[0].version); return res; }

  // Nada atualizado: outro aparelho mexeu neste lançamento.
  const cur = await db.from('cf_expenses').select('*').eq('id', op.id).maybeSingle();
  if (cur.error) return cur;
  const row = cur.data;
  const same = row && (op.patch.deleted_at ? row.deleted_at
    : !row.deleted_at && row.description === op.patch.description && row.category === op.patch.category
      && toCents(row.amount) === toCents(op.patch.amount));
  if (same) { bumpQueued(op, row.version); return cur; }  // já tinha sido gravado
  if (!row || row.deleted_at) { onNotice('Um lançamento que você alterou já tinha sido excluído em outro aparelho.'); return cur; }
  if (await onConflict(op, row)) { op.version = row.version; return send(op); }
  return cur;
}
const bumpQueued = (done, version) => queue.forEach(o => { if (o !== done && o.type === 'update' && o.id === done.id) o.version = version; });

async function flush() {
  if (flushing) return;
  flushing = true;
  try {
    while (queue.length && userId) {
      const op = queue[0];
      op.sending = true;
      setStatus('saving');
      let res;
      try { res = await send(op); } finally { op.sending = false; }
      if (res.error) {
        // erro definitivo de validação: descarta para não travar a fila
        if (/^(22|23)/.test(res.error.code || '')) { queue.shift(); persist(); onNotice('Uma alteração foi recusada pelo banco: ' + res.error.message); continue; }
        throw res.error;
      }
      applyLocally(op);
      queue.shift();
      persist();
    }
  } finally {
    flushing = false;
  }
}

/** Mantém o valor na tela até o próximo download confirmar. */
function applyLocally(op) {
  if (op.type === 'income') Object.assign(server.months.find(m => m.id === op.id) || {}, op.patch);
  if (op.type === 'insert' && !server.expenses.some(e => e.id === op.row.id)) {
    server.expenses.push({ ...op.row, version: 1, is_carryover: false, created_at: op.createdAt });
  }
  if (op.type === 'check') Object.assign(server.expenses.find(e => e.id === op.id) || {}, { completed: op.completed });
  if (op.type === 'update') {
    if (op.patch.deleted_at) server.expenses = server.expenses.filter(e => e.id !== op.id);
    else Object.assign(server.expenses.find(e => e.id === op.id) || {}, op.patch);
  }
  if (op.type === 'settings') {
    const v = op.value;
    server.settings = { ...server.settings, fixed_and_family_percentage: v.fixed, investment_percentage: v.investment, other_percentage: v.other, leisure_percentage: v.leisure };
  }
}
