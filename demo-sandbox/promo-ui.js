/* Coupons and account balance administration. */
let promoCouponRows=[];
const promoEntries=d=>archiveSection("Movimentações",d.entries,["Data","Carteira","Motivo","Valor"],x=>[dateTime(x.created_at),x.wallet==="purchase"?"Depósito":"Disponível",esc(x.reason),cash(x.delta_cents)]);
async function renderPromoWallet(c,token){
 if(page!=="wallet"||token!==renderGeneration)return;
 c.innerHTML=head("Carteira","Gerencie seus saldos e acompanhe suas movimentações.")+rewardBalanceCard();
}
async function renderPromoCoupons(container,token){try{const [rows,history]=await Promise.all([api("/promo/coupons"),api("/promo/redemptions")]);if(page!=="adminCoupons"||token!==renderGeneration||!container.isConnected)return;promoCouponRows=rows;
 container.innerHTML=`<section class="panel archive-section"><div class="section-title"><h3>Cupons de premiação em saldo</h3><button class="primary" onclick="promoCouponEditor()">+ Novo cupom</button></div><p class="archive-note">Cupom fixo: valores mínimo e máximo iguais. Cupom variável: valor sorteado entre os valores definidos, uma vez por cliente. Cupons antigos sem validade ficam desativados até que você os edite.</p><div id="promoCouponEditor"></div>${rows.length?table(["Código","Mínimo","Máximo","Limite","Usos","Validade","Estado","Ação"],rows.map(x=>[esc(x.code),cash(x.min_cents),cash(x.max_cents),esc(x.max_uses),esc(x.uses),x.valid_until?esc(x.valid_until):"Definir validade",x.active?"Ativo":"Inativo",`<button class="btn" onclick="promoCouponEditor(${Number(x.id)})">Editar</button>`])):"Nenhum cupom."}</section>`+archiveSection("Histórico de cupons",history,["Código","Cliente","E-mail","Valor recebido","Data","Origem"],x=>[esc(x.code),esc(x.name),esc(x.email),cash(x.amount_cents),dateTime(x.created_at),x.source==="historical"?"Histórico anterior":x.source==="previous"?"Versão anterior":"Atual"]);
 }catch(e){if(container.isConnected)container.innerHTML=blank(esc(e.message))}
}
function promoCouponEditor(id){const x=promoCouponRows.find(r=>Number(r.id)===id)||{code:"",min_cents:100,max_cents:200,max_uses:100,valid_until:new Date(Date.now()+86400000*30).toISOString().slice(0,10),active:true};
 $("#promoCouponEditor").innerHTML=`<div class="edit-panel"><h3>${id?"Editar cupom":"Novo cupom"}</h3><form id="promoCouponForm" class="form-grid"><div class="field"><label>Código</label><input name="code" required minlength="3" maxlength="40" value="${esc(x.code)}"></div><div class="field"><label>Valor mínimo (R$)</label><input name="min" required type="number" min="0.01" step="0.01" value="${(x.min_cents/100).toFixed(2)}"></div><div class="field"><label>Valor máximo (R$)</label><input name="max" required type="number" min="0.01" step="0.01" value="${(x.max_cents/100).toFixed(2)}"></div><div class="field"><label>Limite total de uso</label><input name="max_uses" required type="number" min="1" max="1000000" value="${esc(x.max_uses)}"></div><div class="field"><label>Válido até</label><input name="valid_until" required type="date" value="${esc(x.valid_until)}"></div><div class="field"><label>Estado</label><select name="active"><option value="true" ${x.active?"selected":""}>Ativo</option><option value="false" ${!x.active?"selected":""}>Inativo</option></select></div><div class="wide"><button class="primary" type="submit">Salvar cupom</button> <button class="btn" type="button" onclick="$('#promoCouponEditor').innerHTML=''">Cancelar</button></div></form></div>`;
 submitLocked($("#promoCouponForm"),async b=>{await api(id?"/promo/coupons/"+id:"/promo/coupons",jsonOpts(id?"PUT":"POST",{...b,active:b.active==="true"}));toast("Cupom salvo.");go("adminCoupons")})
}
async function renderPromoCustomer(cid,gen){
 const el=$("#promoCustomer");if(!el)return;
 try{
 const [d,g]=await Promise.all([api("/promo/customers/"+cid),api("/game/customers/"+cid+"/points")]);
 if(page!=="customers"||gen!==renderGeneration||el!==$("#promoCustomer"))return;
 el.innerHTML=`<h3>Carteira e pontos do cliente</h3><div class="admin-wallet-grid"><div><small>Saldo disponível</small><strong>${cash(d.balance_cents)}</strong></div><div><small>Saldo de depósito</small><strong>${cash(d.purchase_balance_cents)}</strong></div><div><small>Pontos da roleta</small><strong>${esc(g.points)}</strong></div></div><form id="promoAdjust" class="form-grid"><div class="field"><label>O que alterar</label><select name="wallet"><option value="available">Saldo disponível</option><option value="purchase">Saldo de depósito</option><option value="points">Pontos da roleta</option></select></div><div class="field"><label>Operação</label><select name="action"><option value="credit">Adicionar</option><option value="debit">Remover</option></select></div><div class="field"><label id="adjustAmountLabel">Valor (R$)</label><input type="number" name="amount" min="0.01" step="0.01" required></div><div class="field"><label>Motivo da alteração</label><input name="reason" minlength="5" maxlength="300" required placeholder="Ex.: ajuste autorizado"></div><div class="wide"><button class="primary" type="submit">Salvar alteração</button></div></form>`+promoEntries(d);
 const form=$("#promoAdjust");form.elements.wallet.onchange=()=>{const points=form.elements.wallet.value==="points";$("#adjustAmountLabel").textContent=points?"Quantidade de pontos":"Valor (R$)";form.elements.amount.min=points?"1":"0.01";form.elements.amount.step=points?"1":"0.01";form.elements.amount.value=""};
 submitLocked(form,async b=>{const endpoint=b.wallet==="points"?"/game/customers/"+cid+"/points":"/promo/customers/"+cid;await api(endpoint,jsonOpts("POST",b));toast("Alteração salva.");await renderPromoCustomer(cid,gen)})
 }catch(e){if(el.isConnected)el.innerHTML=blank(esc(e.message))}
}

