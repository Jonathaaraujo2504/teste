/* Promotional credit, distinct from historical balances and external payments. */
let promoCouponRows=[];
const promoEntries=d=>archiveSection("Movimentações promocionais",d.entries,["Data","Motivo","Valor"],x=>[dateTime(x.created_at),esc(x.reason),cash(x.delta_cents)]);
function promoHero(d){return `<section class="wallet-card"><div class="wallet-shape"></div><div class="wallet-top"><span>Crédito promocional disponível</span>${ico("wallet")}</div><strong class="wallet-value">${cash(d.balance_cents)}</strong><small>Use em compras na loja · não sacável</small><div class="wallet-separator"></div><div class="wallet-actions"><button onclick="go('wallet')">${ico("wallet")} Carteira</button><button onclick="go('checkin')">${ico("calendar")} Check-in</button></div></section>`}
async function renderPromoWallet(c,token){
 c.innerHTML=blank("Carregando…");try{const [d,old]=await Promise.all([api("/promo/me"),api("/archive/me").catch(()=>null)]);if(page!=="wallet"||token!==renderGeneration)return;
 c.innerHTML=head("Carteira","Créditos promocionais da loja.")+promoHero(d)+`${couponForm()}`+promoEntries(d)+legacyHero(old)+`<button class="btn" onclick="go('archive')">Consultar histórico anterior</button>`;
 wireCoupon(token);
 }catch(e){if(page==="wallet"&&token===renderGeneration)c.innerHTML=blank(esc(e.message))}
}
async function renderPromoCoupons(container,token){try{const [rows,history]=await Promise.all([api("/promo/coupons"),api("/promo/redemptions")]);if(page!=="adminCoupons"||token!==renderGeneration||!container.isConnected)return;promoCouponRows=rows;
 container.innerHTML=`<section class="panel archive-section"><div class="section-title"><h3>Cupons de crédito promocional</h3><button class="primary" onclick="promoCouponEditor()">+ Novo cupom de crédito</button></div><p class="archive-note">Cupom fixo: valores mínimo e máximo iguais. Cupom variável: crédito sorteado entre os valores definidos, uma vez por cliente.</p><div id="promoCouponEditor"></div>${rows.length?table(["Código","Mínimo","Máximo","Limite","Usos","Validade","Estado","Ação"],rows.map(x=>[esc(x.code),cash(x.min_cents),cash(x.max_cents),esc(x.max_uses),esc(x.uses),esc(x.valid_until),x.active?"Ativo":"Inativo",`<button class="btn" onclick="promoCouponEditor(${Number(x.id)})">Editar</button>`])):"Nenhum cupom promocional."}</section>`+archiveSection("Histórico de resgates promocionais",history,["Código","Cliente","E-mail","Crédito recebido","Data"],x=>[esc(x.code),esc(x.name),esc(x.email),cash(x.amount_cents),dateTime(x.created_at)]);
 }catch(e){if(container.isConnected)container.innerHTML=blank(esc(e.message))}
}
function promoCouponEditor(id){const x=promoCouponRows.find(r=>Number(r.id)===id)||{code:"",min_cents:100,max_cents:200,max_uses:100,valid_until:new Date(Date.now()+86400000*30).toISOString().slice(0,10),active:true};
 $("#promoCouponEditor").innerHTML=`<div class="edit-panel"><h3>${id?"Editar cupom de crédito":"Novo cupom de crédito"}</h3><form id="promoCouponForm" class="form-grid"><div class="field"><label>Código</label><input name="code" required minlength="3" maxlength="40" value="${esc(x.code)}"></div><div class="field"><label>Valor mínimo (R$)</label><input name="min" required type="number" min="0.01" step="0.01" value="${(x.min_cents/100).toFixed(2)}"></div><div class="field"><label>Valor máximo (R$)</label><input name="max" required type="number" min="0.01" step="0.01" value="${(x.max_cents/100).toFixed(2)}"></div><div class="field"><label>Limite total de uso</label><input name="max_uses" required type="number" min="1" max="1000000" value="${esc(x.max_uses)}"></div><div class="field"><label>Válido até</label><input name="valid_until" required type="date" value="${esc(x.valid_until)}"></div><div class="field"><label>Estado</label><select name="active"><option value="true" ${x.active?"selected":""}>Ativo</option><option value="false" ${!x.active?"selected":""}>Inativo</option></select></div><div class="wide"><button class="primary" type="submit">Salvar cupom de crédito</button> <button class="btn" type="button" onclick="$('#promoCouponEditor').innerHTML=''">Cancelar</button></div></form></div>`;
 submitLocked($("#promoCouponForm"),async b=>{await api(id?"/promo/coupons/"+id:"/promo/coupons",jsonOpts(id?"PUT":"POST",{...b,active:b.active==="true"}));toast("Cupom promocional salvo.");go("adminCoupons")})
}
async function renderPromoCustomer(cid,gen){const el=$("#promoCustomer");if(!el)return;try{const d=await api("/promo/customers/"+cid);if(page!=="customers"||gen!==renderGeneration||el!==$("#promoCustomer"))return;el.innerHTML=`<div class="legacy-balance"><div><small>Crédito promocional do cliente</small><strong>${cash(d.balance_cents)}</strong></div><span class="shop-chip">Não sacável</span></div><form id="promoAdjust" class="form-grid"><div class="field"><label>Operação</label><select name="action"><option value="credit">Adicionar crédito</option><option value="debit">Remover crédito</option></select></div><div class="field"><label>Valor (R$)</label><input type="number" name="amount" min="0.01" step="0.01" required></div><div class="field wide"><label>Motivo da alteração</label><input name="reason" minlength="5" maxlength="300" required></div><div class="wide"><button class="primary" type="submit">Atualizar crédito promocional</button></div></form>`+promoEntries(d);
 submitLocked($("#promoAdjust"),async b=>{await api("/promo/customers/"+cid,jsonOpts("POST",b));toast("Crédito atualizado.");await renderPromoCustomer(cid,gen)})
 }catch(e){if(el.isConnected)el.innerHTML=blank(esc(e.message))}
}

