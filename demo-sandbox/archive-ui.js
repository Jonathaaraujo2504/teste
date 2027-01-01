/* Registros anteriores, somente consulta. */
const legacyMoney=n=>n===null||n===undefined?"Sem registro":new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(n)/100);
// Customer-facing conversion only. Monetary records remain integer BRL cents.
function moneyPresentation(cents){
 if(typeof user==="undefined"||user?.role!=="customer"||typeof balancePresentation!=="function")return null;
 return balancePresentation(cents,siteConfig.display_usd_brl,displayCurrency,clientLocale);
}
function viewMoneyText(cents){return moneyPresentation(cents)?.amount??legacyMoney(cents)}
function viewMoney(cents){
 const result=moneyPresentation(cents);
 if(!result)return legacyMoney(cents);
 return '<span class="display-money" data-money-cents="'+Number(cents)+'" data-no-translate>'+result.amount+'</span>';
}
function setMoneyDisplay(el,cents){if(el)el.innerHTML=viewMoney(cents)}
const legacyStatus=s=>({pending:"Pendente",paid:"Pago (registrado)",cancelled:"Cancelado",completed:"Concluído",shipped:"Enviado"}[s]||esc(s));
const legacyEntry=k=>({checkin:"Check-in",coupon:"Cupom",withdrawal:"Solicitação de saque",refund:"Estorno"}[k]||esc(k));
// Only show zero without a balance row when the historical sources were located
// and contain no records for this account. Never change the stored amount.
function legacyBalanceView(d){
 if(!d)return {display:"Consulta indisponível",note:"Não foi possível consultar os registros"};
 if(d.legacy_balance_cents!==null&&d.legacy_balance_cents!==undefined)
  return {display:viewMoney(d.legacy_balance_cents),note:"Registro anterior · somente consulta"};
 const flags=["wallets","entries","checkin","coupons","redemptions","withdrawals","orders","items"];
 const lists=["entries","checkins","redemptions","withdrawals","orders"];
 const noHistory=flags.every(k=>d.tables?.[k]===true)&&lists.every(k=>Array.isArray(d[k])&&d[k].length===0);
 return noHistory
  ? {display:viewMoney(0),note:"Nenhum saldo anterior registrado · somente consulta"}
  : {display:"Saldo não localizado",note:"Verifique os registros com a administração"};
}
function legacyHero(d){
 const {display,note}=legacyBalanceView(d);
 return `<section class="wallet-card"><div class="wallet-shape"></div><div class="wallet-top"><span>Saldo registrado</span>${ico("wallet")}</div><strong class="wallet-value">${display}</strong><small>${note}</small><div class="wallet-separator"></div><div class="wallet-actions"><button onclick="go('archive')">${ico("orders")} Ver extrato anterior</button><button onclick="go('support')">${ico("headset")} Suporte</button></div></section>`;
}
const archiveSection=(title,rows,labels,mapper,available=true)=>`<section class="panel archive-section"><h3>${title}</h3>${!available?'<div class="empty">Tabela antiga não localizada neste banco.</div>':rows.length?table(labels,rows.map(mapper)):'<div class="empty">Nenhum registro localizado.</div>'}</section>`;
function archiveDetail(d){
 const t=d.tables;
 return `<div class="legacy-balance"><div><small>Saldo registrado no sistema anterior</small><strong>${legacyBalanceView(d).display}</strong><small>${legacyBalanceView(d).note}</small></div><span class="shop-chip">Somente consulta</span></div>
 <p class="archive-note">Este valor é o saldo registrado no banco anterior, não uma confirmação de disponibilidade bancária. Os registros originais permanecem em reais. A conversão é apenas visual. Se houver divergência, preserve o extrato e confira os registros com a administração.</p>
 ${archiveSection("Extrato anterior",d.entries,["Data","Movimentação","Valor"],x=>[dateTime(x.created_at),legacyEntry(x.category),viewMoney(x.delta_cents)],t.entries)}
 ${archiveSection("Check-ins realizados",d.checkins,["Data","Dia do ciclo","Valor registrado"],x=>[esc(x.claim_date),esc(x.cycle_day),viewMoney(x.amount_cents)],t.checkin)}
 ${archiveSection("Cupons resgatados",d.redemptions,["Data","Código","Valor registrado"],x=>[dateTime(x.created_at),esc(x.code),viewMoney(x.amount_cents)],t.redemptions&&t.coupons)}
 ${archiveSection("Saques anteriores",d.withdrawals,["Solicitado","Bruto","Taxa","Líquido","Estado registrado"],x=>[dateTime(x.created_at),viewMoney(x.amount_cents),viewMoney(x.fee_cents),viewMoney(x.net_cents),legacyStatus(x.status)],t.withdrawals)}
 ${archiveSection("Pedidos anteriores",d.orders,["Pedido","Data","Itens","Total anterior","Estado"],x=>["#"+esc(x.id),dateTime(x.created_at),esc(x.items.map(i=>i.name+" × "+i.quantity).join(", ")),x.total==null||x.total===""?"Sem registro":viewMoney(Math.round(Number(x.total)*100)),legacyStatus(x.status)],t.orders&&t.items)}
 <p class="archive-note">Mostrando até ${d.limit} registros recentes por seção. Nenhum dado foi alterado.</p>`;
}
async function renderArchive(c,token){
 c.innerHTML='<div class="empty">Consultando registros…</div>';
 const same=()=>page==="archive"&&token===renderGeneration;
 try{
  if(user.role==="admin"){
   const d=await api("/admin/archive");if(!same())return;
   c.innerHTML=head("Histórico anterior","Consulta dos registros antigos em reais.")+
   (!d.tables.wallets?'<div class="legacy-warning">A tabela de saldos antigos não foi localizada neste banco. Confira se a aplicação está conectada ao mesmo PostgreSQL anterior.</div>':'')+
   `<div id="archiveDetail"></div><div class="panel"><div class="field"><label>Buscar cliente</label><input id="archiveSearch" placeholder="Nome ou e-mail"></div><div id="archiveTable"></div></div>`;
   const paint=()=>{const q=$("#archiveSearch").value.toLowerCase(),rows=d.customers.filter(x=>(x.name+" "+x.surname+" "+x.email).toLowerCase().includes(q));$("#archiveTable").innerHTML=rows.length?table(["Cliente","E-mail","Saldo antigo registrado","Check-ins","Cupons","Saques pendentes (registros)","Histórico"],rows.map(x=>[esc(x.name+" "+(x.surname||"")),esc(x.email),legacyMoney(x.legacy_balance_cents),esc(x.checkins??"—"),esc(x.redemptions??"—"),esc(x.legacy_pending_count??"—"),`<button class="btn" onclick="openArchive(${Number(x.id)})">Consultar</button>`])):'<div class="empty">Nenhum cliente localizado.</div>'};$("#archiveSearch").oninput=paint;paint();
  }else{
   const d=await api("/archive/me");if(!same())return;
   c.innerHTML=head("Histórico anterior","Consulte os dados da carteira e dos pedidos antigos.")+archiveDetail(d);
  }
 }catch(e){if(same())c.innerHTML=blank(esc(e.message)+"<p>Não foi possível verificar os registros antigos. Tente novamente.</p>")}
}
async function openArchive(id){
 const gen=renderGeneration;
 try{const d=await api("/admin/archive/"+id);if(page!=="archive"||gen!==renderGeneration)return;
 $("#archiveDetail").innerHTML=`<div class="panel archive-detail"><div class="section-title"><h2>${esc(d.profile.name+" "+(d.profile.surname||""))}</h2><button class="btn" onclick="$('#archiveDetail').innerHTML=''">Fechar</button></div>${archiveDetail(d)}</div>`;$("#archiveDetail").scrollIntoView({behavior:"smooth",block:"start"});
 }catch(e){toast(e.message)}
}