function couponForm(){
 return `<section class="coupon-page">
 <div class="coupon-page-top"><button class="btn coupon-back" type="button" onclick="go('profile')">‹ <span>Voltar</span></button><span class="coupon-mini-label">Cupons e benefícios</span></div>
 <section class="coupon-hero">
 <div class="coupon-glow"></div><div class="coupon-orbit orbit-a"></div><div class="coupon-orbit orbit-b"></div>
 <div class="coupon-hero-copy"><h1>Seu presente<span>.</span></h1><p>Tem um código? Resgate seu cupom aqui.</p></div>
 <div class="coupon-art" aria-hidden="true"><span class="coupon-spark spark-one">✦</span><span class="coupon-spark spark-two">✦</span><span class="coupon-spark spark-three">✧</span><span class="coupon-star star-one">✧</span><span class="coupon-star star-two">✦</span><div class="coupon-gift"><div class="gift-shadow"></div><div class="gift-body"></div><div class="gift-band"></div><div class="gift-lid"></div><div class="gift-bow"><i></i><i></i><b></b></div></div></div>
 <div class="coupon-hero-balance"><div><span>Saldo disponível</span><strong data-reward-balance aria-live="polite">Consultando…</strong><small>Saldo interno · Pagamentos ainda indisponíveis</small></div><i class="ui-ico wallet" aria-hidden="true"></i></div></section>
 <section class="coupon-redeem-card"><div class="coupon-card-icon">${ico("ticket")}</div><h2>Resgatar cupom</h2><p>Digite o código promocional para receber o benefício na sua conta.</p>
 <form id="promoRedeem"><div class="field"><label for="couponInput">Código do cupom</label><input id="couponInput" name="code" maxlength="40" minlength="3" required autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Digite seu código"></div><button class="primary coupon-submit" type="submit" ${user.preview?"disabled":""}>Resgatar agora <span aria-hidden="true">✦</span></button></form>
 <div id="couponResult" class="coupon-result" role="status" aria-live="polite">${user.preview?"Entre com uma conta de cliente para resgatar.":""}</div>
 <div class="coupon-note"><span aria-hidden="true">✓</span> Cada código válido pode ser resgatado uma vez por conta.</div></section>
 <button class="coupon-help" onclick="go('support')">${ico("headset")} Precisa de ajuda com seu cupom? <span>›</span></button></section>`
}
function wireCoupon(token){
 const result=$("#couponResult"),form=$("#promoRedeem");
 submitLocked(form,async b=>{
  result.className="coupon-result pending";result.textContent="Validando…";
  try{
   const r=await api("/promo/redeem",jsonOpts("POST",{code:b.code.trim()}));
   if(token!==renderGeneration)return;
   form.reset();result.className="coupon-result success";
   result.innerHTML="Cupom resgatado! + "+viewMoney(r.amount_cents);
   document.querySelector(".coupon-hero")?.classList.add("gift-redeemed");
   try{const d=await api("/demo-wallet");if(token===renderGeneration)showRewardBalance(d)}catch{}
  }catch(e){if(token===renderGeneration){result.className="coupon-result error";result.textContent=e.message}}
 });
}
async function renderCoupon(c,t){c.innerHTML=couponForm();wireCoupon(t);watchRewardBalance(t)}

