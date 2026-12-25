/* Archived values are historical records, not newly issued credits or payout instructions. */
const legacyMoney=n=>n===null||n===undefined?"Sem registro":new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(n)/100);
const legacyStatus=s=>({pending:"Pendente",paid:"Pago (registrado)",cancelled:"Cancelado",completed:"Concluído",shipped:"Enviado"}[s]||esc(s));
const legacyEntry=k=>({checkin:"Check-in",coupon:"Cupom",withdrawal:"Solicitação de saque",refund:"Estorno"}[k]||esc(k));
function legacyBanner(d){
 const balance=d?d.legacy_balance_cents:null;
 const display=balance===null||balance===undefined?(d?"Sem saldo antigo localizado":"Consultar saldo anterior"):legacyMoney(balance);
 return `<div class="legacy-banner"><div><small>Saldo registrado anteriormente · BRL</small><strong>${display}</strong><small>Separado dos créditos da loja; não convertido nem alterado.</small></div><button type="button" class="btn" onclick="go('archive')">Histórico anterior ›</button></div>`;
}
const archiveSection=(title,rows,labels,mapper,available=true)=>`<section class="panel archive-section"><h3>${title}</h3>${!available?'<div class="empty">Tabela antiga não localizada neste banco.</div>':rows.length?table(labels,rows.map(mapper)):'<div class="empty">Nenhum registro localizado.</div>'}</section>`;
function archiveDetail(d){
 const t=d.tables;
 return `<div class="legacy-balance"><div><small>Saldo registrado no sistema anterior</small><strong>${legacyMoney(d.legacy_balance_cents)}</strong></div><span class="shop-chip">Somente consulta</span></div>
 <p class="archive-note">Este valor é o saldo registrado no banco anterior, não uma confirmação de disponibilidade bancária. Não foi convertido em créditos. Se houver divergência, preserve o extrato e confira os registros com a administração.</p>
 ${archiveSection("Extrato anterior",d.entries,["Data","Movimentação","Valor"],x=>[dateTime(x.created_at),legacyEntry(x.category),legacyMoney(x.delta_cents)],t.entries)}
 ${archiveSection("Check-ins realizados",d.checkins,["Data","Dia do ciclo","Valor registrado"],x=>[esc(x.claim_date),esc(x.cycle_day),legacyMoney(x.amount_cents)],t.checkin)}
 ${archiveSection("Cupons resgatados",d.redemptions,["Data","Código","Valor registrado"],x=>[dateTime(x.created_at),esc(x.code),legacyMoney(x.amount_cents)],t.redemptions&&t.coupons)}
 ${archiveSection("Saques anteriores",d.withdrawals,["Solicitado","Bruto","Taxa","Líquido","Estado registrado"],x=>[dateTime(x.created_at),legacyMoney(x.amount_cents),legacyMoney(x.fee_cents),legacyMoney(x.net_cents),legacyStatus(x.status)],t.withdrawals)}
 ${archiveSection("Pedidos anteriores",d.orders,["Pedido","Data","Itens","Total anterior","Estado"],x=>["#"+esc(x.id),dateTime(x.created_at),esc(x.items.map(i=>i.name+" × "+i.quantity).join(", ")),esc(x.total),legacyStatus(x.status)],t.orders&&t.items)}
 <p class="archive-note">Mostrando até ${d.limit} registros recentes por seção. Nenhum dado foi alterado.</p>`;
}
async function renderArchive(c,token){
 c.innerHTML='<div class="empty">Consultando registros…</div>';
 const same=()=>page==="archive"&&token===renderGeneration;
 try{
  if(user.role==="admin"){
   const d=await api("/admin/archive");if(!same())return;
   c.innerHTML=head("Histórico anterior","Consulta dos registros antigos, separada dos novos créditos.")+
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
