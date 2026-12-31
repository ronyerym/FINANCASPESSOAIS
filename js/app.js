import { supabase, isConfigured } from "./supabase.js";
import { MONTHS, CATEGORIES, money, num, summarize, analysisText, calculateBudget } from "./finance.js";

const $ = s => document.querySelector(s);
const state = { user:null, months:[], expenses:[], view:"dashboard", selectedMonth:1, channel:null, saving:false };
let toastTimer;
function toast(message){ const el=$("#toast");el.textContent=message;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),2800); }
function syncStatus(kind,text){$("#sync-dot").className=kind;$("#sync-text").textContent=text;}
function escapeHtml(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function monthData(n){return state.months.find(m=>m.month===n)||{month:n,salary:0,dividends:0,extra:0,carryover_balance:0};}
function monthExpenses(n){const m=state.months.find(x=>x.month===n);return m?state.expenses.filter(e=>e.financial_month_id===m.id):[];}
function summary(n){return summarize(monthData(n),monthExpenses(n));}
function fmtPct(v){return `${(Number(v)||0).toFixed(1).replace(".",",")}%`;}

async function ensureMonths(){
  const rows=MONTHS.map((_,i)=>({user_id:state.user.id,year:2027,month:i+1}));
  const {error}=await supabase.from("financial_months").upsert(rows,{onConflict:"user_id,year,month",ignoreDuplicates:true});
  if(error) throw error;
}
async function loadData(){
  syncStatus("", "Atualizando...");
  const [{data:months,error:mErr},{data:expenses,error:eErr}]=await Promise.all([
    supabase.from("financial_months").select("*").eq("user_id",state.user.id).eq("year",2027).order("month"),
    supabase.from("expenses").select("*").eq("user_id",state.user.id)
  ]);
  if(mErr)throw mErr;if(eErr)throw eErr;
  state.months=months||[];state.expenses=expenses||[];
  syncStatus("ok","Sincronizado");
  render();
}
async function recalculate(){
  const {error}=await supabase.rpc("recalculate_financial_year",{p_year:2027});
  if(error) throw error;
  await loadData();
}
async function updateIncome(field,value){
  const month=monthData(state.selectedMonth);
  const {error}=await supabase.from("financial_months").update({[field]:num(value),updated_at:new Date().toISOString()}).eq("id",month.id).eq("user_id",state.user.id);
  if(error)throw error;
  await recalculate();
}
async function addExpense(category){
  const month=monthData(state.selectedMonth);
  const {error}=await supabase.from("expenses").insert({user_id:state.user.id,financial_month_id:month.id,category,description:"",amount:0});
  if(error)throw error;await loadData();
}
async function updateExpense(id,field,value){
  const payload={ [field]: field==="amount"?num(value):value, updated_at:new Date().toISOString() };
  const {error}=await supabase.from("expenses").update(payload).eq("id",id).eq("user_id",state.user.id);
  if(error)throw error;
  await recalculate();
}
async function deleteExpense(id){
  if(!confirm("Deseja excluir este lançamento?"))return;
  const {error}=await supabase.from("expenses").delete().eq("id",id).eq("user_id",state.user.id);
  if(error)throw error;await recalculate();
}
function run(task){return async (...args)=>{try{syncStatus("", "Salvando...");await task(...args);}catch(e){console.error(e);syncStatus("error","Erro ao salvar");toast(e.message||"Não foi possível salvar. Verifique a conexão.");}};}

function renderNav(){
  $("#month-nav").innerHTML=MONTHS.map((m,i)=>`<button class="nav-link ${state.view==="month"&&state.selectedMonth===i+1?"active":""}" data-month="${i+1}"><span>›</span>${m}</button>`).join("");
  $("#month-nav").querySelectorAll("[data-month]").forEach(b=>b.addEventListener("click",()=>openMonth(Number(b.dataset.month))));
  document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>openView(b.dataset.view));
}
function openView(view){
  state.view=view;
  ["dashboard","month","settings"].forEach(v=>$("#"+v+"-view").classList.toggle("hidden",v!==view));
  $("#page-eyebrow").textContent=view==="dashboard"?"PAINEL FINANCEIRO":view==="settings"?"PREFERÊNCIAS":"CONTROLE MENSAL";
  $("#page-title").textContent=view==="dashboard"?"Visão geral":view==="settings"?"Configurações":MONTHS[state.selectedMonth-1];
  renderNav();if(view==="dashboard")renderDashboard();if(view==="settings")renderSettings();
}
function openMonth(n){state.selectedMonth=n;openView("month");renderMonth();}
function kpi(label,value,note,color=""){return `<div class="card kpi-card ${color}"><div class="kpi-label">${label}</div><div class="kpi-value">${money(value)}</div><div class="kpi-note">${note}</div></div>`;}
function renderDashboard(){
  const all=MONTHS.map((_,i)=>summary(i+1));
  const income=all.reduce((a,s)=>a+s.income,0),expenses=all.reduce((a,s)=>a+s.totalExpenses,0),invest=all.reduce((a,s)=>a+s.by.investment,0),balance=all.reduce((a,s)=>a+s.balance,0);
  const catTotals=Object.fromEntries(CATEGORIES.map(c=>[c.key,all.reduce((a,s)=>a+s.by[c.key],0)]));
  const max=Math.max(1,...all.map(s=>Math.max(s.income,s.totalExpenses)));
  $("#dashboard-view").innerHTML=`
    <div class="hero-row"><div><h3>Resumo financeiro de 2027</h3><p>Acompanhe a evolução das suas receitas, despesas e investimentos.</p></div><button class="btn primary" id="go-current">Abrir janeiro</button></div>
    <div class="grid kpi-grid">
      ${kpi("Total recebido",income,"Receitas registradas no ano","blue")}
      ${kpi("Total gasto",expenses,"Inclui os valores destinados a investimentos","red")}
      ${kpi("Total investido",invest,"Aportes registrados","purple")}
      ${kpi("Resultado acumulado",balance,"Soma dos resultados mensais",balance>=0?"green":"red")}
    </div>
    <div class="grid two-col">
      <div class="card"><div class="card-title">Movimentação por mês <small>Receitas x despesas</small></div>
        <div class="bar-list">${all.map((s,i)=>`<div class="bar-row"><span>${MONTHS[i].slice(0,3)}</span><div><div class="bar-track"><div class="bar-fill" style="width:${s.income/max*100}%"></div></div><div class="bar-track" style="margin-top:4px"><div class="bar-fill" style="width:${s.totalExpenses/max*100}%;background:#e29a49"></div></div></div><span class="bar-value">${money(s.balance)}</span></div>`).join("")}</div>
        <p class="tiny muted">Azul: receitas · Laranja: despesas · Valor à direita: resultado mensal.</p>
      </div>
      <div class="card"><div class="card-title">Despesas por categoria <small>Acumulado</small></div>
        <div class="bar-list">${CATEGORIES.map(c=>`<div><div class="budget-head"><span>${c.label}</span><strong>${money(catTotals[c.key])}</strong></div><div class="budget-track"><span style="width:${expenses?catTotals[c.key]/expenses*100:0}%;background:${c.color}"></span></div></div>`).join("")}</div>
      </div>
    </div>
    <div class="card" style="margin-top:15px"><div class="card-title">Acompanhamento mensal <small>Selecione um mês para abrir os detalhes</small></div>
      <div style="overflow:auto"><table class="month-table"><thead><tr><th>Mês</th><th>Receitas</th><th>Despesas</th><th>Investido</th><th>Resultado</th></tr></thead><tbody>
      ${all.map((s,i)=>`<tr data-month="${i+1}"><td><strong>${MONTHS[i]}</strong></td><td>${money(s.income)}</td><td>${money(s.totalExpenses)}</td><td>${money(s.by.investment)}</td><td class="${s.balance>=0?"positive":"negative"}"><strong>${money(s.balance)}</strong></td></tr>`).join("")}
      </tbody></table></div>
    </div>`;
  $("#dashboard-view").querySelectorAll("[data-month]").forEach(r=>r.onclick=()=>openMonth(Number(r.dataset.month)));
  $("#go-current").onclick=()=>openMonth(1);
}
function budgetLine(label,original,adjusted,limit,spent){
  const pct=limit>0?spent/limit*100:(spent>0?100:0),width=Math.min(100,pct);
  const cls=pct>100?"over":pct>=70?"warn":"";
  return `<div class="budget-row"><div class="budget-head"><span>${label}</span><strong>${fmtPct(adjusted)} <span class="muted">/ ${fmtPct(original)}</span></strong></div><div class="budget-meta"><span>Limite ${money(limit)}</span><span>Gasto ${money(spent)}</span></div><div class="budget-track"><span class="${cls}" style="width:${width}%"></span></div><div class="budget-meta"><span>${pct>100?"Acima do limite":`Consumo: ${fmtPct(pct)}`}</span><span>${money(Math.max(0,limit-spent))} disponível</span></div></div>`;
}
function renderMonth(){
  const n=state.selectedMonth,m=monthData(n),ex=monthExpenses(n),s=summary(n),budget=s.budget;
  $("#page-title").textContent=MONTHS[n-1];
  const incomeFields=[["salary","Salário"],["dividends","Dividendos"],["extra","Extra"]];
  const incomeHtml=incomeFields.map(([key,label])=>`<div class="income-item"><label>${label}</label><input data-income="${key}" inputmode="decimal" type="number" min="0" step=".01" value="${Number(m[key]||0)}"></div>`).join("");
  const expenseCards=CATEGORIES.map(c=>{
    const list=ex.filter(e=>e.category===c.key);
    return `<div class="card category-card"><div class="category-top"><div class="category-name"><i class="category-dot" style="background:${c.color}"></i>${c.label}</div><div class="category-total">${money(s.by[c.key])}</div></div>
      <div class="expense-list">${list.length?list.map(e=>`<div class="expense-row"><input data-expense="${e.id}" data-field="description" aria-label="Descrição" placeholder="Nome da despesa" value="${escapeHtml(e.description)}" ${e.is_carryover?"readonly title='Saldo negativo transportado automaticamente'":""}><input class="amount" data-expense="${e.id}" data-field="amount" aria-label="Valor" type="number" min="0" step=".01" value="${Number(e.amount||0)}" ${e.is_carryover?"readonly":""}><button class="icon-btn" data-delete="${e.id}" title="Excluir" ${e.is_carryover?"disabled":""}>×</button></div>`).join(""):`<p class="tiny muted">Nenhum lançamento nesta categoria.</p>`}</div>
      ${c.key==="leisure"?`<div class="category-foot"><span>Limite ajustado de lazer</span><strong>${money(budget.leisureLimit)}</strong></div><div class="category-foot"><span>Disponível para gastar</span><strong class="${budget.leisureLimit-s.by.leisure>=0?"positive":"negative"}">${money(budget.leisureLimit-s.by.leisure)}</strong></div>`:""}
      <div class="category-foot"><span>Total da categoria</span><strong>${money(s.by[c.key])}</strong></div>
      <button class="btn subtle small add-expense" data-add="${c.key}">＋ Adicionar despesa</button>
    </div>`;
  }).join("");
  const summaryMarkup=`
    <div class="card"><div class="card-title">Distribuição percentual <small>Base: salário de ${money(m.salary)}</small></div>
      <table class="budget-table"><thead><tr><th>Categoria</th><th>Original</th><th>Ajustado</th><th>Limite</th></tr></thead><tbody>
      <tr><td>Fixas + Meninas</td><td>50%</td><td>${fmtPct(budget.fixedPct)}</td><td>${money(budget.fixedLimit)}</td></tr>
      <tr><td>Investimentos</td><td>25%</td><td>${fmtPct(budget.investmentPct)}</td><td>${money(budget.investmentLimit)}</td></tr>
      <tr><td>Outros</td><td>12,5%</td><td>${fmtPct(budget.otherPct)}</td><td>${money(budget.otherLimit)}</td></tr>
      <tr><td>Lazer</td><td>12,5%</td><td>${fmtPct(budget.leisurePct)}</td><td>${money(budget.leisureLimit)}</td></tr>
      </tbody></table>
      <p class="tiny muted">Quando Fixas + Meninas ultrapassam 50% do salário, o excedente é retirado proporcionalmente de Investimentos, Outros e Lazer (proporção 2:1:1). Os limites não alteram lançamentos realizados.</p>
      ${budget.combinedPct>100?`<div class="notice">Atenção: Fixas + Meninas ultrapassaram 100% do salário. Os limites das demais categorias foram zerados.</div>`:""}
    </div>
    <div class="card" style="margin-top:12px"><div class="card-title">Consumo do orçamento</div>
      ${budgetLine("Fixas + Meninas",50,budget.fixedPct,budget.fixedLimit,s.by.fixed+s.by.girls)}
      ${budgetLine("Investimentos",25,budget.investmentPct,budget.investmentLimit,s.by.investment)}
      ${budgetLine("Outros",12.5,budget.otherPct,budget.otherLimit,s.by.other)}
      ${budgetLine("Lazer",12.5,budget.leisurePct,budget.leisureLimit,s.by.leisure)}
    </div>`;
  $("#month-view").innerHTML=`
    <div class="month-head"><div><h3>${MONTHS[n-1]} de 2027</h3><p>Registre suas entradas e saídas. Os totais são atualizados automaticamente.</p></div><div class="month-head-actions"><button class="btn subtle" id="prev-month" ${n===1?"disabled":""}>← Anterior</button><button class="btn subtle" id="next-month" ${n===12?"disabled":""}>Próximo →</button></div></div>
    <div class="section-heading"><div><h3>Quanto recebi</h3><p>Informe os valores recebidos durante o mês.</p></div></div>
    <div class="card"><div class="grid income-grid">${incomeHtml}
      <div class="income-item"><label>Saldo transportado</label><input class="auto-field" value="${Number(m.carryover_balance||0).toFixed(2)}" readonly></div>
    </div><div class="income-total"><span>TOTAL DE RECEITAS</span><strong>${money(s.income)}</strong></div></div>
    <div class="section-heading"><div><h3>Quanto gastei</h3><p>Adicione cada despesa na categoria correspondente.</p></div></div>
    <div class="expense-layout"><div class="category-stack">${expenseCards}
      <div class="card"><div class="category-top"><strong>Total geral de despesas</strong><strong class="category-total">${money(s.totalExpenses)}</strong></div><p class="tiny muted">Os investimentos também são contabilizados como saída de caixa, mas permanecem separados nos relatórios.</p></div>
    </div><aside>${summaryMarkup}</aside></div>
    <div class="card result-card"><div><h3>Resultado financeiro do mês</h3><p>Total de receitas menos total de despesas</p></div><div class="result-value ${s.balance>=0?"positive":"negative"}">${s.balance<0?"−":""}${money(Math.abs(s.balance))}</div></div>
    <div class="summary-text"><strong>Resumo analítico:</strong> ${escapeHtml(analysisText(s))}</div>
    <p class="tiny muted">O saldo deste mês será transportado automaticamente para ${n===12?"o fechamento anual":MONTHS[n]}. Alterações em meses anteriores recalculam a sequência de saldos.</p>`;
  $("#month-view").querySelectorAll("[data-income]").forEach(input=>input.addEventListener("change",run(()=>updateIncome(input.dataset.income,input.value))));
  $("#month-view").querySelectorAll("[data-add]").forEach(b=>b.onclick=run(()=>addExpense(b.dataset.add)));
  $("#month-view").querySelectorAll("[data-expense]").forEach(input=>input.addEventListener("change",run(()=>updateExpense(input.dataset.expense,input.dataset.field,input.value))));
  $("#month-view").querySelectorAll("[data-delete]").forEach(b=>b.onclick=run(()=>deleteExpense(b.dataset.delete)));
  $("#prev-month").onclick=()=>openMonth(n-1);$("#next-month").onclick=()=>openMonth(n+1);
}
function renderSettings(){
  $("#settings-view").innerHTML=`<div class="hero-row"><div><h3>Configurações</h3><p>Preferências e informações de conexão do sistema.</p></div></div>
    <div class="notice">A distribuição percentual padrão é fixa: 50% para Fixas + Meninas, 25% para Investimentos, 12,5% para Outros e 12,5% para Lazer. A redistribuição é calculada automaticamente com base no salário e nos gastos lançados.</div>
    <div class="card"><div class="card-title">Conta e sincronização</div><p class="muted" style="font-size:12px">Conta autenticada: <strong>${escapeHtml(state.user.email||"")}</strong></p><p class="muted" style="font-size:12px">Banco de dados: Supabase PostgreSQL</p><p class="muted" style="font-size:12px">Ano de referência: 2027</p><button class="btn subtle" id="refresh-data">Atualizar dados agora</button></div>
    <div class="card" style="margin-top:14px"><div class="card-title">Regras do planejamento</div><ul class="tiny muted" style="line-height:1.9;padding-left:18px"><li>O percentual é calculado sobre o salário, sem dividendos, extras ou saldo transportado.</li><li>O saldo positivo entra em Receitas → Saldo no mês seguinte.</li><li>O saldo negativo entra em Despesas → Outros no mês seguinte.</li><li>O saldo de dezembro permanece como resultado final do ano; não é transferido para 2028.</li><li>Os lançamentos automáticos de saldo negativo não podem ser editados manualmente.</li></ul></div>`;
  $("#refresh-data").onclick=run(loadData);
}
function render(){renderNav();if(state.view==="dashboard")renderDashboard();else if(state.view==="month")renderMonth();else renderSettings();}
async function startApp(user){
  state.user=user;$("#auth-screen").classList.add("hidden");$("#app").classList.remove("hidden");$("#user-email").textContent=user.email||"Conta conectada";
  try{await ensureMonths();await recalculate();subscribeRealtime();}catch(e){console.error(e);syncStatus("error","Falha na conexão");toast("Falha ao carregar o Supabase: "+e.message);}
}
function subscribeRealtime(){
  if(state.channel)supabase.removeChannel(state.channel);
  state.channel=supabase.channel("finance-2027-"+state.user.id)
    .on("postgres_changes",{event:"*",schema:"public",table:"financial_months",filter:`user_id=eq.${state.user.id}`},()=>loadData().catch(console.error))
    .on("postgres_changes",{event:"*",schema:"public",table:"expenses",filter:`user_id=eq.${state.user.id}`},()=>loadData().catch(console.error))
    .subscribe();
}
async function init(){
  if(!isConfigured){$("#auth-message").textContent="Configure a URL e a chave pública do Supabase em js/config.js para iniciar.";$("#auth-submit").disabled=true;$("#signup-button").disabled=true;return;}
  $("#auth-form").addEventListener("submit",async e=>{e.preventDefault();$("#auth-message").textContent="";const email=$("#auth-email").value.trim(),password=$("#auth-password").value;const {data,error}=await supabase.auth.signInWithPassword({email,password});if(error){$("#auth-message").textContent=error.message;return;}await startApp(data.user);});
  $("#signup-button").onclick=async()=>{const email=$("#auth-email").value.trim(),password=$("#auth-password").value;if(!email||password.length<6){$("#auth-message").textContent="Informe um e-mail e uma senha com pelo menos 6 caracteres.";return;}const {data,error}=await supabase.auth.signUp({email,password});if(error){$("#auth-message").textContent=error.message;return;}if(data.session)await startApp(data.user);else $("#auth-message").textContent="Conta criada. Verifique seu e-mail para confirmar o cadastro e depois entre.";};
  $("#logout-button").onclick=async()=>{await supabase.auth.signOut();location.reload();};
  $("#mobile-menu").onclick=()=>$("#sidebar").classList.toggle("open");
  document.addEventListener("click",e=>{if(e.target.closest(".sidebar .nav-link")&&window.innerWidth<=700)$("#sidebar").classList.remove("open");});
  const {data:{session}}=await supabase.auth.getSession();if(session)await startApp(session.user);
  supabase.auth.onAuthStateChange((_event,session)=>{if(session&&!state.user)startApp(session.user);});
}
init();
