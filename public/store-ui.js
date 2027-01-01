/* Catálogo de produtos e consulta de registros anteriores. */
const brl=n=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(n));
const ico=n=>`<i class="ui-ico ${n}" aria-hidden="true"></i>`;
const dateTime=v=>v?new Date(v).toLocaleString("pt-BR"):"—";
const head=(title,desc="",action="")=>typeof user!=="undefined"&&user?.role==="admin"&&typeof opsHead==="function"?opsHead(title,desc,action):`<div class="page-head"><div><h3>${title}</h3>${desc?`<p>${desc}</p>`:""}</div>${action}</div>`;
const blank=s=>`<div class="panel empty">${s}</div>`;
let shopClock=null,shopProducts=[],shopCats=[],shopOrders=[],shopFilter="all",shopTab="available",shopByOrder=false,customerSelection=null;

function stopStoreClock(){clearInterval(shopClock);shopClock=null}
function updateTimers(){
 $$(".duration-ring").forEach(el=>{const now=Date.now(),end=Number(el.dataset.end),start=Number(el.dataset.start);const ms=Math.max(0,end-now),seconds=Math.ceil(ms/1000);const days=Math.floor(seconds/86400),h=Math.floor(seconds/3600)%24,m=Math.floor(seconds/60)%60,s=seconds%60;
 el.style.setProperty("--progress",Math.round((ms/Math.max(1,end-start))*360)+"deg");el.querySelector("strong").textContent=ms?(days?days+"d "+h+"h":[h,m,s].map(x=>String(x).padStart(2,"0")).join(":")):"Encerrado";if(ms===0&&!el.classList.contains("expired")){el.classList.add("expired");const g=renderGeneration;stopStoreClock();setTimeout(()=>{if(g===renderGeneration)render()},500)}})
}
function timer(o){return `<div class="duration-ring" data-end="${new Date(o.expires_at).getTime()}" data-start="${new Date(o.created_at).getTime()}"><div><strong>—</strong><small>restante</small></div></div>`}
function orderCard(o){return `<article class="shop-order-card"><div class="shop-card-main"><span class="shop-product-icon">${ico("orders")}</span><div><span class="shop-chip">${esc(o.category_name)}</span><h3>${esc(o.product_name)}</h3><span class="shop-muted">Pedido #${esc(o.id)} · Registro anterior</span></div></div><div class="shop-order-info"><div><small>Validade até</small><strong>${dateTime(o.expires_at)}</strong></div>${o.access_status==="active"?timer(o):'<span class="shop-chip ended">Encerrado</span>'}</div></article>`}
function safeProductImage(src){return typeof src==="string"&&(/^\/api\/products\/\d+\/image\?v=\d+$/.test(src)||/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(src))?src:null}
function productCard(p){if(user.role!=="admin")return catalogProductCard(p);return `<article class="shop-product-card ${safeProductImage(p.image_url)?"has-product-image":""}">${safeProductImage(p.image_url)?`<div class="product-photo"><img loading="lazy" decoding="async" src="${esc(safeProductImage(p.image_url))}" alt="${esc(p.name)}"></div>`:""}<div class="shop-card-main"><span class="shop-product-icon">${ico("cart")}</span><div><span class="shop-chip">${esc(p.category_name||"Sem categoria")}</span><h3>${esc(p.name)}</h3><span class="ops-pill ${p.active?'green':'neutral'}">${esc(p.loyalty_team||"nokia")} · ${p.active?"Ativo":"Desativado"}</span></div></div><p>${esc(p.description||"Sem descrição")}</p><div class="shop-product-data"><div><small>Preço</small><strong>${Number(p.price)>0?brl(p.price):"Configurar"}</strong></div><div><small>Validade</small><strong>${esc(p.duration_days)} dias</strong></div><div><small>Estoque</small><strong>${esc(p.stock)}</strong></div></div>${p.daily_cents?`<p>Resgate de teste: <b>${brl(p.daily_cents/100)} por dia</b> · Total do ciclo: <b>${brl(Number(p.daily_cents)*Number(p.duration_days)/100)}</b> · ${Number(p.price)>0?(Number(p.daily_cents)/Number(p.price)).toLocaleString("pt-BR",{maximumFractionDigits:2}):"0"}% ao dia (teste)</p>`:""}<p class="product-game-points">${Number(p.game_points||0)>0?"+ "+esc(p.game_points)+" pontos de fidelidade na compra confirmada":"Sem pontos de fidelidade"}</p>${user.role==="admin"?`<button class="btn" onclick="productEditor(${Number(p.id)})">Editar produto</button>`:`<button class="primary" ${user.preview||p.stock<1||Number(p.price)<=0?"disabled":""} onclick="buyRetail(${Number(p.id)},this)">Comprar ${ico("cart")}</button>`}</article>`}
function catalogProductCard(p){
 const image=safeProductImage(p.image_url);
 const price=Number(p.price)>0?viewMoney(Math.round(Number(p.price)*100)):"Configurar";
 const category=esc(p.category_name||"Sem categoria"),points=Number(p.game_points||0);
 const tone=Number(p.id)%2===0?"violet":"cyan";
 return `<article class="catalog-card catalog-${tone}">
  <div class="catalog-media ${image?"catalog-has-photo":""}">
   ${image?`<img loading="lazy" decoding="async" src="${esc(image)}" alt="${esc(p.name)}">`:`<div class="catalog-media-art" aria-hidden="true"><div class="catalog-art-platform"></div><div class="catalog-art-box">${ico("cart")}</div></div><span class="catalog-no-photo">Imagem ilustrativa</span>`}
   <span class="catalog-category">${category}</span>
  </div>
  <div class="catalog-card-body">
   <h3>${esc(p.name)}</h3>
   ${Number(p.vip_early_level)>0&&Date.parse(p.vip_public_at)>Date.now()?`<div class="vip-product-tag">VIP ${Number(p.vip_early_level)} · ${typeof vipText==="function"?vipText("Acesso antecipado","Early access"):"Acesso antecipado"}</div>`:""}
   ${p.description?`<p class="catalog-description">${esc(p.description)}</p>`:""}
   <div class="catalog-price"><small>Preço</small><strong>${price}</strong></div>
   <div class="catalog-details"><div>${ico("calendar")}<span><small>Validade</small><strong>${esc(p.duration_days)} dias</strong></span></div><div>${ico("orders")}<span><small>Estoque</small><strong>${esc(p.stock)}</strong></span></div></div>
   ${p.daily_cents?`<div class="catalog-redemption"><span>Resgate de teste / dia</span><strong>${viewMoney(p.daily_cents)}</strong></div><div class="catalog-redemption"><span>Total configurado do ciclo (teste)</span><strong>${viewMoney(Number(p.daily_cents)*Number(p.duration_days))}</strong></div>`:""}
   <div class="catalog-points">${ico("ticket")}<span>${points>0?`+ ${esc(p.game_points)} pontos de fidelidade na compra confirmada`:"Sem pontos de fidelidade"}</span></div>
   <button class="primary catalog-buy" ${user.preview||p.stock<1||Number(p.price)<=0?"disabled":""} onclick="buyRetail(${Number(p.id)},this)">Comprar ${ico("cart")}</button>
  </div>
 </article>`;
}
function renderCatalog(){
 const c=$("#catalogContent");if(!c)return;
 const active=shopOrders.filter(x=>x.access_status==="active");
 const selected=shopFilter==="all"?null:Number(shopFilter);
 let html;
 if(shopTab==="available"){
  const list=shopProducts.filter(p=>(selected===null||p.shop_category_id===selected)&&active.filter(o=>o.product_id===p.id).length<p.user_limit&&(p.shop_category_id===null||active.filter(o=>o.category_id===p.shop_category_id).length<p.active_limit)&&p.stock>0);
  html=list.length?list.map(productCard).join(""):blank("Nenhum produto disponível nesta categoria.");
 }else{
  const list=shopOrders.filter(o=>o.access_status===shopTab&&(selected===null||o.category_id===selected));html=list.length?list.map(o=>o.status?retailCard(o):orderCard(o)).join(""):blank(shopTab==="active"?"Nenhum produto ativo.":"Nenhum produto encerrado.")
 }
 c.innerHTML=html;$$(".shop-tabs button").forEach(b=>b.classList.toggle("selected",b.dataset.tab===shopTab));$$(".category-strip button").forEach(b=>b.classList.toggle("selected",b.dataset.cat===shopFilter));stopStoreClock();updateTimers();shopClock=setInterval(updateTimers,1000)
}
function selectShopTab(t){shopTab=t;renderCatalog()}
function selectCategory(t){shopFilter=t;renderCatalog()}
function accountFields(p,admin=false){return `<div class="form-grid"><div class="field"><label>Nome</label><input name="name" maxlength="80" required value="${esc(p.name)}"></div><div class="field"><label>Sobrenome</label><input name="surname" maxlength="100" value="${esc(p.surname||"")}"></div><div class="field"><label>Telefone</label><input name="phone" type="tel" maxlength="40" value="${esc(p.phone||"")}" ${p.sms_verified_phone&&!admin?"readonly":""}></div><div class="field"><label>E-mail</label><input name="email" type="email" ${admin?"required":"disabled"} value="${esc(p.email)}"></div>${admin?'<div class="field wide"><label>Redefinir senha (opcional)</label><input type="password" name="password" minlength="8" maxlength="72" autocomplete="new-password" placeholder="Deixe vazio para manter a senha"><small class="muted-text">Alterar e-mail ou senha encerra as sessões anteriores do cliente.</small></div>':""}</div>`}
// Keep the shop's three views together, without duplicating bottom navigation.
function shopNavigation(current){
 const entries=[["products","cart","Loja"],["owned","orders","Meus produtos"],["orders","orders","Meus pedidos"]];
 return '<nav class="shop-section-nav" aria-label="Navegação da loja">'+entries.map(([key,icon,label])=>`<button type="button" class="${current===key?"selected":""}" ${current===key?'aria-current="page"':""} onclick="go('${key}')">${ico(icon)}<span>${label}</span></button>`).join("")+'</nav>';
}
function profileAction(icon,label,description,target,color){
 return `<button type="button" class="profile-action profile-${color}" onclick="go('${target}')"><span class="profile-action-icon">${ico(icon)}</span><span class="profile-action-copy"><strong>${label}</strong><small>${description}</small></span><span class="profile-action-arrow" aria-hidden="true">↗</span></button>`;
}
function neonProfile(p){
 const fullName=[p.name,p.surname].filter(Boolean).join(" ").trim()||"Cliente";
 const initials=fullName.split(/\s+/).slice(0,2).map(x=>x[0].toUpperCase()).join("");
 const joined=p.created_at&&!Number.isNaN(Date.parse(p.created_at))?new Date(p.created_at).toLocaleDateString("pt-BR"):null;
 const id=Number(p.id);
 return `<section class="neon-profile">
 <section class="profile-hero" aria-labelledby="profileTitle">
  <div class="profile-hero-top"><h1 id="profileTitle">Meu perfil<span>.</span></h1><button type="button" class="profile-hero-edit" onclick="go('personal')">${ico("settings")} Editar perfil</button></div>
  <div class="profile-hero-main"><div class="profile-orbit-avatar" aria-hidden="true"><div class="profile-avatar-inner">${esc(initials)}</div></div><div class="profile-hero-info"><h2>${esc(fullName)}</h2><p>${esc(p.email||"")}</p><div class="profile-hero-meta">${Number.isSafeInteger(id)&&id>0?`<button class="copy-id" onclick="copyCustomerId(${id})" title="Copiar ID">ID #${id} ⧉</button>`:""}${joined?`<span>Desde ${esc(joined)}</span>`:""}</div></div></div>
 </section>
 <div class="neon-section-heading profile-section-title"><h2>Minha carteira</h2><button class="client-link" onclick="go('wallet')">Ver movimentações ›</button></div>
 ${rewardBalanceCard()}
 <section class="profile-actions-section"><div class="neon-section-heading profile-section-title"><h2>Acesso rápido</h2></div>
 <div class="profile-action-grid">
 ${profileAction("ticket","Resgatar cupom","Consultar cupom","coupon","gold")}
 ${profileAction("calendar","Check-in","Participação diária","checkin","teal")}
 ${profileAction("ticket","Jogos","Roleta, Minas e Crash","game","violet")}
 ${profileAction("team","Equipe","Convites e indicações","clientTeam","blue")}
 </div></section>
 <section class="profile-actions-section"><div class="neon-section-heading profile-section-title"><h2>Minha conta</h2></div>
 <div class="profile-account-list">
 ${profileAction("user","Dados pessoais","Nome, sobrenome e telefone","personal","blue")}
 ${profileAction("wallet","Carteira","Saldos e movimentações","wallet","teal")}
 ${profileAction("orders","Histórico anterior","Valores e registros antigos","archive","violet")}
 ${profileAction("settings","Segurança","Alterar senha","settings","gold")}
 </div></section>
 <section class="profile-actions-section"><div class="neon-section-heading profile-section-title"><h2>Ajuda e suporte</h2></div>
 <button type="button" class="profile-support-banner" onclick="go('support')"><span class="profile-support-icon">${ico("headset")}</span><span class="profile-support-text"><strong>Chat de suporte</strong><small>Fale com nossa equipe de atendimento</small></span><span aria-hidden="true">→</span></button>
 <button type="button" class="profile-logout" onclick="logoutCustomer()">${ico("exit")} Sair da conta</button>
 </section></section>`;
}
async function renderStore(c,requested,token){
 const admin=user?.role==="admin",same=()=>token===renderGeneration&&page===requested;
 c.innerHTML='<div class="empty">Carregando…</div>';
 try{
  if(["customers","categories","admin"].includes(requested)&&!admin)throw Error("Acesso restrito.");
  if(requested==="overview"){
   const [d,old,retail]=await Promise.all([api("/dashboard"),admin?Promise.resolve(null):api("/archive/me").catch(()=>null),api("/retail/orders")]);if(!same())return;
   
   d.active+=retail.filter(o=>o.access_status==="active").length; d.orders+=retail.filter(o=>o.status==="paid").length;
   if(admin){opsRenderOverview(c,d,retail);return}
   c.innerHTML=`<section class="neon-home-hero has-hero-art">
   <div class="neon-hero-copy"><div class="neon-greeting"><span class="neon-greeting-dot"></span> Olá, ${esc(user.name.split(" ")[0])}</div><h1>Bem-vindo à<br>Brand Capital<span>.</span></h1><p>Acompanhe seus produtos, consulte sua carteira e acesse sua conta.</p><div class="neon-hero-actions"><button class="neon-hero-primary" onclick="go('products')">Explorar loja <span aria-hidden="true">→</span></button><button class="neon-hero-secondary" onclick="go('profile')">Meu perfil</button></div></div><div class="neon-hero-art" aria-hidden="true"><div class="neon-orbit"></div><div class="neon-glass-tile">${ico("cart")}</div></div>${typeof teamHeroMarkup==="function"?teamHeroMarkup():""}
   </section>
   <div class="neon-section-heading"><h2>Minha carteira</h2><button class="client-link" onclick="go('wallet')">Ver movimentações ›</button></div>
   ${rewardBalanceCard()}
   <section class="client-metrics neon-metrics">${customerMetric("Produtos ativos",d.active,ico("calendar"),"ice")}${customerMetric("Pedidos concluídos",d.orders,ico("orders"),"mint")}</section>
   <section class="client-quick neon-quick"><div class="neon-section-heading"><h2>Explore a plataforma</h2></div>
   <div class="neon-feature-grid">
   <button class="neon-feature neon-feature-shop" onclick="go('products')"><div class="neon-feature-art" aria-hidden="true"><div class="neon-feature-ring"></div><span class="neon-feature-symbol">${ico("cart")}</span></div><div class="neon-feature-copy"><strong>Loja</strong><small>Conheça nossos produtos</small><span class="neon-feature-arrow" aria-hidden="true">↗</span></div></button>
   <button class="neon-feature neon-feature-games" onclick="go('game')"><div class="neon-feature-art" aria-hidden="true"><div class="neon-feature-ring"></div><div class="neon-game-cubes"><span>✦</span><span>◆</span><span>✧</span></div></div><div class="neon-feature-copy"><strong>Jogos</strong><small>Conheça os jogos da plataforma</small><span class="neon-feature-arrow" aria-hidden="true">↗</span></div></button>
   </div>
   <div class="neon-section-heading neon-shortcut-title"><h2>Acesso rápido</h2></div><div class="client-quick-grid neon-shortcuts">${[["orders","Meus produtos","owned","purple"],["calendar","Check-in","checkin","green"],["ticket","Resgatar cupom","coupon","amber"],["headset","Suporte","support","blue"],["team","Equipe","clientTeam","purple"]].map(x=>`<button class="neon-shortcut neon-${x[3]}" onclick="go('${x[2]}')"><span>${ico(x[0])}</span>${x[1]}</button>`).join("")}</div></section>
   <section class="client-recent"><div class="neon-section-heading"><h2>Últimas compras</h2><button class="client-link" onclick="go('orders')">Ver todas ›</button></div><div class="shop-grid">${(retail.length||d.recent.length)?[...retail.slice(0,4).map(retailCard),...d.recent.map(orderCard)].join(""):blank("Nenhuma compra ainda.")}</div></section>`;updateTimers();shopClock=setInterval(updateTimers,1000);return;
  }
  if(requested==="products"||requested==="orders"){
   if(admin&&requested==="orders"){const rows=await api("/orders");if(!same())return;c.innerHTML=head("Pedidos","Pedidos cadastrados anteriormente.")+`<div class="panel">${rows.length?table(["Pedido","Cliente","Produto","Compra","Validade","Acesso"],rows.map(o=>["#"+esc(o.id),esc(o.customer),esc(o.product_name),dateTime(o.created_at),dateTime(o.expires_at),o.access_status==="active"?"Ativo":"Encerrado"])):'<div class="empty">Nenhum pedido.</div>'}</div>`;return}
   const [products,cats,orders,newOrders]=await Promise.all([api("/products"),api("/categories"),admin?Promise.resolve([]):api("/orders"),admin?Promise.resolve([]):api("/retail/orders")]);if(!same())return;products.sort((a,b)=>Number(a.price)-Number(b.price)||Number(a.id)-Number(b.id));shopProducts=products;shopCats=cats;shopOrders=[...orders,...newOrders];
   if(admin){opsRenderProducts(c,products);return}
   shopByOrder=requested==="orders";shopTab=shopByOrder?"active":"available";shopFilter="all";
   const options=shopByOrder?[["active","Ativos"],["ended","Encerrados"]]:[["available","Disponíveis"],["active","Ativos"],["ended","Encerrados"]];
   const allCats=new Map(cats.map(x=>[x.id,x.name]));shopOrders.filter(o=>o.category_id!==null).forEach(o=>{if(!allCats.has(o.category_id))allCats.set(o.category_id,o.category_name)});
   c.innerHTML=`<section class="catalog-showcase">${shopNavigation("products")}<section class="catalog-hero catalog-hero-new"><div class="catalog-intro"><p>${shopByOrder?"Sua conta":"Loja Brand Capital"}</p><h1>${shopByOrder?"Meus pedidos":"Produtos"}<span>.</span></h1><p class="catalog-hero-caption">${shopByOrder?"Consulte suas compras":"Explore o catálogo de produtos"}</p></div><div class="catalog-hero-art" aria-hidden="true"><span class="catalog-hero-orbit"></span><span class="catalog-hero-symbol">${ico(shopByOrder?"orders":"cart")}</span></div></section><section class="shop-balance catalog-balance"><div class="catalog-balance-icon">${ico("wallet")}</div><div class="catalog-balance-copy"><small>Saldo de depósito para compras</small><strong data-purchase-balance aria-live="polite">Consultando…</strong></div><button class="btn" onclick="openWalletOperation('deposit')">Depositar <span aria-hidden="true">+</span></button></section><div class="shop-tabs catalog-tabs">${options.map(x=>`<button data-tab="${x[0]}" onclick="selectShopTab('${x[0]}')">${x[1]}</button>`).join("")}</div><div class="catalog-filter-row"><h2>Categorias</h2><div class="category-strip"><button data-cat="all" onclick="selectCategory('all')">Todas</button>${[...allCats].map(([id,name])=>`<button data-cat="${Number(id)}" onclick="selectCategory('${Number(id)}')">${esc(name)}</button>`).join("")}</div></div><div id="checkoutEditor"></div><div class="shop-grid catalog-grid" id="catalogContent"></div>${shopByOrder?'<button class="btn" onclick="go(\'archive\')">Consultar pedidos anteriores em reais</button>':""}</section>`;renderCatalog();return
  }
  if(requested==="categories"){
   const rows=await api("/categories");if(!same())return;shopCats=rows;opsRenderCategories(c,rows);return;
  }
  if(requested==="customers"){
   const rows=await api("/customers");if(!same())return;opsRenderCustomers(c,rows);return;
  }
  if(requested==="profile"||requested==="personal"){
   const p=await api("/profile");if(!same())return;
   if(requested==="personal"||admin){c.innerHTML=head("Dados pessoais")+`<div class="panel"><form id="personalForm">${accountFields(p)}<button class="primary">Salvar perfil</button></form></div>`;$("#personalForm").onsubmit=async e=>{e.preventDefault();try{const d=await api("/profile",{method:"PUT",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});user.name=d.name;toast("Perfil atualizado.");go("profile")}catch(e){toast(e.message)}};return}
   c.innerHTML=neonProfile(p);return
  }
  if(requested==="settings"){
   const security=await api("/register/security").catch(()=>({smsRequired:true}));if(!same())return;const smsRequired=security.smsRequired&&user.role==="customer";
   c.innerHTML=head("Segurança")+(user.isOwner?'<div class="panel">Altere ADMIN_PASSWORD nas variáveis do serviço Railway.</div>':`<div class="panel"><form id="passwordForm"><div class="field"><label>Senha atual</label><input name="current" type="password" required autocomplete="current-password"></div><div class="field"><label>Nova senha</label><input name="password" type="password" required minlength="8" autocomplete="new-password"></div>${smsRequired?'<div class="field"><button type="button" class="btn" id="passwordSmsSend">Enviar código por SMS</button><label>Código SMS</label><input name="sms_code" autocomplete="one-time-code" inputmode="numeric" maxlength="6" required pattern="[0-9]{6}"><small>O código será enviado ao seu telefone cadastrado. Atualize o telefone com DDI em Dados pessoais se ainda não estiver verificado.</small></div>':""}<button class="primary">Alterar senha</button></form></div>`);
   if(smsRequired&&$("#passwordSmsSend"))$("#passwordSmsSend").onclick=async()=>{const btn=$("#passwordSmsSend"),form=$("#passwordForm");if(!form.elements.current.value){toast("Informe a senha atual.");return}btn.disabled=true;try{await api("/profile/password-code",{method:"POST",body:JSON.stringify({current:form.elements.current.value})});toast("Código enviado por SMS.");setTimeout(()=>{if(btn.isConnected)btn.disabled=false},60000)}catch(e){toast(e.message);btn.disabled=false}};
   if(!user.isOwner)$("#passwordForm").onsubmit=async e=>{e.preventDefault();try{await api("/profile/password",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});user=null;showAuth();toast("Senha atualizada. Entre novamente.")}catch(e){toast(e.message)}};return
  }
  if(requested==="admin"){
   const [d,bonus]=await Promise.all([api("/admin/settings"),api("/admin/welcome-bonus")]);if(!same())return;c.innerHTML=head("Administração","Identidade e contato da loja.")+`<div class="panel"><form id="storeSettings"><div class="field"><label>Nome da loja</label><input name="site_name" maxlength="60" required value="${esc(d.site_name)}"></div><div class="field"><label>Descrição</label><textarea name="site_description" maxlength="180">${esc(d.site_description)}</textarea></div><div class="field"><label>E-mail do suporte</label><input type="email" name="support_email" value="${esc(d.support_email)}"></div><div class="field"><label for="displayUsdBrl">Cotação fixa: US$ 1 em reais (R$)</label><input id="displayUsdBrl" name="display_usd_brl" type="number" min="0.01" max="1000" step="0.0001" value="${esc(d.display_usd_brl||"5.42")}" required><small>Usada somente para exibir os saldos em dólares. Compras, depósitos, saques e registros permanecem em reais.</small></div><button class="primary">Salvar configurações</button></form></div><div class="panel" style="margin-top:16px"><h2>Bônus de cadastro</h2><p class="muted-text">Crédito automático no saldo disponível de novos clientes. Não altera contas já cadastradas nem o saldo de depósito. Valores de simulação.</p><form id="welcomeBonusForm"><div class="field"><label for="welcomeBonusEnabled">Estado do bônus</label><select id="welcomeBonusEnabled" name="enabled"><option value="true" ${bonus.enabled?"selected":""}>Ativado</option><option value="false" ${!bonus.enabled?"selected":""}>Desativado</option></select></div><div class="field"><label for="welcomeBonusAmount">Valor do bônus (R$)</label><input id="welcomeBonusAmount" name="amount" type="number" min="0" max="10000000" step="0.01" value="${(Number(bonus.amount_cents)/100).toFixed(2)}" required></div><button class="primary">Salvar bônus de cadastro</button></form></div>`;$("#storeSettings").onsubmit=async e=>{e.preventDefault();try{siteConfig=await api("/admin/settings",{method:"PUT",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});$$(".brand b,#clientBrand").forEach(x=>x.textContent=siteConfig.site_name);toast("Configurações salvas.")}catch(e){toast(e.message)}};
   $("#welcomeBonusForm").onsubmit=async e=>{e.preventDefault();const form=e.target,button=form.querySelector("button"),values=Object.fromEntries(new FormData(form));button.disabled=true;try{await api("/admin/welcome-bonus",{method:"PUT",body:JSON.stringify({enabled:values.enabled==="true",amount:values.amount})});toast("Bônus de cadastro atualizado.")}catch(err){toast(err.message)}finally{button.disabled=false}};return
  }
 }catch(e){if(same())c.innerHTML=blank(esc(e.message)+'<p><button class="btn" onclick="render()">Tentar novamente</button></p>')}
}
function categoryEditor(id){
 const x=shopCats.find(x=>x.id===id)||{active_limit:1,active:true};$("#categoryEditor").innerHTML=`<div class="panel edit-panel"><h3>${id?"Editar categoria":"Nova categoria"}</h3><form id="catForm" class="form-grid"><div class="field"><label>Nome</label><input name="name" maxlength="80" required value="${esc(x.name||"")}"></div><div class="field"><label>Máximo de produtos ativos por cliente</label><input name="active_limit" type="number" min="1" max="100" required value="${x.active_limit}"></div><div class="field wide"><label>Descrição</label><textarea name="description" maxlength="300">${esc(x.description||"")}</textarea></div><div class="field"><label>Estado</label><select name="active"><option value="true" ${x.active?"selected":""}>Ativa</option><option value="false" ${!x.active?"selected":""}>Desativada</option></select></div><div class="wide"><button class="primary">Salvar categoria</button></div></form></div>`;
 $("#catForm").onsubmit=async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target));d.active=d.active==="true";try{await api(id?"/categories/"+id:"/categories",{method:id?"PUT":"POST",body:JSON.stringify(d)});toast("Categoria salva.");go("categories")}catch(e){toast(e.message)}}
}
function productEditor(id){
 if(!shopCats.length){toast("Crie uma categoria primeiro.");go("categories");return}
 const p=shopProducts.find(x=>x.id===id)||{active:true,stock:1,duration_days:30,user_limit:1};$("#productEditor").innerHTML=`<div class="panel edit-panel"><h3>${id?"Editar produto":"Novo produto"}</h3><form id="prodForm" class="form-grid"><div class="wide product-image-editor"><div class="product-image-preview" id="productImagePreview"><span>${ico("cart")}<small>Sem imagem</small></span><img id="productImageThumb" alt="Prévia da imagem do produto" hidden></div><div class="product-image-controls"><h4>Imagem do produto</h4><p>Adicione uma foto para destacar o produto na loja.</p><label class="product-upload-label" for="productImageFile">↑ Selecionar imagem</label><input id="productImageFile" type="file" accept="image/jpeg,image/png,image/webp"><div class="product-image-options"><button type="button" class="btn" id="productImageRemove">Remover imagem</button><button type="button" class="btn" id="productImageUndo">Desfazer alteração</button></div><small id="productImageInfo" role="status">JPG, PNG ou WEBP · até 15 MB</small></div></div><div class="field"><label>Nome</label><input name="name" maxlength="100" required value="${esc(p.name||"")}"></div><div class="field"><label>Valor do produto (R$)</label><input name="price" type="number" min="0.01" step="0.01" required value="${esc(p.price||"")}"></div><div class="field"><label>Categoria</label><select name="category_id" required>${shopCats.map(c=>`<option value="${Number(c.id)}" ${p.shop_category_id===c.id?"selected":""}>${esc(c.name)}</option>`).join("")}</select></div><div class="field"><label>Estoque</label><input name="stock" type="number" min="0" max="1000000" required value="${p.stock}"></div><div class="field"><label>Pontos de fidelidade por compra</label><input name="game_points" type="number" min="0" max="10000" required value="${esc(p.game_points||0)}"></div><div class="field"><label>Ciclo do produto (dias de atividade)</label><input name="duration_days" type="number" min="1" max="3650" required value="${p.duration_days}"></div><div class="field"><label for="dailyAmount">Resgate por dia (R$)</label><input id="dailyAmount" name="daily_amount" type="text" inputmode="decimal" pattern="[0-9]{1,7}([.,][0-9]{1,2})?" placeholder="Ex. 3,50" required value="${id?(Number(p.daily_cents||0)/100).toFixed(2).replace('.',','):''}"></div><div class="field"><label>Máximo ativo por cliente</label><input name="user_limit" type="number" min="1" max="100" required value="${p.user_limit}"></div><div class="wide cycleSummary" id="cycleSummary" aria-live="polite"></div><div class="field wide"><label>Descrição do produto ou serviço real</label><textarea name="description" maxlength="2000">${esc(p.description||"")}</textarea></div><div class="field"><label>Estado</label><select name="active"><option value="true" ${p.active?"selected":""}>Ativo</option><option value="false" ${!p.active?"selected":""}>Desativado</option></select></div><div class="wide"><button class="primary">Salvar produto</button></div></form></div>`;
 const form=$("#prodForm"),input=$("#productImageFile"),thumb=$("#productImageThumb"),placeholder=$("#productImagePreview span"),save=form.querySelector('button.primary'),info=$("#productImageInfo");
 const original=safeProductImage(p.image_url);let image=original,imageChanged=false,uploading=false,saving=false,revision=0;
 function imagePreview(){thumb.hidden=!image;placeholder.hidden=!!image;if(image)thumb.src=image;else thumb.removeAttribute("src");$("#productImageRemove").disabled=!image;$("#productImageUndo").disabled=!imageChanged&&!uploading;save.disabled=uploading||saving}
 input.onchange=async()=>{if(!input.files[0])return;const version=++revision;uploading=true;imagePreview();info.textContent="Preparando imagem…";try{const data=await compressNoticeImage(input.files[0]);if(version!==revision||!form.isConnected)return;image=data;imageChanged=true;info.textContent="Imagem pronta para salvar."}catch(err){if(version===revision&&form.isConnected)info.textContent=err.message}finally{if(version===revision&&form.isConnected){uploading=false;imagePreview()}}};
 $("#productImageRemove").onclick=()=>{revision++;uploading=false;image=null;imageChanged=true;input.value="";info.textContent="Imagem será removida ao salvar.";imagePreview()};
 $("#productImageUndo").onclick=()=>{revision++;uploading=false;image=original;imageChanged=false;input.value="";info.textContent="Imagem anterior restaurada.";imagePreview()};
 imagePreview();
 form.oninput=()=>{
  const days=Number(form.elements.duration_days.value),amount=form.elements.daily_amount;
  const total=amount.validity.valid&&form.elements.duration_days.validity.valid?brl(Math.round(Number(amount.value.replace(",","."))*100)*days/100):"—";
  $("#cycleSummary").textContent="Total do ciclo: "+total+". Resgate manual na carteira de teste liberado à 0h de Brasília, a partir da primeira meia-noite após o pagamento. Use 0 para desativar. Alterações valem para novos pedidos.";
 };
 form.oninput();
 form.onsubmit=async e=>{e.preventDefault();if(uploading||saving)return;const d=Object.fromEntries(new FormData(form));d.active=d.active==="true";if(imageChanged)d.image=image;saving=true;imagePreview();try{await api(id?"/products/"+id:"/products",{method:id?"PUT":"POST",body:JSON.stringify(d)});if(form.isConnected){toast("Produto salvo.");go("products")}}catch(e){if(form.isConnected)toast(e.message)}finally{saving=false;if(form.isConnected)imagePreview()}}
}
async function editCustomer(id){
 const gen=renderGeneration;try{const d=await api("/customers/"+id);if(page!=="customers"||gen!==renderGeneration)return;customerSelection=d;
 $("#customerEditor").innerHTML=`<div class="panel edit-panel"><div class="section-title"><h2>${esc(d.profile.name+" "+d.profile.surname)}</h2><button class="btn" onclick="$('#customerEditor').innerHTML=''">Fechar</button></div><p class="muted-text">Criado em ${dateTime(d.profile.created_at)} · <button class="copy-id" onclick="copyCustomerId(${id})">ID #${id} ⧉</button></p><div class="ops-info-strip">${opsPill(d.profile.blocked?"Conta bloqueada":"Conta ativa",d.profile.blocked?"red":"green")} <button class="btn ${d.profile.blocked?"":"danger"}" onclick="setCustomerAccess(${id},${!d.profile.blocked})">${d.profile.blocked?"Desbloquear acesso":"Bloquear acesso"}</button></div><form id="customerForm">${accountFields(d.profile,true)}<div class="bc-form"><label>Sua senha administrativa<input type="password" name="admin_password" required autocomplete="current-password"></label><label>Justificativa da alteração<input name="reason" minlength="5" maxlength="300" required></label><div class="bc-actions"><button class="primary">Salvar alterações</button><button type="button" class="btn danger" onclick="bcCloseCustomer(${id})">Encerrar conta</button></div></div></form><hr class="shop-divider"><div id="promoCustomer">Consultando saldo…</div><hr class="shop-divider"><div id="paymentNotes">Consultando pagamentos…</div><hr class="shop-divider"><h3>Histórico de compras</h3>${d.orders.length?table(["Pedido","Produto","Compra","Validade"],d.orders.map(x=>["#"+esc(x.id),esc(x.product_name),dateTime(x.created_at),dateTime(x.expires_at)])):'<div class="empty">Nenhum registro de compra.</div>'}${d.legacy_orders.length?`<h3>Registros antigos (somente consulta)</h3>${table(["Pedido","Data","Itens","Status anterior"],d.legacy_orders.map(x=>["#"+esc(x.id),dateTime(x.created_at),esc(x.items.map(i=>i.name+" × "+i.quantity).join(", ")),esc(x.status)]))}`:""}</div>`;
 $("#customerForm").onsubmit=async e=>{e.preventDefault();try{await api("/bc/customer/"+id,{method:"PUT",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});toast("Cliente atualizado.");go("customers")}catch(e){toast(e.message)}};

 $("#customerEditor").scrollIntoView({behavior:"smooth",block:"start"});await Promise.all([renderPaymentNotes(id,gen),renderPromoCustomer(id,gen)])
 }catch(e){toast(e.message)}
}

