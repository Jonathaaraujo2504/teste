const demoMoney=c=>Number(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const demoStatus=s=>({pending:'Pendente',approved:'Aprovado',denied:'Negado'}[s]||s);
// One simulated wallet shared by purchases, resgates, deposits and withdrawals.
let rewardClock=null,rewardRefreshGeneration=0;
function stopRewardClock(){clearTimeout(rewardClock);rewardClock=null;rewardRefreshGeneration++}
function rewardBalanceCard(){return `<div class="wallet-pair"><section class="wallet-card unified-balance"><div class="wallet-shape"></div><div class="wallet-top"><span>Saldo disponível</span>${ico("wallet")}</div><strong class="wallet-value" data-reward-balance aria-live="polite">Consultando…</strong><small>Saldo interno · Pagamentos ainda indisponíveis</small><div class="wallet-separator"></div><div class="wallet-actions"><button onclick="openWalletOperation('withdraw')">Sacar</button></div></section><section class="wallet-card purchase-balance"><div class="wallet-shape"></div><div class="wallet-top"><span>Saldo de depósito</span>${ico("wallet")}</div><strong class="wallet-value" data-purchase-balance aria-live="polite">Consultando…</strong><small>Não sacável · exclusivo para compras</small><div class="wallet-separator"></div><div class="wallet-actions"><button onclick="openWalletOperation('deposit')">Depositar</button></div></section></div>`}
let walletOperation="deposit",walletMethod="pix";
function openWalletOperation(kind){
 walletOperation=kind;
 if(page!=="wallet"){go("wallet");return}
 const tab=$(`[data-wallet-operation="${kind}"]`);
 if(tab){tab.click();$("#paymentCenter").scrollIntoView({behavior:"smooth",block:"start"})}
}
function rewardHistory(d){return d.rewards.length?table(['Pedido','Produto','Dias','Total'],d.rewards.map(x=>['#'+Number(x.id),esc(x.product_name),Number(x.credited_days),viewMoney(x.daily_cents*x.credited_days)])):blank("Nenhum resgate ainda.")}
function showRewardBalance(d){$$("[data-reward-balance]").forEach(el=>setBalanceDisplay(el,d.balance));$$("[data-purchase-balance]").forEach(el=>setBalanceDisplay(el,d.purchase_balance));refreshBalanceDisplays();const history=$("#demoRewardHistory");if(history)history.innerHTML=rewardHistory(d)}
function watchRewardBalance(token){
 stopRewardClock();const generation=rewardRefreshGeneration;
 const current=()=>token===renderGeneration&&generation===rewardRefreshGeneration&&user?.role==="customer"&&!!$("[data-reward-balance],[data-purchase-balance]");
 async function refresh(){
  if(!current())return;let delay=15000;
  try{
   const d=await api("/demo-wallet");if(!current())return;showRewardBalance(d);
   const until=Date.parse(d.next_midnight)-Date.parse(d.server_time);
   if(Number.isFinite(until))delay=Math.max(300,Math.min(delay,until+250));
  }catch(e){if(!current())return;$$("[data-reward-balance],[data-purchase-balance]").forEach(el=>setBalanceDisplay(el,null))}
  if(current())rewardClock=setTimeout(refresh,delay);
 }
 refresh();
}
const paymentUnavailable="Serviço Pix aguardando ativação. Nenhum pagamento ou transferência pode ser realizado neste momento.";
const paymentIcon=(kind)=>`<span class="payment-symbol" aria-hidden="true">${kind==="deposit"?"↓":"↑"}</span>`;
const scanPlaceholder=`<div class="scan-placeholder" aria-hidden="true"><div class="scan-corners"></div><span>◇</span></div>`;
function pixDisplay(d){
 const valid=d&&typeof d.copy_paste==="string"&&d.copy_paste.length>0&&typeof d.qr_image==="string"&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(d.qr_image);
 if(!valid)throw Error("O serviço não retornou um QR Code Pix válido.");
 const img=$("#pixQrImage");img.src=d.qr_image;img.classList.remove("hidden");
 $("#pixPlaceholder").classList.add("hidden");$("#pixCode").value=d.copy_paste;$("#copyPix").disabled=false;
 $("#pixChargeStatus").textContent="Aguardando pagamento";
 $("#pixChargeStatus").classList.add("waiting");
 $("#pixDetails").textContent=d.expires_at?"Validade: "+dateTime(d.expires_at):"Use o código no aplicativo do seu banco.";
}
const usdtUnavailableMessage="Gateway USDT aguardando ativação. Nenhum endereço de recebimento ou saque está disponível.";
function paymentMethodOptions(){
 return `<div class="payment-methods" role="group" aria-label="Método de pagamento">
 <button type="button" class="payment-method pix-choice" data-payment-method="pix" aria-pressed="false"><span class="payment-method-brand"><span class="pix-method-icon" aria-hidden="true"><i></i><i></i><i></i><i></i></span></span><span class="payment-method-copy"><strong>Pix</strong><small>Real brasileiro · BRL</small></span><span class="payment-method-check" aria-hidden="true">✓</span></button>
 <button type="button" class="payment-method usdt-choice" data-payment-method="usdt" aria-pressed="false"><span class="payment-method-brand usdt-token" aria-hidden="true">₮</span><span class="payment-method-copy"><strong>USDT</strong><small>Tether · criptomoeda</small></span><span class="payment-method-check" aria-hidden="true">✓</span></button></div>`;
}
function usdtPaymentMarkup(kind){
 const withdraw=kind==="withdraw";
 // Deliberately read-only while the provider adapter is absent. A display-only
 // USD/BRL exchange rate is not a USDT settlement quote.
 return `<div class="payment-layout usdt-layout"><section class="payment-panel">
 <div class="payment-panel-title"><span class="usdt-token" aria-hidden="true">₮</span><div><h3>${withdraw?"Saque via USDT":"Depósito via USDT"}</h3><p class="payment-muted">${withdraw?"Envio para uma carteira externa.":"Recebimento pela rede selecionada."}</p></div></div>
 <div class="usdt-status" role="status"><span aria-hidden="true"></span><strong>Aguardando integração USDT</strong></div>
 <form id="usdtPaymentForm">
 <label for="usdtAmount">${withdraw?"Valor do saque (USDT)":"Valor do depósito (USDT)"}</label>
 <div class="payment-amount"><span>USDT</span><input id="usdtAmount" name="amount" type="number" placeholder="0.00" inputmode="decimal" step="any" disabled></div>
 <label for="usdtNetwork">Rede de transferência</label><select id="usdtNetwork" name="network" disabled><option value="">Disponível após integração</option></select>
 <p class="payment-muted">As redes compatíveis serão fornecidas pelo gateway.</p>
 ${withdraw?`<label for="usdtDestination">Endereço da carteira de destino</label><input id="usdtDestination" name="address" placeholder="Disponível após integração" maxlength="256" autocomplete="off" disabled>`:""}
 <div class="usdt-estimate"><span>Valor na carteira (BRL)</span><strong>—</strong><small>Conversão, limites e taxas dependem da cotação do gateway.</small></div>
 <button type="submit" class="payment-submit" disabled>${withdraw?"Solicitar saque USDT":"Gerar endereço USDT"} <span aria-hidden="true">→</span></button>
 <div class="payment-notice" role="status"><span aria-hidden="true">ⓘ</span><p>${usdtUnavailableMessage}</p></div>
 </form></section>
 ${withdraw?`<section class="payment-panel payment-result"><h3>Como funciona o saque USDT</h3><ol class="payment-steps"><li><span>1</span><div><b>Rede e endereço</b><p>Confira a rede e o endereço da carteira de destino.</p></div></li><li><span>2</span><div><b>Análise administrativa</b><p>A solicitação deverá ser analisada antes do envio.</p></div></li><li><span>3</span><div><b>Confirmação da transferência</b><p>O estado será atualizado após confirmação do provedor.</p></div></li></ol><div class="payment-destination"><span>Origem</span><b>Saldo disponível</b><small>O saldo de depósito é exclusivo para compras.</small></div><div class="payment-result-status">Nenhum saque solicitado</div></section>`:`<section class="payment-panel payment-result"><div class="payment-result-heading"><h3>Receber USDT</h3><span class="payment-result-status">Aguardando ativação</span></div><p class="payment-muted">O endereço e a rede serão apresentados somente após a criação pelo gateway.</p><div class="payment-qr usdt-qr"><div>${scanPlaceholder}<b>QR Code USDT</b><small>Indisponível até a integração</small></div></div><label for="usdtAddress">Endereço de depósito</label><div class="payment-copy"><input id="usdtAddress" readonly disabled placeholder="Nenhum endereço gerado"><button type="button" id="copyUsdt" disabled>Copiar</button></div><div class="payment-destination"><span>Destino do crédito</span><b>Saldo de depósito</b><small>Crédito após confirmação do pagamento.</small></div></section>`}
 </div><div class="usdt-network-warning"><strong>Confira a rede antes de transferir.</strong><p>Não envie USDT para uma rede diferente da indicada pelo gateway. Não envie valores enquanto o serviço estiver desativado.</p></div>`;
}
async function appendDemoWallet(c,t){
 try{
 const [d,readiness]=await Promise.all([api('/demo-wallet'),api('/payments/status').catch(()=>({deposit_enabled:false,withdraw_enabled:false,status:"unconfigured"}))]);if(t!==renderGeneration)return;
 const box=document.createElement('section');box.id="paymentCenter";box.className="payment-center";
 box.innerHTML=`
 <div class="payment-heading"><div><h2>Movimentar saldo</h2><p>Depósitos e retiradas via Pix ou USDT.</p></div><div class="payment-status"><span></span>${readiness.status==="unconfigured"?"Aguardando ativação":"Serviço de pagamentos"}</div></div>
 ${paymentMethodOptions()}
 <div class="payment-tabs" role="group" aria-label="Tipo de operação">
 <button type="button" data-wallet-operation="deposit">${paymentIcon("deposit")}<span><b>Depositar</b><small>Adicionar saldo para compras</small></span></button>
 <button type="button" data-wallet-operation="withdraw">${paymentIcon("withdraw")}<span><b>Sacar</b><small>Retirar saldo disponível</small></span></button>
 </div>
 <div id="paymentOperation"></div>
 <details class="payment-history"><summary><span>${ico("wallet")} Extrato e movimentações</span><span class="payment-history-count">${d.entries.length} solicitações</span></summary>
 <h3>Movimentações da carteira</h3><div id="walletLedger">${d.ledger?.length?table(["Data","Carteira","Motivo","Valor"],d.ledger.map(x=>[dateTime(x.created_at),x.wallet==="purchase"?"Depósito":"Disponível",esc(x.reason),viewMoney(x.delta_cents)])):blank("Nenhuma movimentação.")}</div>
 <h3>Resgates dos produtos</h3><div id="demoRewardHistory">${rewardHistory(d)}</div>
 <h3>Registros anteriores de depósitos e saques</h3><p class="payment-muted">Registros históricos. Não representam transferências reais confirmadas.</p>${d.entries.length?table(['ID','Tipo','Carteira','Valor','Estado registrado'],d.entries.map(x=>['#'+Number(x.id),x.kind==='deposit'?'Depósito':'Saque',x.deposit_target==='purchase'?'Depósito':'Disponível',viewMoney(x.cents),demoStatus(x.status)])):blank("Nenhuma solicitação.")}</details>`;
 c.append(box);showRewardBalance(d);
 function select(kind){
 walletOperation=kind;
 box.querySelectorAll("[data-payment-method]").forEach(b=>{const active=b.dataset.paymentMethod===walletMethod;b.classList.toggle("selected",active);b.setAttribute("aria-pressed",String(active))});
 box.querySelectorAll("[data-wallet-operation]").forEach(b=>{const active=b.dataset.walletOperation===kind;b.classList.toggle("selected",active);b.setAttribute("aria-pressed",String(active))});
 if(walletMethod==="usdt"){
  $("#paymentOperation").innerHTML=usdtPaymentMarkup(kind);
  $("#usdtPaymentForm").onsubmit=e=>e.preventDefault();
  return;
 }
 const withdraw=kind==="withdraw",enabled=withdraw?readiness.withdraw_enabled===true:readiness.deposit_enabled===true;
 const max=withdraw?Math.min(99999,Number(d.balance)/100):99999;
 $("#paymentOperation").innerHTML=`<div class="payment-layout"><section class="payment-panel">
 <div class="payment-panel-title"><span class="pix-method-icon" aria-hidden="true"><i></i><i></i><i></i><i></i></span><div><h3>${withdraw?"Saque via Pix":"Depósito via Pix"}</h3><p>${withdraw?"Informe o valor e a chave de destino.":"Adicione saldo à sua carteira de depósito."}</p></div></div>
 <form id="paymentForm">
 <label for="paymentAmount">Valor do ${withdraw?"saque":"depósito"}</label>
 <div class="payment-amount"><span>R$</span><input id="paymentAmount" name="amount" type="number" inputmode="decimal" min="1" max="${max}" step="0.01" placeholder="0,00" required aria-describedby="paymentAmountHint"></div>
 <p class="payment-muted" id="paymentAmountHint">${withdraw?"Disponível no saldo: "+viewMoney(Number(d.balance)):"Valor mínimo: R$ 1,00"}</p>
 ${!withdraw?`<div class="payment-quick">${[10,50,100,200].map(n=>`<button type="button" data-amount="${n}">R$ ${n}</button>`).join("")}</div>`:`<label for="pixKeyType">Tipo de chave Pix</label><select id="pixKeyType" name="pix_type" ${enabled?"":"disabled"}><option value="cpf">CPF</option><option value="cnpj">CNPJ</option><option value="email">E-mail</option><option value="phone">Telefone</option><option value="random">Chave aleatória</option></select><label for="pixDestination">Chave Pix</label><input id="pixDestination" name="pix" maxlength="150" placeholder="${enabled?"Informe sua chave":"Disponível após ativação"}" autocomplete="off" ${enabled?"required":"disabled"}>`}
 <div class="payment-total"><span>${withdraw?"Valor solicitado":"Valor do Pix"}</span><strong id="paymentTotal">R$ 0,00</strong></div>
 <button type="submit" class="payment-submit" ${enabled?"":"disabled"}>${withdraw?"Solicitar saque":"Gerar QR Code Pix"} <span aria-hidden="true">→</span></button>
 <div class="payment-notice" role="status"><span>ⓘ</span><p>${enabled?"Confira os dados antes de continuar.":paymentUnavailable}</p></div>
 </form></section>
 ${withdraw?`<section class="payment-panel payment-result"><h3>Como funciona o saque</h3><p class="payment-muted">Acompanhe cada etapa da solicitação.</p><ol class="payment-steps"><li><span>1</span><div><b>Informe os dados</b><p>Valor e chave Pix da conta de destino.</p></div></li><li><span>2</span><div><b>Análise administrativa</b><p>A solicitação deverá ser analisada antes do envio.</p></div></li><li><span>3</span><div><b>Confirmação da transferência</b><p>O estado será atualizado após confirmação do provedor.</p></div></li></ol><div class="payment-destination"><span>Origem</span><b>Saldo disponível</b><small>O saldo de depósito é exclusivo para compras.</small></div><div class="payment-result-status" id="withdrawStatus">Nenhum saque solicitado</div></section>`:`<section class="payment-panel payment-result"><div class="payment-result-heading"><h3>Pagamento Pix</h3><span id="pixChargeStatus" class="payment-result-status">Aguardando geração</span></div><p class="payment-muted">Escaneie o QR Code pelo aplicativo do seu banco.</p><div class="payment-qr"><div id="pixPlaceholder">${scanPlaceholder}<b>QR Code Pix</b><small>O código aparecerá aqui</small></div><img id="pixQrImage" class="hidden" alt="QR Code Pix para pagamento"></div><label for="pixCode">Pix copia e cola</label><div class="payment-copy"><input id="pixCode" readonly placeholder="O código aparecerá após a geração"><button id="copyPix" type="button" disabled>Copiar</button></div><p class="payment-muted" id="pixDetails">O código será fornecido pelo serviço de pagamentos após a ativação.</p><div class="payment-destination"><span>Destino do crédito</span><b>Saldo de depósito</b><small>Crédito após confirmação do pagamento.</small></div></section>`}
 </div>`;
 const form=$("#paymentForm"),amount=form.elements.amount;
 function update(){const valid=amount.value!==""&&amount.validity.valid;$("#paymentTotal").textContent=demoMoney(valid?Math.round(Number(amount.value)*100):0);form.querySelector('[type=submit]').disabled=!enabled||!valid;form.querySelectorAll("[data-amount]").forEach(b=>b.classList.toggle("selected",Number(b.dataset.amount)===Number(amount.value)))}
 amount.oninput=update;form.querySelectorAll("[data-amount]").forEach(b=>b.onclick=()=>{amount.value=b.dataset.amount;update()});update();
 if(!withdraw)$("#copyPix").onclick=async()=>{const code=$("#pixCode").value;if(!code)return;try{await navigator.clipboard.writeText(code);toast("Código Pix copiado.")}catch{ $("#pixCode").select();toast("Selecione e copie o código.")}};
 form.onsubmit=async e=>{e.preventDefault();if(!enabled||!form.reportValidity())return;const btn=form.querySelector("[type=submit]");btn.disabled=true;const values=Object.fromEntries(new FormData(form));try{const result=await api(withdraw?"/payments/withdrawals":"/payments/deposits",{method:"POST",body:JSON.stringify(values)});if(t!==renderGeneration||!form.isConnected)return;if(withdraw){$("#withdrawStatus").textContent="Solicitação recebida — aguardando análise";toast("Solicitação registrada.")}else pixDisplay(result)}catch(err){toast(err.message)}finally{if(form.isConnected)update()}};
 }
 box.querySelectorAll("[data-wallet-operation]").forEach(b=>b.onclick=()=>select(b.dataset.walletOperation));
 box.querySelectorAll("[data-payment-method]").forEach(b=>b.onclick=()=>{walletMethod=b.dataset.paymentMethod==="usdt"?"usdt":"pix";select(walletOperation)});
 select(walletOperation);
 }catch(e){if(t===renderGeneration)c.append(Object.assign(document.createElement('p'),{textContent:e.message}))}
}
async function renderDemoAdmin(c,t,p){try{
 const rows=await api('/admin/demo-wallet');if(t!==renderGeneration)return;const kind=p==='demoDeposits'?'deposit':'withdraw';
 c.innerHTML=head(kind==='deposit'?'Depósitos':'Saques',kind==='deposit'?'Recebimentos via Pix e USDT.':'Solicitações de retirada via Pix e USDT.')+`<div class="payment-panel admin-payment-ready"><div><h3>Integração de pagamentos pendente</h3><p>Quando o gateway estiver conectado, os ${kind==='deposit'?'pagamentos confirmados':'saques para análise'} aparecerão aqui. Nenhuma transferência está ativa.</p></div><span class="payment-status"><span></span>Aguardando ativação</span></div><div class="panel admin-payment-methods"><h3>Métodos de pagamento</h3><div class="admin-payment-method-grid"><div><strong>Pix · BRL</strong><span>Gateway pendente</span></div><div><strong>USDT · Tether</strong><span>Gateway e redes pendentes</span><small>${kind==='deposit'?'Aguardando endereço, confirmação da rede e conciliação.':'Saques sujeitos à aprovação administrativa e confirmação do gateway.'}</small></div></div></div><div class="panel"><h3>Registros anteriores · somente consulta</h3><p class="payment-muted">Não representam pagamentos reais confirmados.</p>${table(['ID','Cliente','Valor','Estado registrado'],rows.filter(x=>x.kind===kind).map(x=>['#'+Number(x.id),esc(x.name)+' (#'+Number(x.user_id)+')',viewMoney(x.cents),demoStatus(x.status)]))}</div>`
 }catch(e){if(t===renderGeneration)c.textContent=e.message}}
