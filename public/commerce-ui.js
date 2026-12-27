/* Checkout in BRL, discounts, attendance and documented payment reconciliation. */
const cash=n=>legacyMoney(n);
const retailStatus=s=>({pending_payment:"Registro antigo não concluído",paid:"Compra concluída",cancelled:"Cancelado",active:"Ativo",ended:"Encerrado"}[s]||esc(s));
let retailCoupons=[],retailOrderRows=[],retailRequestKeys=new Map();
const jsonOpts=(method,value)=>({method,body:JSON.stringify(value)});
const formData=e=>Object.fromEntries(new FormData(e.target));
function submitLocked(form,fn){form.onsubmit=async e=>{e.preventDefault();const button=form.querySelector('button[type="submit"],button:not([type])');if(button?.disabled)return;if(button)button.disabled=true;try{await fn(formData(e))}catch(err){toast(err.message)}finally{if(button)button.disabled=false}}}
let retailBusy=false;
async function buyRetail(id,button){
 const p=shopProducts.find(x=>Number(x.id)===id);if(!p||retailBusy||user.preview)return;
 const gen=renderGeneration,uid=user.id,price=Math.round(Number(p.price)*100),keyId=uid+":"+id+":"+price;
 const key=retailRequestKeys.get(keyId)||crypto.randomUUID();retailRequestKeys.set(keyId,key);
 retailBusy=true;if(button){button.disabled=true;button.textContent="Comprando…"};if($("#checkoutEditor"))$("#checkoutEditor").innerHTML="";
 try{
  const order=await api("/retail/orders",jsonOpts("POST",{product_id:id,expected_price_cents:price,request_id:key}));
  retailRequestKeys.delete(keyId);
  if(user?.id===uid&&renderGeneration===gen){go("owned");const unlock=()=>{if(typeof checkRivalUnlock==="function"&&user?.id===uid)checkRivalUnlock(uid);if(typeof refreshVipBadge==="function"&&user?.id===uid)refreshVipBadge(renderGeneration)};if(typeof feedbackPurchase==="function"&&order?.status==="paid"){feedbackPurchase(order,p,unlock)}else{toast("Compra realizada! Produto ativo.");unlock()}}
 }catch(e){if(user?.id===uid&&renderGeneration===gen&&$("#checkoutEditor")){$("#checkoutEditor").innerHTML='<div class="panel edit-panel" role="alert">'+esc(e.message)+' <button class="btn" onclick="openWalletOperation(\'deposit\')">Depositar</button></div>';toast(e.message)}}
 finally{retailBusy=false;if(button?.isConnected){button.disabled=false;button.innerHTML="Comprar "+ico("cart")}}
}
function retailCard(o){
 const paid=o.status==="paid";
 return `<article class="shop-order-card"><div class="shop-card-main"><span class="shop-product-icon">${ico("orders")}</span><div><span class="shop-chip">${retailStatus(o.access_status||o.status)}</span><h3>${esc(o.product_name)}</h3><span class="shop-muted">Compra #${esc(o.id)} · ${dateTime(o.created_at)}</span></div></div><div class="shop-order-info"><div><small>Valor da compra</small><strong>${viewMoney(o.total_cents)}</strong>${Number(o.wallet_paid_cents)>0?"<small>Pago com saldo da loja</small>":""}${paid?`<small>Validade até</small><strong>${dateTime(o.expires_at)}</strong>`:""}</div>${o.access_status==="active"?timer({...o,created_at:o.paid_at}):""}</div>${paid?'<button class="btn" onclick="go(\'owned\')">Ver meus produtos</button>':'<small>Registro anterior · somente consulta</small>'}</article>`;
}
async function renderRetailOrders(c,token){
 const same=()=>page==="orders"&&token===renderGeneration;c.innerHTML=blank("Carregando…");
 try{const [rows,old]=await Promise.all([api("/retail/orders"),api("/orders")]);if(!same())return;retailOrderRows=rows.filter(o=>o.status==="paid");
 const historical=rows.filter(o=>o.status!=="paid");
 if(user.role==="admin"){
 c.innerHTML=head("Compras","Compras concluídas automaticamente com o saldo da loja.")+`<div class="panel">${retailOrderRows.length?table(["Compra","Cliente","Produto","Total","Status","Data"],retailOrderRows.map(o=>["#"+esc(o.id),esc(o.customer),esc(o.product_name),viewMoney(o.total_cents),retailStatus(o.access_status),dateTime(o.paid_at)])):"Nenhuma compra concluída."}</div>`+archiveSection("Registros antigos · somente consulta",historical,["Pedido","Cliente","Produto","Valor","Estado"],o=>["#"+esc(o.id),esc(o.customer),esc(o.product_name),viewMoney(o.total_cents),retailStatus(o.status)])+`<div class="panel archive-section"><h3>Registros anteriores</h3>${old.length?table(["Pedido","Cliente","Produto","Validade"],old.map(o=>["#"+esc(o.id),esc(o.customer),esc(o.product_name),dateTime(o.expires_at)])):"Nenhum registro."}<p><button class="btn" onclick="go('archive')">Consultar histórico anterior</button></p></div>`;
 }else{
 c.innerHTML=shopNavigation("orders")+head("Meus pedidos","Compras concluídas e registros anteriores.")+`<div class="shop-tabs" id="retailTabs">${["Todos","Ativos","Encerrados"].map((x,i)=>`<button data-index="${i}" onclick="paintRetailOrders(${i})">${x}</button>`).join("")}</div><div class="shop-grid" id="retailList"></div><section class="account-group"><h2>Registros anteriores · somente consulta</h2>${historical.length?historical.map(retailCard).join(""):""}${old.length?old.map(orderCard).join(""):blank("Nenhum registro anterior.")}<button class="btn" onclick="go('archive')">Histórico anterior</button></section>`;paintRetailOrders(0)}
 }catch(e){if(same())c.innerHTML=blank(esc(e.message))}
}
function paintRetailOrders(i){const filter=[null,"active","ended"][i];$("#retailList").innerHTML=retailOrderRows.filter(o=>!filter||o.access_status===filter).map(retailCard).join("")||blank("Nenhuma compra nesta situação.");$$("#retailTabs button").forEach((b,j)=>b.classList.toggle("selected",i===j));stopStoreClock();updateTimers();shopClock=setInterval(updateTimers,1000)}
async function renderRetailCoupons(c,token){const same=()=>page==="adminCoupons"&&token===renderGeneration;c.innerHTML=blank("Carregando…");try{const old=await api("/admin/archive/section/coupons").catch(()=>({available:false,rows:[]}));if(!same())return;
 c.innerHTML=head("Cupons","Cupons adicionam saldo à carteira.")+`<div id="promoCoupons"></div>`+archiveSection("Cupons anteriores · somente consulta",old.rows,archiveAdminPages.adminCoupons.headers,archiveAdminPages.adminCoupons.row,old.available);await renderPromoCoupons($("#promoCoupons"),token)
 }catch(e){if(same())c.innerHTML=blank(esc(e.message))}}