const archiveAdminPages={
 adminCheckin:{section:"checkin",title:"Check-in",headers:["Cliente","E-mail","Data","Dia do ciclo","Valor registrado"],row:x=>[esc(x.name),esc(x.email),esc(x.claim_date),esc(x.cycle_day),viewMoney(x.amount_cents)]},
 adminCoupons:{section:"coupons",title:"Cupons",headers:["Código","Tipo anterior","Valor mínimo","Valor máximo","Limite anterior","Usos registrados","Estado anterior"],row:x=>[esc(x.code),x.mode==="fixed"?"Fixo":"Variável",legacyMoney(x.min_cents),legacyMoney(x.max_cents),esc(x.max_uses),esc(x.uses??"—"),x.active?"Ativo (registro)":"Inativo"]},
 adminWithdrawals:{section:"withdrawals",title:"Saques pendentes",headers:["Solicitação","Cliente","Data","Bruto","Taxa","Líquido","Estado registrado"],row:x=>["#"+esc(x.id),esc(x.name),dateTime(x.created_at),viewMoney(x.amount_cents),viewMoney(x.fee_cents),viewMoney(x.net_cents),legacyStatus(x.status)]},
 referral:{section:"referrals",title:"Indique e ganhe",headers:["Cliente","E-mail","Código anterior","Indicado por","Cadastro"],row:x=>[esc(x.name),esc(x.email),esc(x.referral_code||"—"),esc(x.referred_by_name||"—"),dateTime(x.created_at)]},
 commissions:{section:"commissions",title:"Comissões",headers:["Registro","Cliente","Pedido","Valor original registrado","Estado","Data"],row:x=>["#"+esc(x.id),esc(x.name||"—"),"#"+esc(x.order_id),esc(x.amount),legacyStatus(x.status),dateTime(x.created_at)]}
};
async function renderArchiveAdmin(c,requested,token){
 const same=()=>page===requested&&token===renderGeneration;
 const spec=archiveAdminPages[requested];
 if(user?.role!=="admin"){c.innerHTML=blank("Acesso restrito.");return}
 c.innerHTML=blank("Consultando registros…");
 try{
  const d=await api("/admin/archive/section/"+spec.section);
  if(!same())return;
  c.innerHTML=head(spec.title,"Histórico anterior · somente consulta")+
   (requested==="adminWithdrawals"?'<div class="legacy-banner"><div><strong>Solicitações anteriores</strong><small>Pendentes aparecem primeiro. Nenhuma aprovação ou cancelamento é executado nesta tela.</small></div></div>':"")+
   archiveSection("Registros",d.rows,spec.headers,spec.row,d.available)+
   '<p class="archive-note">Até 500 registros recentes. Nenhum dado foi alterado.</p>';
 }catch(e){if(same())c.innerHTML=blank(esc(e.message)+'<p><button class="btn" onclick="render()">Tentar novamente</button></p>')}
}