let pendingDiscount="";
function couponForm(){
 return `<section class="panel archive-section redeemBox"><h3>Resgatar cupom</h3>
 <p>Cupons de crédito entram na carteira promocional. Descontos são aplicados ao comprar um produto.</p>
 <form id="promoRedeem"><div class="field"><label for="couponInput">Código do cupom</label>
 <input id="couponInput" name="code" maxlength="40" minlength="3" required autocomplete="off" placeholder="Digite seu código"></div>
 <button class="primary" type="submit" ${user.preview?"disabled":""}>Resgatar cupom</button></form>
 <div id="couponResult" role="status">${user.preview?"Entre com uma conta de cliente para resgatar.":""}</div></section>`
}
function wireCoupon(token){
 const result=$("#couponResult");
 submitLocked($("#promoRedeem"),async b=>{
  result.textContent="Validando…";
  try{
   const r=await api("/promo/redeem",jsonOpts("POST",{code:b.code.trim()}));
   if(token!==renderGeneration)return;
   $("#promoRedeem").reset();
   if(r.discount_cents){
    pendingDiscount=r.code;
    result.innerHTML=`Desconto de ${cash(r.discount_cents)}. O código será preenchido na próxima compra e validado ao criar o pedido. <button class="btn" onclick="go('products')">Ver loja</button>`;
   }else{
    toast("Cupom resgatado! + "+cash(r.amount_cents));
    go(page);
   }
  }catch(e){if(token===renderGeneration)result.textContent=e.message}
 });
}
async function renderCoupon(c,t){
 c.innerHTML=couponForm()+'<section id="promoSummary"></section>';
 wireCoupon(t);
 try{
  const d=await api("/promo/me");
  if(t===renderGeneration)$("#promoSummary").innerHTML=promoHero(d)+promoEntries(d);
 }catch(e){if(t===renderGeneration)$("#promoSummary").textContent=e.message}
}
