const demoMoney=c=>Number(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const demoStatus=s=>({pending:'Pendente',approved:'Aprovado',denied:'Negado'}[s]||s);
// One simulated wallet shared by purchases, resgates, deposits and withdrawals.
let rewardClock=null,rewardRefreshGeneration=0;
function stopRewardClock(){clearTimeout(rewardClock);rewardClock=null;rewardRefreshGeneration++}
function rewardBalanceCard(){return `<div class="wallet-pair"><section class="wallet-card unified-balance"><div class="wallet-shape"></div><div class="wallet-top"><span>Saldo disponível</span>${ico("wallet")}</div><strong class="wallet-value" data-reward-balance aria-live="polite">Consultando…</strong><small>Resgates e saques de teste</small><div class="wallet-separator"></div><div class="wallet-actions"><button onclick="openWalletOperation('withdraw')">Sacar</button></div></section><section class="wallet-card purchase-balance"><div class="wallet-shape"></div><div class="wallet-top"><span>Saldo de depósito</span>${ico("wallet")}</div><strong class="wallet-value" data-purchase-balance aria-live="polite">Consultando…</strong><small>Não sacável · exclusivo para compras</small><div class="wallet-separator"></div><div class="wallet-actions"><button onclick="openWalletOperation('deposit')">Depositar</button></div></section></div>`}
let walletOperation="deposit";
function openWalletOperation(kind){walletOperation=kind;if(page!=="wallet"){go("wallet");return}const f=$("#demoWalletForm");if(f){f.elements.kind.value=kind;updateWalletForm(f);f.scrollIntoView({behavior:"smooth",block:"center"})}}
function updateWalletForm(f){const withdraw=f.elements.kind.value==="withdraw";f.querySelector("#walletPixField").classList.toggle("hidden",!withdraw);f.elements.pix.required=withdraw;f.querySelector("button[type=submit]").textContent=withdraw?"Solicitar saque":"Gerar depósito de teste";const target=f.querySelector("#walletTarget");if(target)target.textContent=withdraw?"Saque do saldo disponível.":"Depósito destinado exclusivamente ao saldo de depósito."}
function rewardHistory(d){return d.rewards.length?table(['Pedido','Produto','Dias','Total'],d.rewards.map(x=>['#'+Number(x.id),esc(x.product_name),Number(x.credited_days),demoMoney(x.daily_cents*x.credited_days)])):blank("Nenhum resgate automático ainda.")}
function showRewardBalance(d){$$("[data-reward-balance]").forEach(el=>{el.textContent=demoMoney(Number(d.balance))});$$("[data-purchase-balance]").forEach(el=>{el.textContent=Number.isFinite(Number(d.purchase_balance))?demoMoney(Number(d.purchase_balance)):"Indisponível"});const history=$("#demoRewardHistory");if(history)history.innerHTML=rewardHistory(d)}
function watchRewardBalance(token){
 stopRewardClock();const generation=rewardRefreshGeneration;
 const current=()=>token===renderGeneration&&generation===rewardRefreshGeneration&&user?.role==="customer"&&!!$("[data-reward-balance],[data-purchase-balance]");
 async function refresh(){
  if(!current())return;let delay=15000;
  try{
   const d=await api("/demo-wallet");if(!current())return;showRewardBalance(d);
   const until=Date.parse(d.next_midnight)-Date.parse(d.server_time);
   if(Number.isFinite(until))delay=Math.max(300,Math.min(delay,until+250));
  }catch(e){if(!current())return;$$("[data-reward-balance],[data-purchase-balance]").forEach(el=>{el.textContent="Indisponível"})}
  if(current())rewardClock=setTimeout(refresh,delay);
 }
 refresh();
}
async function appendDemoWallet(c,t){
 try{
 const d=await api('/demo-wallet');if(t!==renderGeneration)return;
 const box=document.createElement('section');box.className='panel';
 box.innerHTML=`<h2>Movimentar saldo</h2><form id="demoWalletForm"><div class="field"><label>Operação</label><select name="kind"><option value="deposit">Depositar</option><option value="withdraw">Sacar</option></select><small id="walletTarget"></small></div><div class="field"><label>Valor em reais</label><input name="amount" type="number" min="1" max="99999" step="0.01" required></div><div class="field" id="walletPixField"><label>Chave Pix fictícia</label><input name="pix" maxlength="150" placeholder="teste-cliente"></div><button type="submit" class="primary">Solicitar</button></form><div id="demoPix"></div><details class="wallet-extract"><summary>Extrato</summary><h3>Movimentações</h3><div id="walletLedger">${d.ledger?.length?table(["Data","Carteira","Motivo","Valor"],d.ledger.map(x=>[dateTime(x.created_at),x.wallet==="purchase"?"Depósito":"Disponível",esc(x.reason),demoMoney(x.delta_cents)])):blank("Nenhuma movimentação.")}</div><h3>Resgates automáticos</h3><div id="demoRewardHistory">${rewardHistory(d)}</div><h3>Depósitos e saques</h3>${d.entries.length?table(['ID','Tipo','Carteira','Valor','Estado'],d.entries.map(x=>['#'+Number(x.id),x.kind==='deposit'?'Depósito':'Saque',x.deposit_target==='purchase'?'Depósito':'Disponível',demoMoney(x.cents),demoStatus(x.status)])):blank("Nenhuma solicitação.")}</details>`;
 c.append(box);showRewardBalance(d);const f=box.querySelector('form');f.elements.kind.value=walletOperation;updateWalletForm(f);f.elements.kind.onchange=()=>{walletOperation=f.elements.kind.value;updateWalletForm(f)};
 f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector('button');if(b.disabled)return;b.disabled=true;try{const x=await api('/demo-wallet',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(f)))});if(t!==renderGeneration)return;if(x.kind==='deposit'){const code='TESTE-SEM-VALOR-'+x.id+'-'+x.cents;box.querySelector('#demoPix').innerHTML=`<p>Pix fictício — não pagável. Aguarde aprovação do administrador.</p><input readonly value="${code}"><button class="btn" type="button">Copiar código de teste</button>`;box.querySelector('#demoPix button').onclick=()=>navigator.clipboard.writeText(code).then(()=>toast('Copiado')).catch(()=>toast('Copie manualmente.'))}else go('wallet');toast('Solicitação criada.')}catch(err){toast(err.message)}finally{b.disabled=false}};
 }catch(e){if(t===renderGeneration)c.append(Object.assign(document.createElement('p'),{textContent:e.message}))}
}
async function renderDemoAdmin(c,t,p){try{const rows=await api('/admin/demo-wallet');if(t!==renderGeneration)return;const kind=p==='demoDeposits'?'deposit':'withdraw';c.innerHTML=head(kind==='deposit'?'Depósitos de teste':'Saques pendentes',kind==='deposit'?'Depósitos novos entram no saldo de depósito.':'Saques do saldo disponível — simulação sem transferência real.')+`<div class="panel">${table(['ID','Cliente','Valor','Pix','Estado','Ações'],rows.filter(x=>x.kind===kind).map(x=>['#'+Number(x.id),esc(x.name)+' (#'+Number(x.user_id)+')',demoMoney(x.cents),esc(x.pix||'—'),demoStatus(x.status),x.status==='pending'?`<button class="btn" onclick="reviewDemo(${Number(x.id)},'approved')">Aprovar</button> <button class="btn" onclick="reviewDemo(${Number(x.id)},'denied')">Negar</button>`:'—']))}</div>`}catch(e){if(t===renderGeneration)c.textContent=e.message}}
async function reviewDemo(id,status){if(!confirm('Confirmar decisão de teste?'))return;try{await api('/admin/demo-wallet/'+id,{method:'POST',body:JSON.stringify({status})});go(page)}catch(e){toast(e.message)}}
