import { db, configured } from './supabase.js';
import { fmt, fmtPct } from './money.js';
import { computeYear, MONTHS } from './transfers.js';
import { $, toast, confirmDialog } from './ui.js';
import { setupAuthForm } from './auth.js';
import { buildMonth, updateMonth } from './month.js';
import { renderDashboard, renderAnalysis, destroyCharts } from './dashboard.js';
import * as sync from './sync.js';

const main = $('#main');
let user = null, route = '', lastData = '', recovering = false;

const show = id => ['setup', 'auth', 'app'].forEach(s => { $('#' + s).hidden = s !== id; });

function buildNav() {
  $('#nav').innerHTML = `<a href="#/dashboard">📊 Dashboard 2027</a>
    ${MONTHS.map((m, i) => `<a href="#/mes/${i + 1}" title="${m}">${m}</a>`).join('')}
    <a href="#/analise">📈 Análise anual</a><a href="#/config">⚙️ Configurações</a>`;
}

const LABELS = { saving: 'Salvando…', synced: 'Sincronizado', offline: 'Sem conexão', error: 'Erro de sincronização' };
function renderStatus() {
  const s = sync.getStatus();
  const el = $('#sync');
  el.className = `sync ${s.status}`;
  const time = s.lastSync ? new Date(s.lastSync).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—';
  el.textContent = `${LABELS[s.status]}${s.pending ? ` · ${s.pending} pendente(s)` : ''} · última: ${time}`;
  el.title = s.errorText || '';
}

function render(force = false) {
  if (!user) return;
  renderStatus();
  const data = sync.view();
  const hash = location.hash || '#/dashboard';
  const signature = hash + JSON.stringify(data);
  if (!force && signature === lastData) return;  // nada mudou: não redesenha
  lastData = signature;
  if (!data.ready) { main.innerHTML = '<p class="loading">Carregando seus dados…</p>'; route = ''; return; }
  const year = computeYear(data.months, data.expenses, data.settings);
  const changed = route !== hash;
  route = hash;
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === hash));
  if (changed) {
    destroyCharts();
    main.onclick = null;
    main.innerHTML = '';
    scrollTo(0, 0);
    const active = $('#nav a.active');
    if (active) $('#nav').scrollLeft = active.offsetLeft - 16;
  }
  const month = Number(hash.match(/^#\/mes\/(\d+)$/)?.[1]);
  if (month >= 1 && month <= 12) {
    if (changed) {
      const view = document.createElement('div');
      main.append(view);
      buildMonth(view, month);
    }
    updateMonth(main.firstElementChild, year[month - 1]);
  } else if (hash === '#/analise') renderAnalysis(main, year);
  else if (hash === '#/config') { if (changed) renderConfig(data.settings); }
  else renderDashboard(main, year);
}

function renderConfig(settings) {
  const fields = [['fixed', 'Fixas + Meninas'], ['investment', 'Investimentos'], ['other', 'Outros'], ['leisure', 'Lazer']];
  main.innerHTML = `<h1>Configurações</h1>
    <section class="card"><h2>Distribuição percentual do salário</h2>
      <form id="pct">${fields.map(([k, l]) => `<label>${l} (%)<input name="${k}" type="number" min="0" max="100" step="0.01" inputmode="decimal" value="${settings[k]}" required></label>`).join('')}
      <p id="pct-sum" class="hint"></p><div class="actions"><button type="button" class="btn ghost" id="pct-default">Restaurar 50/25/12,5/12,5</button><button class="btn primary">Salvar</button></div></form>
      <p class="hint">Vale para os 12 meses. Os lançamentos já registrados não mudam.</p></section>
    <section class="card"><h2>Conta</h2><p>${user.email.replace(/</g, '&lt;')}</p><button class="btn danger" id="logout">Sair</button></section>`;
  const f = $('#pct');
  const values = () => Object.fromEntries(fields.map(([k]) => [k, Number(f[k].value)]));
  const total = () => Object.values(values()).reduce((a, b) => a + b, 0);
  const check = () => { $('#pct-sum').textContent = `Soma: ${fmtPct(total())} (precisa ser 100%)`; };
  f.oninput = check;
  check();
  $('#pct-default').onclick = () => { [50, 25, 12.5, 12.5].forEach((v, i) => { f[fields[i][0]].value = v; }); check(); };
  f.onsubmit = e => {
    e.preventDefault();
    if (Math.abs(total() - 100) > 1e-9) return toast('A soma dos percentuais precisa ser 100%.');
    sync.saveSettings(values());
    toast('Distribuição salva.');
  };
  $('#logout').onclick = async () => {
    const { pending } = sync.getStatus();
    if (pending && !await confirmDialog('Há alterações não enviadas', `${pending} alteração(ões) serão perdidas se você sair agora.`, 'Sair mesmo assim')) return;
    sync.stop({ clear: true });
    user = null;
    await db.auth.signOut({ scope: 'local' });
  };
}

async function enter(session) {
  if (recovering) return;
  if (!session) {
    if (user) sync.stop();
    user = null; route = ''; lastData = '';
    destroyCharts();
    main.innerHTML = '';
    show('auth');
    return;
  }
  if (user?.id === session.user.id) return;
  user = session.user;
  route = ''; lastData = '';
  show('app');
  await sync.start(user, {
    onChange: () => render(),
    onNotice: toast,
    onConflict: (op, row) => confirmDialog('Alterado em outro aparelho',
      `Outro aparelho gravou "${row.description}" (${fmt(Math.round(row.amount * 100))}). Substituir pela sua alteração?`, 'Usar a minha', 'Manter a outra'),
  });
  render(true);
}

if (!configured || !db) {
  show('setup');
  if (configured) $('#setup-msg').textContent = 'Não foi possível carregar a biblioteca do Supabase. Verifique a conexão e recarregue.';
} else {
  buildNav();
  const setMode = setupAuthForm(async () => {
    recovering = false;
    enter((await db.auth.getSession()).data.session);
  });
  window.addEventListener('hashchange', () => render(true));
  db.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') { recovering = true; show('auth'); setMode('update'); return; }
    setTimeout(() => enter(session), 0);  // fora do callback, para poder chamar o banco
  });
}
