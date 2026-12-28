const demoMoney=c=>Number(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const demoStatus=s=>({pending:'Pendente',approved:'Aprovado',denied:'Negado'}[s]||s);
// One simulated wallet shared by purchases, resgates, deposits and withdrawals.
let rewardClock=null,rewardRefreshGeneration=0;
function stopRewardClock(){clearTimeout(rewardClock);rewardClock=null;rewardRefreshGeneration++}
function rewardBalanceCard(){return `<div class="wallet-pair"><section class="wallet-card unified-balance"><div class="wallet-shape"></div><div class="wallet-top"><span>Saldo disponível</span>${ico("wallet")}</div><strong class="wallet-value" data-reward-balance aria-live="polite">Consultando…</strong><small>Saldo conciliado · disponível para saque</small><small>Crédito interno (não sacável): <span data-internal-balance>Consultando…</span></small><div class="wallet-separator"></div><div class="wallet-actions"><button onclick="openWalletOperation('withdraw')">Sacar</button></div></section><section class="wallet-card purchase-balance"><div class="wallet-shape"></div><div class="wallet-top"><span>Saldo de depósito</span>${ico("wallet")}</div><strong class="wallet-value" data-purchase-balance aria-live="polite">Consultando…</strong><small>Não sacável · exclusivo para compras</small><div class="wallet-separator"></div><div class="wallet-actions"><button onclick="openWalletOperation('deposit')">Depositar</button></div></section></div>`}
let walletOperation="deposit",walletMethod="pix";
function openWalletOperation(kind){
 walletOperation=kind;
 if(page!=="wallet"){go("wallet");return}
 const tab=$(`[data-wallet-operation="${kind}"]`);
 if(tab){tab.click();$("#paymentCenter").scrollIntoView({behavior:"smooth",block:"start"})}
}
function rewardHistory(d){return d.rewards.length?table(['Pedido','Produto','Dias','Total'],d.rewards.map(x=>['#'+Number(x.id),esc(x.product_name),Number(x.credited_days),viewMoney(x.daily_cents*x.credited_days)])):blank("Nenhum resgate ainda.")}
function showRewardBalance(d){$$("[data-reward-balance]").forEach(el=>setBalanceDisplay(el,d.available_cents));$$("[data-internal-balance]").forEach(el=>setBalanceDisplay(el,d.balance));$$("[data-purchase-balance]").forEach(el=>setBalanceDisplay(el,d.purchase_balance));refreshBalanceDisplays();const history=$("#demoRewardHistory");if(history)history.innerHTML=rewardHistory(d)}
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
 <div id="paymentOperation"></div><section class="panel"><h3>Solicitações Pix</h3><div id="pixHistory"></div></section>
 <details class="payment-history"><summary><span>${ico("wallet")} Extrato e movimentações</span><span class="payment-history-count">${d.entries.length} solicitações</span></summary>
 <h3>Movimentações da carteira</h3><div id="walletLedger">${d.ledger?.length?table(["Data","Carteira","Motivo","Valor"],d.ledger.map(x=>[dateTime(x.created_at),x.wallet==="purchase"?"Depósito":x.wallet==="cash"?"Disponível":"Interno",esc(x.reason),viewMoney(x.delta_cents)])):blank("Nenhuma movimentação.")}</div>
 <h3>Resgates dos produtos</h3><div id="demoRewardHistory">${rewardHistory(d)}</div>
 <h3>Registros anteriores de depósitos e saques</h3><p class="payment-muted">Registros históricos. Não representam transferências reais confirmadas.</p>${d.entries.length?table(['ID','Tipo','Carteira','Valor','Estado registrado'],d.entries.map(x=>['#'+Number(x.id),x.kind==='deposit'?'Depósito':'Saque',x.deposit_target==='purchase'?'Depósito':'Disponível',viewMoney(x.cents),demoStatus(x.status)])):blank("Nenhuma solicitação.")}</details>`;
 c.append(box);showRewardBalance(d);
 const statusNames={submitting:"Enviando",pending:"Aguardando pagamento",pending_admin:"Aguardando administração",processing:"Em processamento",confirmed:"Confirmado",failed:"Recusado",denied:"Negado",review:"Em conciliação",reversed:"Estornado / contestado"};let activeCharge=null;
 async function refreshPix(){if(!box.isConnected||t!==renderGeneration)return;try{const h=await api("/payments/history");if(!box.isConnected||t!==renderGeneration)return;d.available_cents=h.available_cents;const el=box.querySelector("#pixHistory");el.innerHTML=h.operations.length?table(["Tipo","Valor","Estado","Data","Ação"],h.operations.map(x=>[x.kind==="deposit"?"Depósito":"Saque",viewMoney(x.cents),esc(statusNames[x.status]||x.status),dateTime(x.created_at),x.kind==="deposit"&&["pending","review","submitting"].includes(x.status)?'<button data-pix-id="'+esc(x.id)+'">Consultar Pix</button>':"—"])):blank("Nenhuma solicitação.");el.querySelectorAll("[data-pix-id]").forEach(b=>b.onclick=async()=>{try{walletMethod="pix";select("deposit");const x=await api("/payments/operations/"+b.dataset.pixId);activeCharge=x.id;if(x.copy_paste)pixDisplay(x);else $("#pixChargeStatus").textContent=statusNames[x.status]||x.status}catch(e){toast(e.message)}});const x=h.operations.find(x=>x.id===activeCharge);if(x&&box.querySelector("#pixChargeStatus")){ $("#pixChargeStatus").textContent=statusNames[x.status]||x.status;if(["confirmed","failed","reversed"].includes(x.status)){ $("#pixQrImage").classList.add("hidden");$("#copyPix").disabled=true;$("#pixCode").value="";}}}catch{}finally{if(box.isConnected&&t===renderGeneration)setTimeout(refreshPix,12000)}}
 refreshPix();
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
 const max=withdraw?Math.min(99999,Number(d.available_cents)/100):99999;
 $("#paymentOperation").innerHTML=`<div class="payment-layout"><section class="payment-panel">
 <div class="payment-panel-title"><span class="pix-method-icon" aria-hidden="true"><i></i><i></i><i></i><i></i></span><div><h3>${withdraw?"Saque via Pix":"Depósito via Pix"}</h3><p>${withdraw?"Informe o valor e a chave de destino.":"Adicione saldo à sua carteira de depósito."}</p></div></div>
 <form id="paymentForm">
 <label for="paymentAmount">Valor do ${withdraw?"saque":"depósito"}</label>
 <div class="payment-amount"><span>R$</span><input id="paymentAmount" name="amount" type="number" inputmode="decimal" min="1" max="${max}" step="0.01" placeholder="0,00" required aria-describedby="paymentAmountHint"></div>
 <p class="payment-muted" id="paymentAmountHint">${withdraw?"Disponível no saldo: "+viewMoney(Number(d.available_cents)):"Valor mínimo: R$ 1,00"}</p>
 ${!withdraw?`<label for="pixTaxId">CPF ou CNPJ do pagador</label><input id="pixTaxId" name="tax_id" maxlength="18" inputmode="numeric" placeholder="CPF/CNPJ" required autocomplete="off"><div class="payment-quick">${[10,50,100,200].map(n=>`<button type="button" data-amount="${n}">R$ ${n}</button>`).join("")}</div>`:`<label for="pixKeyType">Tipo de chave Pix</label><select id="pixKeyType" name="pix_type" ${enabled?"":"disabled"}><option value="cpf">CPF</option><option value="cnpj">CNPJ</option><option value="email">E-mail</option><option value="phone">Telefone</option><option value="random">Chave aleatória</option></select><label for="pixDestination">Chave Pix</label><input id="pixDestination" name="pix" maxlength="150" placeholder="${enabled?"Informe sua chave":"Disponível após ativação"}" autocomplete="off" ${enabled?"required":"disabled"}>`}
 <div class="payment-total"><span>${withdraw?"Valor solicitado":"Valor do Pix"}</span><strong id="paymentTotal">R$ 0,00</strong></div>
 <button type="submit" class="payment-submit" ${enabled?"":"disabled"}>${withdraw?"Solicitar saque":"Gerar QR Code Pix"} <span aria-hidden="true">→</span></button>
 <div class="payment-notice" role="status"><span>ⓘ</span><p>${enabled?(withdraw?"O valor será retido imediatamente. A administração verificará a titularidade. O valor solicitado inclui eventuais taxas.":"Confira os dados antes de continuar."):paymentUnavailable}</p></div>
 </form></section>
 ${withdraw?`<section class="payment-panel payment-result"><h3>Como funciona o saque</h3><p class="payment-muted">Acompanhe cada etapa da solicitação.</p><ol class="payment-steps"><li><span>1</span><div><b>Informe os dados</b><p>Valor e chave Pix da conta de destino.</p></div></li><li><span>2</span><div><b>Análise administrativa</b><p>A solicitação deverá ser analisada antes do envio.</p></div></li><li><span>3</span><div><b>Confirmação da transferência</b><p>O estado será atualizado após confirmação do provedor.</p></div></li></ol><div class="payment-destination"><span>Origem</span><b>Saldo disponível</b><small>O saldo de depósito é exclusivo para compras.</small></div><div class="payment-result-status" id="withdrawStatus">Nenhum saque solicitado</div></section>`:`<section class="payment-panel payment-result"><div class="payment-result-heading"><h3>Pagamento Pix</h3><span id="pixChargeStatus" class="payment-result-status">Aguardando geração</span></div><p class="payment-muted">Escaneie o QR Code pelo aplicativo do seu banco.</p><div class="payment-qr"><div id="pixPlaceholder">${scanPlaceholder}<b>QR Code Pix</b><small>O código aparecerá aqui</small></div><img id="pixQrImage" class="hidden" alt="QR Code Pix para pagamento"></div><label for="pixCode">Pix copia e cola</label><div class="payment-copy"><input id="pixCode" readonly placeholder="O código aparecerá após a geração"><button id="copyPix" type="button" disabled>Copiar</button></div><p class="payment-muted" id="pixDetails">O código será fornecido pela Masterfy após a geração.</p><div class="payment-destination"><span>Destino do crédito</span><b>Saldo de depósito</b><small>Crédito após confirmação do pagamento.</small></div></section>`}
 </div>`;
 const form=$("#paymentForm"),amount=form.elements.amount;let inFlight=false,requestId=crypto.randomUUID(),lastPayload="";
 function update(){const valid=amount.value!==""&&amount.validity.valid;$("#paymentTotal").textContent=demoMoney(valid?Math.round(Number(amount.value)*100):0);form.querySelector('[type=submit]').disabled=inFlight||!enabled||!valid;form.querySelectorAll("[data-amount]").forEach(b=>b.classList.toggle("selected",Number(b.dataset.amount)===Number(amount.value)))}
 amount.oninput=update;form.querySelectorAll("[data-amount]").forEach(b=>b.onclick=()=>{amount.value=b.dataset.amount;update()});update();
 if(!withdraw)$("#copyPix").onclick=async()=>{const code=$("#pixCode").value;if(!code)return;try{await navigator.clipboard.writeText(code);toast("Código Pix copiado.")}catch{ $("#pixCode").select();toast("Selecione e copie o código.")}};
 form.onsubmit=async e=>{e.preventDefault();if(inFlight||!enabled||!form.reportValidity())return;inFlight=true;const btn=form.querySelector("[type=submit]");btn.disabled=true;const values=Object.fromEntries(new FormData(form));const signature=JSON.stringify(values);if(lastPayload&&lastPayload!==signature)requestId=crypto.randomUUID();lastPayload=signature;values.request_id=requestId;try{const result=await api(withdraw?"/payments/withdrawals":"/payments/deposits",{method:"POST",body:JSON.stringify(values)});if(t!==renderGeneration||!form.isConnected)return;if(withdraw){$("#withdrawStatus").textContent=statusNames[result.status]||result.status;toast("Solicitação registrada. Valor retido.");const next=await api("/demo-wallet");Object.assign(d,next);showRewardBalance(d);amount.max=Math.max(0,d.available_cents/100);$("#paymentAmountHint").textContent="Disponível no saldo: "+viewMoney(d.available_cents);form.reset()}else{activeCharge=result.id;if(result.copy_paste)pixDisplay(result);else $("#pixChargeStatus").textContent=statusNames[result.status]||result.status}requestId=crypto.randomUUID();lastPayload=""}catch(err){toast(err.message)}finally{inFlight=false;if(form.isConnected)update()}};
 }
 box.querySelectorAll("[data-wallet-operation]").forEach(b=>b.onclick=()=>select(b.dataset.walletOperation));
 box.querySelectorAll("[data-payment-method]").forEach(b=>b.onclick=()=>{walletMethod=b.dataset.paymentMethod==="usdt"?"usdt":"pix";select(walletOperation)});
 select(walletOperation);
 }catch(e){if(t===renderGeneration)c.append(Object.assign(document.createElement('p'),{textContent:e.message}))}
}
async function renderDemoAdmin(c,t,p){try{
 const [rows,pix]=await Promise.all([api('/admin/demo-wallet'),api('/admin/payments')]);if(t!==renderGeneration)return;const kind=p==='demoDeposits'?'deposit':'withdraw';
 const states={submitting:"Enviando",pending:"Aguardando pagamento",pending_admin:"Aguardando aprovação",processing:"Em processamento",confirmed:"Confirmado",failed:"Recusado",denied:"Negado",review:"Requer conciliação",reversed:"Estornado / contestado"};
 const actions=x=>x.kind==="withdraw"&&x.state==="pending_admin"?'<button data-decision="approve" data-id="'+esc(x.id)+'" '+(pix.readiness.withdraw_enabled?'':'disabled')+'>Autorizar Pix</button> <button data-decision="deny" data-id="'+esc(x.id)+'">Negar e liberar</button>':(x.provider_id||["review","submitting"].includes(x.state))?'<button data-reconcile="'+esc(x.id)+'" data-provider="'+esc(x.provider_id||'')+'">Conciliar</button>':'—';
 c.innerHTML=head(kind==='deposit'?'Depósitos':'Saques',kind==='deposit'?'Recebimentos via Pix.':'Solicitações de retirada via Pix.')+'<div class="panel"><h3>Masterfy · PIX</h3><p>'+((kind==='deposit'?pix.readiness.deposit_enabled:pix.readiness.withdraw_enabled)?'Integração configurada':'Aguardando ativação nas variáveis do servidor')+' · USDT indisponível</p><button id="refreshPixAdmin">Atualizar lista</button></div><div class="panel"><h3>Solicitações Pix</h3>'+table(['Cliente','Valor','Estado','Chave / Referência','Data','Ações'],pix.operations.filter(x=>x.kind===kind).map(x=>[esc(x.name)+' (#'+Number(x.user_id)+')',viewMoney(x.amount_cents),esc(states[x.state]||x.state),esc(x.kind==='withdraw'?x.pix_type+': '+x.pix_key:x.provider_id||x.id),dateTime(x.created_at),actions(x)]))+'</div>'+(kind==='withdraw'&&user.isOwner?'<div class="panel"><h3>Conciliar saldo sacável</h3><p>Transfere crédito interno para saldo disponível após verificação documental do lastro financeiro.</p><form id="pixCredit"><label>ID do cliente<input name="user_id" type="number" min="1" required></label><label>Valor em R$<input name="amount" type="number" min="1" step="0.01" required></label><label>Referência externa única<input name="reference" minlength="6" maxlength="150" required></label><label>Justificativa<input name="reason" minlength="10" maxlength="300" required></label><label><input type="checkbox" name="verified" required> Confirmei lastro real, titularidade e documentação.</label><button type="submit">Conciliar crédito</button></form></div>':'')+'<div class="panel"><h3>Registros anteriores · somente consulta</h3><p>Não representam pagamentos reais confirmados.</p>'+table(['ID','Cliente','Valor','Estado'],rows.filter(x=>x.kind===kind).map(x=>['#'+Number(x.id),esc(x.name)+' (#'+Number(x.user_id)+')',viewMoney(x.cents),demoStatus(x.status)]))+'</div>';
 const reload=()=>{if(t===renderGeneration)renderDemoAdmin(c,t,p)};$("#refreshPixAdmin").onclick=reload;
 c.querySelectorAll("[data-decision]").forEach(b=>b.onclick=async()=>{const decision=b.dataset.decision,x=pix.operations.find(x=>x.id===b.dataset.id);if(!confirm(decision==="approve"?"Autorizar envio de "+demoMoney(x.amount_cents)+" para "+x.pix_key+"? Confirme que verificou titularidade, lastro e taxas.":"Negar e liberar o dinheiro retido?"))return;b.disabled=true;try{await api("/admin/payments/"+x.id+"/decision",{method:"POST",body:JSON.stringify({decision,verified:decision==="approve"})});toast("Solicitação atualizada.")}catch(e){toast(e.message)}finally{reload()}});
 c.querySelectorAll("[data-reconcile]").forEach(b=>b.onclick=async()=>{const provider_id=b.dataset.provider||prompt("ID da operação na Masterfy:");if(!provider_id)return;b.disabled=true;try{await api("/admin/payments/"+b.dataset.reconcile+"/reconcile",{method:"POST",body:JSON.stringify({provider_id})});toast("Conciliação atualizada.")}catch(e){toast(e.message)}finally{reload()}});
 const credit=$("#pixCredit");if(credit)credit.onsubmit=async e=>{e.preventDefault();const values=Object.fromEntries(new FormData(credit));values.verified=credit.elements.verified.checked;if(!confirm("Transferir crédito interno para saldo sacável real após conferência do lastro?"))return;credit.querySelector("button").disabled=true;try{await api("/admin/payments/reconciled-credit",{method:"POST",body:JSON.stringify(values)});toast("Saldo conciliado.")}catch(e){toast(e.message)}finally{reload()}};
 }catch(e){if(t===renderGeneration)c.textContent=e.message}}
