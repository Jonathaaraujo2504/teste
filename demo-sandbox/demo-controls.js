let demoActiveTab='accounts';
function demoMenu(tab){
 const e=document.getElementById('sandboxTools'),launch=document.getElementById('demoLaunch');
 if(!e.hidden&&!tab){e.hidden=true;launch.setAttribute('aria-expanded','false');return}
 if(tab)demoActiveTab=tab;e.hidden=false;launch.setAttribute('aria-expanded','true');demoDraw();
}
function demoClose(){const e=document.getElementById('sandboxTools');e.hidden=true;document.getElementById('demoLaunch').setAttribute('aria-expanded','false')}
function demoToggleRole(){
 const current=demoCurrent();if(current?.role==='admin'){const last=Number(sessionStorage.getItem('demo-last-client'))||471205;demoSwitch(demoAccounts().some(x=>x.id===last&&!x.blocked)?last:471205)}else{if(current?.id)sessionStorage.setItem('demo-last-client',String(current.id));demoSwitch(100001)}
}
function demoOpen(pageName,role){
 const current=demoCurrent();demoClose();
 if(current?.role===role){go(pageName);return}
 const target=role==='admin'?100001:(Number(sessionStorage.getItem('demo-last-client'))||471205);
 if(current?.role==='customer')sessionStorage.setItem('demo-last-client',String(current.id));
 if(!demoAccounts().some(x=>x.id===target&&!x.blocked)){toast('Escolha uma conta de teste desbloqueada.');return}
 sessionStorage.setItem('demo-next-page',pageName);demoSwitch(target)
}
function demoDayAction(){demoDay();if(typeof toast==='function')toast('Um dia de teste avançado.')}
function demoDraw(){
 const e=document.getElementById('sandboxTools'),active=demoCurrent(),isAdmin=active?.role==='admin';
 const tabs=[['accounts','Contas'],['payments','Pagamentos'],['scenarios','Cenários']];
 let body='';
 if(demoActiveTab==='accounts'){
  body='<p class="sandbox-caption">Alterne entre os perfis sem usar sua conta real.</p>'+demoAccounts().map(x=>'<button type="button" class="sandbox-account '+(x.role==='admin'?'admin':'')+'" data-demo-account="'+Number(x.id)+'" '+(x.blocked?'disabled':'')+'><span class="sandbox-avatar">'+esc(x.role==='admin'?'AD':x.name.slice(0,2).toUpperCase())+'</span><span class="sandbox-person"><strong>'+esc(x.name)+'</strong><small>#'+Number(x.id)+' · '+(x.role==='admin'?'Administrador':'Cliente')+'</small></span>'+(x.id===active?.id?'<span class="sandbox-state">Ativo</span>':x.blocked?'<span class="sandbox-state">Bloqueado</span>':'')+'</button>').join('')+'<button class="sandbox-action primary sandbox-full" type="button" onclick="demoSignup()">Simular novo cadastro</button>';
 }else if(demoActiveTab==='payments'){
  body='<p class="sandbox-caption">Pix: depósito R$ 25 / saque R$ 30. USDT: mínimo 20 (R$ 108,40 na cotação de teste). Taxa de saque: 10%.</p>';
  if(isAdmin||!active)body+='<button type="button" class="sandbox-action primary sandbox-full" onclick="demoToggleRole()">Acessar conta de cliente para simular</button>';
  else body+='<div class="sandbox-fields"><label>Valor em R$<input id="simAmount" type="number" min="1" max="99999" step="0.01" value="150.00"></label><label>Método<select id="simMethod"><option value="pix">Pix</option><option value="usdt">USDT (teste)</option></select></label></div><div class="sandbox-grid"><button class="sandbox-action primary" onclick="demoPay(\'deposit\',false)">Criar depósito<small>Aguardando confirmação</small></button><button class="sandbox-action secondary" onclick="demoPay(\'deposit\',true)">Confirmar depósito<small>Crédito fictício automático</small></button><button class="sandbox-action" onclick="demoPay(\'withdraw\',false)">Solicitar saque<small>Retém bruto · envia 90%</small></button><button class="sandbox-action" onclick="demoOpen(\'wallet\',\'customer\')">Abrir carteira<small>Ver saldo e histórico</small></button></div><p id="simStatus" class="sandbox-msg" role="status"></p>';
  body+='<div class="sandbox-subhead">Painel administrativo</div><div class="sandbox-grid"><button class="sandbox-action" onclick="demoOpen(\'siteFinance\',\'admin\')">Financeiro geral<small>Entradas e saídas</small></button><button class="sandbox-action secondary" onclick="demoFinanceExample()">Gerar exemplo<small>Dados financeiros fictícios</small></button><button class="sandbox-action" onclick="demoOpen(\'adminWithdrawals\',\'admin\')">Saques<small>Aprovar ou recusar</small></button><button class="sandbox-action" onclick="demoOpen(\'demoDeposits\',\'admin\')">Depósitos<small>Conferir pagamentos</small></button></div>';
 }else{
  body='<p class="sandbox-caption">Teste a passagem do tempo, o cadastro, o catálogo e os relatórios.</p><div class="sandbox-grid"><button class="sandbox-action primary" onclick="demoDayAction()">Avançar 1 dia<small>Simular meia-noite</small></button><button class="sandbox-action" onclick="demoSignup()">Novo cadastro<small>Cliente fictício</small></button><button class="sandbox-action" onclick="demoOpen(\'products\',\'customer\')">Catálogo<small>Produtos e compras</small></button><button class="sandbox-action" onclick="demoOpen(\'game\',\'customer\')">Jogos<small>Saldo simulado</small></button><button class="sandbox-action" onclick="demoOpen(\'adminGame\',\'admin\')">Financeiro dos jogos<small>Filtros por período</small></button><button class="sandbox-action" onclick="demoOpen(\'customers\',\'admin\')">Clientes<small>Gestão e bloqueios</small></button></div><button class="sandbox-action danger sandbox-full" onclick="demoReset()">Reiniciar dados da demonstração</button>';
 }
 e.innerHTML='<header class="sandbox-head"><div><h2>Central de simulação</h2><div class="sandbox-status"><i></i> Dados fictícios · ambiente isolado</div></div><button class="sandbox-close" aria-label="Fechar" onclick="demoClose()">×</button></header><nav class="sandbox-tabs" aria-label="Opções de simulação">'+tabs.map(([k,label])=>'<button type="button" class="'+(k===demoActiveTab?'selected':'')+'" aria-pressed="'+(k===demoActiveTab)+'" data-demo-tab="'+k+'">'+label+'</button>').join('')+'</nav><div>'+body+'</div>';
 e.querySelectorAll('[data-demo-tab]').forEach(x=>x.onclick=()=>demoMenu(x.dataset.demoTab));e.querySelectorAll('[data-demo-account]').forEach(x=>x.onclick=()=>{const id=Number(x.dataset.demoAccount);if(demoAccounts().find(a=>a.id===id)?.role==='customer')sessionStorage.setItem('demo-last-client',String(id));demoSwitch(id)});
}
let demoPayBusy=false;
async function demoPay(kind,confirmDeposit){
 if(demoPayBusy||demoCurrent()?.role!=='customer')return;const el=document.getElementById('simAmount'),status=document.getElementById('simStatus');if(!el||!el.reportValidity())return;
 demoPayBusy=true;const buttons=[...document.querySelectorAll('#sandboxTools .sandbox-action')];buttons.forEach(b=>b.disabled=true);
 try{
 const r=await api('/payments/'+(kind==='deposit'?'deposits':'withdrawals'),{method:'POST',body:JSON.stringify({amount:el.value,method:document.getElementById('simMethod').value,request_id:crypto.randomUUID(),pix_key:'DESTINO-FICTICIO'})});
 if(kind==='deposit'&&confirmDeposit)await api('/demo/confirm/'+r.id,{method:'POST',body:'{}'});
 const msg=kind==='withdraw'?'Saque fictício solicitado. Saldo retido, aguardando ADM.':confirmDeposit?'Depósito fictício confirmado. Saldo de depósito atualizado.':'Depósito fictício criado. Aguardando confirmação.';
 status.textContent=msg;toast(msg);if(page==='wallet')go('wallet')
 }catch(err){status.textContent=err.message;toast(err.message)}finally{demoPayBusy=false;buttons.forEach(b=>b.disabled=false)}
}
document.addEventListener('DOMContentLoaded',()=>{
 const form=document.querySelector('#authForm');if(form){const box=document.createElement('div');box.className='demo-login';box.setAttribute('data-no-translate','');box.innerHTML='<strong>Entrar com conta fictícia</strong><button type="button" onclick="demoSwitch(100001)">Acessar painel ADM</button><button type="button" onclick="demoSwitch(471205)">Acessar como cliente Nokia</button><button type="button" onclick="demoSwitch(582316)">Cliente Samsung</button><button type="button" onclick="demoSwitch(692427)">Cliente Apple</button><small>Use apenas dados inventados ao testar cadastros.</small>';form.before(box)}
 const role=document.getElementById('demoQuickRole');if(role)role.textContent=demoCurrent()?.role==='admin'?'Ver cliente':'Ver admin';
 const next=sessionStorage.getItem('demo-next-page');if(next){sessionStorage.removeItem('demo-next-page');let tries=0;const timer=setInterval(()=>{if(typeof user!=='undefined'&&user&&!document.getElementById('app').classList.contains('hidden')){clearInterval(timer);go(next)}else if(++tries>60)clearInterval(timer)},100)}
 document.addEventListener('click',e=>{if(e.target.closest('#whatsappMenu a')){e.preventDefault();toast('Link de exemplo na prévia.')}});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')demoClose()})
});

function demoVipClick(){try{const changed=demoVipStep();go('vip');toast(changed?'Nível VIP de teste avançado.':'Nível máximo de teste alcançado.')}catch(e){toast(e.message)}}
function demoPurchaseClick(){try{demoPurchase100();if(demoCurrent()?.role==='customer')go('vip');toast('Compra fictícia de R$ 100 registrada.')}catch(e){toast(e.message)}}
function demoTeamClick(team){const current=demoCurrent();const target={nokia:471205,samsung:582316,apple:692427}[team];if(!target)return;if(current?.id===target)return;if(typeof page!=='undefined'&&current?.role==='customer')sessionStorage.setItem('demo-next-page',page);sessionStorage.setItem('demo-last-client',String(target));demoSwitch(target)}
document.addEventListener('DOMContentLoaded',()=>{document.getElementById('demoTeamSelect').value=demoTeam()});