let discountCouponRows=[];
async function renderDiscountCoupons(container,token){try{
 const rows=await api('/retail/discount-coupons');if(page!=='adminCoupons'||token!==renderGeneration||!container.isConnected)return;discountCouponRows=rows;
 container.innerHTML='<section class="panel archive-section"><div class="section-title"><h3>Cupons de desconto (%)</h3><button class="primary" onclick="discountCouponEditor()">+ Novo desconto</button></div><p class="archive-note">Desconto aplicado diretamente no preço do produto. Uma utilização por cliente, sem acumular com cupons VIP.</p><div id="discountEditor"></div>'+(rows.length?table(['Código','Desconto','Limite','Usos','Validade','Estado','Ação'],rows.map(x=>[esc(x.code),couponPct(x.discount_bps),esc(x.max_uses),esc(x.uses),esc(x.valid_until),x.active?'Ativo':'Inativo','<button class="btn" onclick="discountCouponEditor('+Number(x.id)+')">Editar</button>'])):blank('Nenhum desconto cadastrado.'))+'</section>';
 }catch(e){if(container.isConnected)container.innerHTML=blank(esc(e.message))}
}
function discountCouponEditor(id){const x=discountCouponRows.find(r=>Number(r.id)===id)||{code:'',discount_bps:1000,max_uses:100,valid_until:new Date(Date.now()+30*86400000).toISOString().slice(0,10),active:true};
 $('#discountEditor').innerHTML='<div class="edit-panel"><h3>'+(id?'Editar desconto':'Novo cupom percentual')+'</h3><form id="discountForm" class="form-grid"><div class="field"><label>Código</label><input name="code" required minlength="3" maxlength="40" value="'+esc(x.code)+'"></div><div class="field"><label>Desconto (%)</label><input name="percent" type="number" min="0.01" max="99.99" step="0.01" required value="'+(Number(x.discount_bps)/100).toFixed(2)+'"></div><div class="field"><label>Limite total de uso</label><input name="max_uses" type="number" min="1" max="1000000" required value="'+Number(x.max_uses)+'"></div><div class="field"><label>Válido até</label><input name="valid_until" type="date" required value="'+esc(x.valid_until)+'"></div><div class="field"><label>Estado</label><select name="active"><option value="true" '+(x.active?'selected':'')+'>Ativo</option><option value="false" '+(!x.active?'selected':'')+'>Inativo</option></select></div><div class="wide"><button class="primary" type="submit">Salvar desconto</button> <button type="button" class="btn" id="cancelDiscount">Cancelar</button></div></form></div>';
 $('#cancelDiscount').onclick=()=>$('#discountEditor').innerHTML='';
 submitLocked($('#discountForm'),async b=>{await api('/retail/discount-coupons'+(id?'/'+id:''),jsonOpts(id?'PUT':'POST',{...b,active:b.active==='true'}));toast('Cupom de desconto salvo.');go('adminCoupons')});
}