function ownedCard(o){
 const days=Number(o.credited_days),period=Number(o.duration_days),daily=Number(o.daily_cents);
 const more=days<period,ready=more&&daily>0?Math.max(0,Number(o.eligible_days||0)-days):0;
 const photo=safeProductImage(o.image_url);
 return `<article class="ownedCard">
 <header>${photo?`<img class="owned-product-image" src="${esc(photo)}" alt="${esc(o.product_name)}" loading="lazy">`:`<span class="parcel"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 2 22 7v10l-10 5L2 17V7zM2 7l10 5 10-5M12 12v10M7 4.5l10 5V14"/></svg></span>`}
 <div><small>${esc(o.category_name)} · Pedido #${esc(o.id)}</small><h2>${esc(o.product_name)}</h2></div><span class="shop-chip ${more?"":"ended"}">${more?"Ativo":"Encerrado"}</span></header>
 ${daily?`<div class="ownedValues"><div><small>Por dia</small><b>${viewMoney(daily)}</b></div><div><small>Resgatado</small><b>${viewMoney(days*daily)}</b></div></div>
 <div class="cycleLine"><span>Ciclo</span><strong>${days} de ${period} dias</strong></div><progress value="${days}" max="${period}"></progress>
 ${ready?`<button class="nextPay claim-ready" onclick="claimOwned(${Number(o.id)},this)" ${typeof user!=="undefined"&&user?.preview?"disabled":""}><span>Resgatar agora<small>${ready} ${ready===1?"dia disponível":"dias disponíveis"}</small></span><b>${viewMoney(ready*daily)} →</b></button>`: `<div class="nextPay"><div>${more?'Próximo resgate<small>Libera às 00h · Brasília</small>':'Ciclo concluído'} </div>${more?'<b data-countdown></b>':'✓'}</div>`}
 <small>Resgate no saldo disponível (teste)</small>`:`<small>Ciclo de ${period} dias · Sem resgate diário</small>`}
 </article>`;
}
async function claimOwned(id,button){
 if(button.disabled)return;
 button.disabled=true;const gen=renderGeneration;
 try{
  const result=await api("/my-products/"+id+"/claim",{method:"POST",body:"{}"});
  if(gen!==renderGeneration||page!=="owned")return;
  toast("Resgate de "+viewMoneyText(result.amount_cents)+" concluído no saldo de teste.");
  stopStoreClock();await renderOwned($("#content"),gen);
 }catch(e){if(gen===renderGeneration){toast(e.message);stopStoreClock();await renderOwned($("#content"),gen)}}
}
async function renderOwned(c,t){
 const current=()=>t===renderGeneration&&page==="owned";
 const title=shopNavigation("owned")+'<h1 class="ownedTitle">Meus produtos</h1><p class="ownedSubtitle">À meia-noite de Brasília, o cronômetro libera o botão Resgatar. Após resgatar, começa a próxima contagem.</p>';
 c.innerHTML=title+blank("Carregando…");
 try{
  const rows=await api("/my-products");
  if(!current())return;
  c.innerHTML=title+rewardBalanceCard()+(rows.length?'<div class="ownedGrid">'+rows.map(ownedCard).join("")+'</div>':blank("Você ainda não tem produtos. <p><button class=\"primary\" onclick=\"go('products')\">Ir à loja</button></p>"));
  watchRewardBalance(t);const clocks=$$("[data-countdown]");
  if(!rows.some(o=>Number(o.daily_cents)>0&&Number(o.credited_days)<Number(o.duration_days)))return;
  const deadline=Date.now()+Date.parse(rows[0].next_midnight)-Date.parse(rows[0].server_time);
  const tick=()=>{
   if(!current())return;
   const n=Math.max(0,Math.ceil((deadline-Date.now())/1000));
   const value=[Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,"0")).join(":");
   clocks.forEach(el=>el.textContent=value);
   if(!n){stopStoreClock();renderOwned(c,t)}
  };
  stopStoreClock();shopClock=setInterval(tick,1000);tick();
 }catch(e){if(current()){c.innerHTML=title+blank("Erro ao atualizar. Tentando novamente…");shopClock=setTimeout(()=>{if(current())renderOwned(c,t)},10000)}}
}

async function copyCustomerId(id){try{await navigator.clipboard.writeText(String(id));toast('ID copiado: '+id)}catch(e){toast('Não foi possível copiar. ID: '+id)}}
async function setCustomerAccess(id,blocked){if(!confirm(blocked?'Bloquear o acesso deste cliente? O saldo e o histórico permanecem intactos.':'Desbloquear o acesso deste cliente?'))return;try{await api('/customers/'+id+'/access',jsonOpts('PUT',{blocked}));toast(blocked?'Acesso bloqueado.':'Acesso desbloqueado.');go('customers')}catch(e){toast(e.message)}}