async function renderRetailCheckin(c,requested,token){const admin=requested==="adminCheckin",same=()=>page===requested&&token===renderGeneration;c.innerHTML=blank("Carregando…");try{const d=await api(admin?"/retail/checkin":"/retail/checkin/me");if(!same())return;const x=d.config;
 if(admin){const old=await api("/admin/archive/section/checkin").catch(()=>({available:false,rows:[]}));if(!same())return;c.innerHTML=head("Check-in","Configure o ciclo e a recompensa em saldo.")+`<div class="panel"><form id="checkConfig" class="form-grid"><div class="wide cycleSummary">${!x.active?"Check-in desativado.":x.cycle_day>x.days?"O ciclo terminou.":x.cycle_day<1?"Ciclo agendado.":"Ciclo em andamento."} <button type="button" class="btn" id="renewCycle">Ativar a partir de hoje</button> Salve para confirmar.</div><div class="field"><label>Início do ciclo</label><input name="start_date" type="date" required value="${esc(x.start_date)}"></div><div class="field"><label>Duração (dias)</label><input name="days" type="number" min="1" max="90" required value="${esc(x.days)}"></div><div class="field"><label>Recompensa diária (R$)</label><input name="reward" type="number" min="0" step="0.01" required value="${(Number(x.reward_cents||0)/100).toFixed(2)}"></div><div class="field"><label>Horário inicial</label><input type="time" name="opens" required value="${esc(x.opens)}"></div><div class="field"><label>Horário final</label><input type="time" name="closes" required value="${esc(x.closes)}"></div><div class="field"><label>Estado</label><select name="active"><option value="true" ${x.active?"selected":""}>Ativo</option><option value="false" ${!x.active?"selected":""}>Inativo</option></select></div><div class="wide"><p class="archive-note">Horário de Brasília (America/Sao_Paulo).</p><button class="primary" type="submit">Salvar configuração</button></div></form></div>`+archiveSection("Participações",d.rows,["Cliente","E-mail","Dia","Registro"],k=>[esc(k.name),esc(k.email),esc(k.day),dateTime(k.created_at)])+archiveSection("Check-ins anteriores · somente consulta",old.rows,archiveAdminPages.adminCheckin.headers,archiveAdminPages.adminCheckin.row,old.available);$("#renewCycle").onclick=()=>{const f=$("#checkConfig").elements;f.start_date.value=x.today;f.active.value="true";f.opens.value="00:00";f.closes.value="23:59"};submitLocked($("#checkConfig"),async b=>{await api("/retail/checkin",jsonOpts("PUT",{...b,active:b.active==="true"}));toast("Configuração salva.");go("adminCheckin")});if(typeof appendVipCheckin==="function")appendVipCheckin(c,d.vip_levels)}
 else{
  const used=d.rows.some(r=>r.day===x.today);
  const reason=checkinReason(x,used);
  c.innerHTML=head("Check-in diário","Horário de Brasília · "+x.opens+" às "+x.closes)+`
  <div class="wallet-card attendance"><div class="wallet-top">Recompensa por dia</div>
  <strong class="wallet-value">${viewMoney(x.reward_cents||0)}</strong>
  <p>${d.rows.length} de ${x.days} presenças · Início em ${esc(x.start_date.split("-").reverse().join("/"))}</p>
  <div class="wallet-actions"><button ${reason?"disabled":""} onclick="claimRetailCheckin(this)">${esc(reason||"Fazer check-in")}</button></div></div>
  <section class="panel archive-section"><h3>Histórico do ciclo</h3>${d.rows.length?table(["Data"],d.rows.map(r=>[esc(r.day.split("-").reverse().join("/"))])):"Nenhuma participação neste ciclo."}</section>`;
  stopStoreClock();
  shopClock=setTimeout(()=>{if(same()&& !$("#content .attendance button")?.dataset.busy)renderRetailCheckin(c,requested,token)},30000);
 }
 }catch(e){if(same())c.innerHTML=blank(esc(e.message)+'<p><button class="btn" onclick="go(page)">Tentar novamente</button></p>')}}
