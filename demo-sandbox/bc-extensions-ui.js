(() => {
 let promptInstall=null,noticeTimer=null,noticeData=null,bannerList=[];
 const teams=['nokia','apple','samsung'], loginSlots={login1:['Login • boas-vindas','1024 × 1536 px','bc-welcome-portrait.webp'],login2:['Login • produtos','1024 × 1536 px','bc-catalog-banner.webp'],login3:['Login • conta','1024 × 1536 px','bc-team-banner.webp']}, teamName={nokia:'Nokia',apple:'Apple',samsung:'Samsung'}, slots={home:['Boas-vindas','1536 × 512 px','bc-welcome-banner.webp'],catalog:['Loja','1536 × 512 px','bc-catalog-banner.webp'],team:['Equipe','1536 × 512 px','bc-team-banner.webp']};
 const popup=(title,body)=>{
  document.querySelector('#bcPopup')?.remove();
  const dialog=document.createElement('dialog');dialog.id='bcPopup';dialog.className='bc-popup';dialog.innerHTML='<header><h2>'+esc(title)+'</h2><button class="btn" aria-label="Fechar" type="button">✕</button></header>'+body;document.body.append(dialog);dialog.querySelector('header button').onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();return dialog;
 };
 async function installApp(){
  const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const d=popup('Instalar Brand Capital', '<p>Abra a plataforma diretamente pelo ícone da tela inicial.</p><div class="bc-install-steps"><h3>iPhone / iPad</h3><ol><li>Abra no Safari.</li><li>Toque em Compartilhar.</li><li>Escolha Adicionar à Tela de Início e confirme.</li></ol><h3>Android</h3><ol><li>Abra no Chrome.</li><li>Toque nos três pontos ⋮.</li><li>Escolha Instalar aplicativo ou Adicionar à tela inicial.</li></ol></div><button class="primary" id="bcInstallNow">'+(promptInstall?'Instalar agora':'Entendi')+'</button>');
  d.querySelector('#bcInstallNow').onclick=async()=>{if(promptInstall&&!apple){const p=promptInstall;promptInstall=null;await p.prompt()}d.close()};
 }
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptInstall=e});
 if(!location.pathname.startsWith('/demo')&&'serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('/bc-sw.js').catch(()=>{});
 function keyBytes(s){const str=atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4));return Uint8Array.from(str,x=>x.charCodeAt(0))}
 const isApple=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 const isDemo=()=>!!document.querySelector('.sandbox-bar')||location.pathname.startsWith('/demo');
 async function getPushWorker(){if(!('serviceWorker' in navigator)||!window.isSecureContext)throw Error('Abra a plataforma por HTTPS.');return Promise.race([navigator.serviceWorker.ready,new Promise((_,no)=>setTimeout(()=>no(Error('Aplicativo ainda não iniciou. Reabra a plataforma.')),6000))])}
 async function enablePush(){
  if(isDemo()){sessionStorage.setItem('bc-demo-push','on');return 'Ativado na demonstração. Nenhuma mensagem real será enviada.'}
  if(isApple()&&!standalone())throw Error('No iPhone, abra no Safari, use Compartilhar > Adicionar à Tela de Início e depois abra pelo ícone instalado.');
  if(!noticeData?.push_public_key)throw Error('Servidor de notificações ainda indisponível. Tente novamente após o deploy.');
  if(!('Notification' in window)||!('serviceWorker' in navigator)||!('PushManager' in window))throw Error('Este navegador não oferece Web Push.');
  const permission=await Notification.requestPermission();if(permission!=='granted')throw Error('Permissão não concedida. Abra Ajustes > Notificações e permita os avisos da Brand Capital.');
  const reg=await getPushWorker(),key=keyBytes(noticeData.push_public_key);let sub=await reg.pushManager.getSubscription();
  if(sub?.options?.applicationServerKey){const old=new Uint8Array(sub.options.applicationServerKey);if(old.length!==key.length||old.some((v,i)=>v!==key[i])){await api('/bc/push',{method:'DELETE',body:JSON.stringify({endpoint:sub.endpoint})});await sub.unsubscribe();sub=null}}
  if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
  await api('/bc/push',{method:'POST',body:JSON.stringify({subscription:sub.toJSON()})});return 'Notificações ativadas neste aparelho.';
 }
 async function pushStatus(){
  if(isDemo())return sessionStorage.getItem('bc-demo-push')==='on'?'Ativado (simulação)':'Desativado (simulação)';
  if(isApple()&&!standalone())return 'Instale o app na tela de início do iPhone para permitir notificações.';
  if(!noticeData?.push_public_key)return 'Servidor de notificações indisponível.';
  if(!('Notification' in window)||!('serviceWorker' in navigator)||!('PushManager' in window))return 'Navegador não compatível.';
  if(Notification.permission==='denied')return 'Permissão bloqueada nos ajustes do aparelho.';
  const reg=await getPushWorker(),sub=await reg.pushManager.getSubscription();if(!sub)return 'Desativado neste aparelho.';
  const state=await api('/bc/push/status',{method:'POST',body:JSON.stringify({endpoint:sub.endpoint})});return state.active?'Ativado neste aparelho.':'Não registrado. Toque em Ativar.';
 }
 async function disablePush(){
  if(isDemo()){sessionStorage.removeItem('bc-demo-push');return 'Desativado (simulação).'}
  if(!('serviceWorker' in navigator))return 'Nenhuma inscrição neste aparelho.';
  const reg=await navigator.serviceWorker.getRegistration('/'),sub=await reg?.pushManager.getSubscription();if(sub){await api('/bc/push',{method:'DELETE',body:JSON.stringify({endpoint:sub.endpoint})});await sub.unsubscribe()}return 'Notificações desativadas neste aparelho.';
 }
 async function testPush(){if(isDemo())return 'Teste simulado recebido. Avisos reais exigem instalação em aparelho compatível.';const reg=await getPushWorker(),sub=await reg.pushManager.getSubscription();if(!sub)throw Error('Ative as notificações primeiro.');await api('/bc/push/test',{method:'POST',body:JSON.stringify({endpoint:sub.endpoint})});return 'Teste aceito pelo serviço de entrega. Confira a central de notificações do aparelho.'}
 async function refreshNotices(){
  if(!user||user.role!=='customer'||user.preview)return;
  try{const n=await api('/bc/notifications');if(!user||user.role!=='customer')return;noticeData=n;const badge=$('#bcUnread');if(badge){badge.textContent=n.unread>99?'99+':n.unread;badge.hidden=!n.unread}if(navigator.setAppBadge) {if(n.unread)navigator.setAppBadge(n.unread).catch(()=>{});else navigator.clearAppBadge?.().catch(()=>{})}}catch{}
 }
 async function notifications(){
  await refreshNotices();const n=noticeData||{items:[],unread:0};
  const d=popup('Notificações', '<div class="bc-actions"><button class="btn" id="bcRead">Marcar todas como lidas</button><button class="primary" id="bcPush">Ativar no celular</button><button class="btn" id="bcPushOff">Desativar no celular</button><button class="btn" id="bcPushTest">Enviar teste</button></div><div class="bc-push-status" id="bcPushStatus" role="status">Verificando aparelho…</div><div class="bc-notice-list">'+(n.items.length?n.items.map(x=>'<article class="'+(x.read_at?'':'bc-unread')+'"><strong>'+esc(x.title)+'</strong><p>'+esc(x.body)+'</p><small>'+esc(new Date(x.created_at).toLocaleString('pt-BR'))+'</small></article>').join(''):'<p class="muted-text">Nenhuma notificação por enquanto.</p>')+'</div>');
  d.querySelector('#bcRead').onclick=async()=>{try{await api('/bc/notifications/read',{method:'POST'});d.close();await refreshNotices();toast('Notificações lidas.')}catch(e){toast(e.message)}};
  const status=d.querySelector('#bcPushStatus'),show=(message,error=false)=>{status.textContent=message;status.classList.toggle('bc-push-error',error)};
  pushStatus().then(x=>show(x)).catch(e=>show(e.message,true));
  const run=fn=>async()=>{const buttons=d.querySelectorAll('#bcPush,#bcPushOff,#bcPushTest');buttons.forEach(b=>b.disabled=true);show('Processando…');try{show(await fn())}catch(e){show(e.message,true)}finally{buttons.forEach(b=>b.disabled=false)}};
  d.querySelector('#bcPush').onclick=run(enablePush);d.querySelector('#bcPushOff').onclick=run(disablePush);d.querySelector('#bcPushTest').onclick=run(testPush);
 }
 function applyBanners(){
  const t=document.body.dataset.loyaltyTeam||'nokia';for(const slot of Object.keys(slots)){const found=bannerList.find(x=>x.team===t&&x.slot===slot);const url=found?.preview_url||(found?'/api/bc/banner/'+t+'/'+slot+'?v='+encodeURIComponent(found.updated_at):'/'+slots[slot][2]);document.body.style.setProperty('--bc-banner-'+slot,'url("'+url+'")')}
 }
 async function loadBanners(){try{bannerList=await api('/bc/banners');applyBanners();window.bcGlobalBanners=bannerList.filter(a=>a.team==='global');window.dispatchEvent(new Event('bc-banners-updated'))}catch{}}
 new MutationObserver(applyBanners).observe(document.body,{attributes:true,attributeFilter:['data-loyalty-team']});
 loadBanners();
 const oldShow=showApp;showApp=function(){oldShow();clearInterval(noticeTimer);noticeData=null;if(user?.role==='customer'){if(!$('#bcHeaderActions')){const el=document.createElement('span');el.id='bcHeaderActions';el.className='bc-header-actions';el.innerHTML='<button class="bc-icon-btn" title="Instalar app" aria-label="Instalar app">↓</button><button class="bc-icon-btn bc-bell" title="Notificações" aria-label="Notificações"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><b id="bcUnread" hidden></b></button>';$('.client-header-actions')?.prepend(el);el.children[0].onclick=installApp;el.children[1].onclick=notifications;}refreshNotices();noticeTimer=setInterval(refreshNotices,30000)}};
 const oldAuth=showAuth;showAuth=function(){clearInterval(noticeTimer);noticeData=null;$('#bcUnread')?.setAttribute('hidden','');document.querySelector('#bcPopup')?.close();oldAuth()};
 const oldLogout=logoutCustomer;logoutCustomer=async function(){try{let reg=await navigator.serviceWorker?.getRegistration('/'),sub=await reg?.pushManager.getSubscription();if(sub&&user?.role==='customer'){await api('/bc/push',{method:'DELETE',body:JSON.stringify({endpoint:sub.endpoint})});await sub.unsubscribe()}}catch{}await oldLogout()};
 async function renderDemo(c){
  let card=document.createElement('section');card.className='panel bc-admin-panel';card.innerHTML='<div class="section-title"><h2>Contas DEMO</h2><button class="primary" id="bcNewDemo">+ Criar conta DEMO</button></div><p class="muted-text">Ambiente separado, sem transações ou saldos reais. O login de ADM DEMO não tem acesso ao painel real.</p><div id="bcDemoRows">Carregando…</div>';
  c.prepend(card);const rows=card.querySelector('#bcDemoRows');
  async function reload(){try{const data=await api('/bc/demo');rows.innerHTML=data.length?data.map(a=>'<div class="bc-demo-row"><div><strong>'+esc(a.name)+'</strong><small>'+esc(a.email)+' · '+(a.role==='admin'?'ADM DEMO':'Cliente DEMO')+' · '+esc(teamName[a.team])+'</small></div><div>'+viewMoneyText(a.balance_cents)+' <button class="btn" data-copy="'+esc(a.email)+'">Copiar login</button> '+(a.revoked_at?'Revogada':'<button class="btn danger" data-revoke="'+esc(a.id)+'">Revogar</button>')+'</div></div>').join(''):'<div class="empty">Nenhuma conta DEMO criada.</div>';rows.querySelectorAll('[data-copy]').forEach(x=>x.onclick=()=>navigator.clipboard.writeText(x.dataset.copy).then(()=>toast('Login copiado.')).catch(()=>{}));rows.querySelectorAll('[data-revoke]').forEach(x=>x.onclick=async()=>{if(confirm('Revogar o acesso a esta demonstração?'))try{await api('/bc/demo/'+x.dataset.revoke,{method:'DELETE'});await reload()}catch(e){toast(e.message)}})}catch(e){rows.textContent=e.message}}
  card.querySelector('#bcNewDemo').onclick=()=>{
   const dia=popup('Criar conta DEMO','<form id="bcDemoForm" class="bc-form"><label>Tipo de conta<select name="role"><option value="customer">Cliente DEMO</option><option value="admin">ADM DEMO</option></select></label><label>Nome<input name="name" required maxlength="80"></label><label>Login (use @demo.invalid)<input name="email" type="email" required placeholder="cliente@demo.invalid"></label><label>Senha (mínimo 8 caracteres)<input type="password" name="password" minlength="8" required autocomplete="new-password"></label><label>Time<select name="team">'+teams.map(t=>'<option value="'+t+'">'+teamName[t]+'</option>').join('')+'</select></label><label>Saldo fictício em R$<input type="number" step="0.01" min="0" max="99999" name="balance" value="1000" required></label><button class="primary">Criar conta</button></form>');
   dia.querySelector('form').onsubmit=async e=>{e.preventDefault();try{await api('/bc/demo',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});dia.close();toast('Conta DEMO criada. Entre pelo login normal em uma janela anônima.');await reload()}catch(e){toast(e.message)}};
  };await reload();
 }
 const oldCustomers=opsRenderCustomers;opsRenderCustomers=function(c,rows){oldCustomers(c,rows);renderDemo(c)};
 async function renderBanners(c){
  c.innerHTML='<div class="panel bc-admin-panel"><h2>Banners por equipe</h2><p class="muted-text">Arquivos JPG, PNG ou WebP, até 2 MB. As medidas são recomendadas; a imagem será recortada para caber.</p><div class="bc-form"><label>Equipe<select id="bcTeam">'+teams.map(t=>'<option value="'+t+'">'+teamName[t]+'</option>').join('')+'<option value="global">Tela de cadastro e login</option></select></label></div><div id="bcBannerGrid" class="bc-banner-grid"></div></div>';
  await loadBanners();const select=c.querySelector('#bcTeam'),grid=c.querySelector('#bcBannerGrid');if(!select||!grid)return;
  function refresh(){const t=select.value;grid.innerHTML=Object.entries(t==='global'?loginSlots:slots).map(([k,v])=>{const x=bannerList.find(a=>a.team===t&&a.slot===k);return '<article><img src="'+(x?.preview_url||(x?'/api/bc/banner/'+t+'/'+k+'?v='+encodeURIComponent(x.updated_at):'/'+v[2]))+'" alt="'+v[0]+'"><h3>'+v[0]+'</h3><small>'+v[1]+' · '+(x?'Personalizado':'Padrão')+'</small><input type="file" accept="image/png,image/jpeg,image/webp" data-slot="'+k+'"><button class="btn" data-clear="'+k+'">Restaurar padrão</button></article>'}).join('');
   grid.querySelectorAll('[data-slot]').forEach(i=>i.onchange=async()=>{const f=i.files[0];if(!f)return;if(f.size>2000000)return toast('Máximo de 2 MB.');try{const data=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=no;r.readAsDataURL(f)});await api('/bc/banner/'+t+'/'+i.dataset.slot,{method:'PUT',body:JSON.stringify({data})});await loadBanners();refresh();toast('Banner atualizado.')}catch(e){toast(e.message)}});
   grid.querySelectorAll('[data-clear]').forEach(i=>i.onclick=async()=>{try{await api('/bc/banner/'+t+'/'+i.dataset.clear,{method:'DELETE'});await loadBanners();refresh()}catch(e){toast(e.message)}})
  }select.onchange=refresh;refresh();
 }
 function renderBroadcast(c){
  c.innerHTML='<section class="panel bc-admin-panel"><h2>Central de comunicados</h2><p class="muted-text">Envie mensagens para a central de notificações de todos os clientes ou de uma equipe. No celular, somente clientes que autorizaram a permissão recebem aviso.</p><form class="bc-form" id="bcBroadcast"><label>Destinatários<select name="team"><option value="all">Todos os clientes</option>'+teams.map(t=>'<option value="'+t+'">'+teamName[t]+'</option>').join('')+'</select></label><label>Título<input name="title" maxlength="100" required placeholder="Nova promoção"></label><label>Mensagem<textarea name="body" maxlength="1000" rows="5" required></textarea></label><button class="primary">Enviar comunicado</button></form></section>';
  c.querySelector('form').onsubmit=async e=>{e.preventDefault();if(!confirm('Enviar o comunicado para os destinatários selecionados?'))return;try{const x=await api('/bc/broadcast',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});toast('Mensagem registrada para '+x.count+' cliente(s).');e.target.reset()}catch(e){toast(e.message)}};
 }
 const oldRender=render;render=async function(){if(user?.role==='admin'&&['bcBanners','bcBroadcast'].includes(page)){++renderGeneration;const c=$('#content');$('#pageTitle').textContent=$('#crumb').textContent=page==='bcBanners'?'Banners':'Comunicados';if(page==='bcBanners')await renderBanners(c);else renderBroadcast(c);return}return oldRender()};
 window.bcCloseCustomer=async id=>{const f=$('#customerForm');if(!f?.admin_password?.value||!f?.reason?.value)return toast('Preencha sua senha administrativa e a justificativa.');if(!confirm('Encerrar definitivamente o acesso deste cliente? O histórico será preservado.'))return;try{await api('/bc/customer/'+id+'/close',{method:'POST',body:JSON.stringify({admin_password:f.admin_password.value,reason:f.reason.value})});toast('Conta encerrada.');go('customers')}catch(e){toast(e.message)}};
})();