function checkinReason(x,used){
 if(user.preview)return "Entre como cliente para participar";
 if(used)return "Check-in de hoje registrado";
 if(!x.active)return "Check-in desativado pelo administrador";
 if(+x.cycle_day<1)return "Aguarde o início do ciclo";
 if(+x.cycle_day>+x.days)return "Ciclo encerrado";
 if(x.now_time<x.opens)return "Abre às "+x.opens;
 if(x.now_time>x.closes)return "Horário de hoje encerrado";
 return "";
}
async function claimRetailCheckin(button){
 if(button.disabled)return;
 const t=renderGeneration;
 button.disabled=true;button.dataset.busy="1";
 try{
  const r=await api("/retail/checkin/me",jsonOpts("POST",{}));
  if(t===renderGeneration)toast("Check-in registrado!"+(r.reward_cents?" + "+viewMoneyText(r.reward_cents):""));
 }catch(e){if(t===renderGeneration)toast(e.message)}
 finally{if(t===renderGeneration)go("checkin")}
}
async function renderPaymentNotes(cid,gen){const el=$("#paymentNotes");if(!el)return;try{const [d,old]=await Promise.all([api("/retail/customers/"+cid+"/payments"),api("/admin/archive/"+cid)]);if(page!=="customers"||gen!==renderGeneration||el!==$("#paymentNotes"))return;el.innerHTML=`<div class="legacy-balance"><div><small>Saldo histórico registrado</small><strong>${legacyBalanceView(old).display}</strong></div><span class="shop-chip">Somente consulta</span></div>`+archiveSection("Registros antigos de pagamento",d.orders,["Pedido","Produto","Valor registrado"],o=>["#"+esc(o.id),esc(o.product_name),cash(o.recorded_cents)])+archiveSection("Correções antigas",d.notes,["Pedido","Anterior","Corrigido","Data"],n=>["#"+esc(n.order_id),cash(n.old_cents),cash(n.new_cents),dateTime(n.created_at)])}catch(e){if(el===$("#paymentNotes"))el.innerHTML=blank(esc(e.message))}}
