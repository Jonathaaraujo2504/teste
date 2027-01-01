const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({ico:()=>'',console});
vm.runInContext(fs.readFileSync('public/archive-ui.js','utf8'),context);
assert.match(vm.runInContext('legacyHero({legacy_balance_cents:50182})',context),/R\$\s501,82/);
assert.match(vm.runInContext('legacyHero({legacy_balance_cents:0})',context),/R\$\s0,00/);
assert.match(vm.runInContext('legacyHero(null)',context),/Consulta indisponível/);
assert.doesNotMatch(vm.runInContext('legacyHero({legacy_balance_cents:50182})',context),/0 cr\.|Créditos disponíveis/);
const html=fs.readFileSync('public/index.html','utf8');
for(const p of ['adminCheckin','adminCoupons','adminWithdrawals','referral','commissions']){assert.match(html,new RegExp('admin-only" data-page="'+p+'"'));assert.equal(vm.runInContext('Object.hasOwn(archiveAdminPages,'+JSON.stringify(p)+')',context),true);}
console.log('PASS: BRL hero and restored administrative navigation (static UI test)');

for(const file of ['public/store-ui.js','public/index.html','public/archive-ui.js'])assert.doesNotMatch(fs.readFileSync(file,'utf8'),/cr\.|pontos de loja/i);
assert.match(html,/BRL 3/);
assert.match(fs.readFileSync('server.js','utf8'),/version:"BRL-3\.3-welcome-bonus"/);

const zeroHistory={legacy_balance_cents:null,tables:Object.fromEntries(["wallets","entries","checkin","coupons","redemptions","withdrawals","orders","items"].map(k=>[k,true])),entries:[],checkins:[],redemptions:[],withdrawals:[],orders:[]};
context.zeroHistory=zeroHistory;
assert.match(vm.runInContext('legacyHero(zeroHistory)',context),/R\$\s0,00/);
assert.match(vm.runInContext('legacyHero({...zeroHistory,entries:[{delta_cents:500}]})',context),/Saldo não localizado/);
assert.match(vm.runInContext('legacyHero({...zeroHistory,tables:{...zeroHistory.tables,wallets:false}})',context),/Saldo não localizado/);
assert.match(vm.runInContext('legacyHero({...zeroHistory,legacy_balance_cents:50182})',context),/R\$\s501,82/);
assert.match(html,/BRL 3\.3/);
console.log("PASS: new account zero display, recorded amount preserved, missing data not treated as zero");

const commerceUI=fs.readFileSync('public/commerce-ui.js','utf8');assert.match(html,/commerce-ui\.js/);assert.match(fs.readFileSync('public/store-ui.js','utf8'),/buyRetail/);assert.match(commerceUI,/Compra realizada/);assert.doesNotMatch(commerceUI,/Conferir pagamento|Criar pedido|Cupom de desconto/);assert.match(commerceUI,/Salvar configuração/);

assert.match(html,/promo-ui\.js/);assert.match(fs.readFileSync("public/demo-wallet-ui.js","utf8"),/Saldo disponível/);assert.doesNotMatch(fs.readFileSync("public/promo-ui.js","utf8"),/crédito promocional/i);assert.match(commerceUI,/name="reward"/);assert.match(commerceUI,/expected_price_cents/);

assert.match(html,/data-page="adminGame"/);assert.match(html,/data-page="game"/);assert.match(html,/Painel ADM/);assert.match(html,/Ver loja como cliente/);assert.match(fs.readFileSync("public/game-ui.js","utf8"),/Regras e chances/);
const product={id:1,product_name:'Produto <teste>',category_name:'Teste',daily_cents:350,duration_days:2};
vm.runInContext(fs.readFileSync('public/app.js','utf8').split('async function api')[0]+fs.readFileSync('public/store-ui.js','utf8'),context);
context.product=product;
const card=days=>vm.runInContext('ownedCard({...product,credited_days:'+days+'})',context);
assert.match(card(0),/data-countdown/);
assert.match(card(1),/Produto &lt;teste&gt;/);
assert.match(card(2),/7,00/);
assert.doesNotMatch(card(2),/data-countdown/);

assert.match(vm.runInContext('ownedCard({...product,credited_days:0,eligible_days:1,image_url:"/api/products/7/image?v=1"})',context),/owned-product-image/);
assert.match(vm.runInContext('ownedCard({...product,credited_days:0,eligible_days:1})',context),/Resgatar agora/);
assert.doesNotMatch(vm.runInContext('ownedCard({...product,credited_days:0,eligible_days:1})',context),/data-countdown/);
assert.match(vm.runInContext('ownedCard({...product,credited_days:1,eligible_days:1})',context),/data-countdown/);
assert.doesNotMatch(vm.runInContext('ownedCard({...product,credited_days:2,eligible_days:2})',context),/Resgatar agora/);
context.rewardBalanceCard=()=>'<div data-reward-balance data-purchase-balance></div>';
context.menuRow=(g,l,d,target)=>'<button onclick="'+target+'">'+l+'</button>';
context.profileDemo={id:7,name:'Cliente <teste>',surname:'Silva',email:'teste@example.test',created_at:'2026-12-25T00:00:00Z'};
const profile=vm.runInContext('neonProfile(profileDemo)',context);
for(const label of ['Meu perfil','ID #7','Minha carteira','Resgatar cupom','Check-in','Roleta, Minas e Crash','Dados pessoais','Histórico anterior','Segurança','Chat de suporte','Sair da conta'])assert.ok(profile.includes(label),label);
assert.match(profile,/Cliente &lt;teste&gt; Silva/);assert.match(profile,/data-reward-balance/);assert.match(profile,/data-purchase-balance/);
console.log('PASS: redesigned profile preserves account routes, two balances, escaped identity and all actions.');
const accountMarkup=profile.split('class="profile-account-list"')[1].split('</div></section>')[0];
for(const [target,color] of [['personal','blue'],['wallet','teal'],['archive','violet'],['settings','gold']]){
 assert.ok(accountMarkup.includes("go('"+target+"')"),target);
 assert.ok(accountMarkup.includes('profile-action profile-'+color),color);
}
assert.doesNotMatch(accountMarkup,/account-row/);
console.log("PASS: profile account management uses matching colored tiles and preserves routes.");
vm.runInContext('user={role:"customer",preview:false}',context);
context.catalogDemo={id:4,name:"Produto <teste>",price:"100.00",stock:8,duration_days:30,category_name:"B1",description:"Exemplo",daily_cents:500,game_points:3,image_url:"/api/products/4/image?v=1"};
const catalog=vm.runInContext("productCard(catalogDemo)",context);
for(const label of ["catalog-card","catalog-has-photo","R$","100,00","30 dias","Resgate de teste / dia","5,00","3 pontos","buyRetail(4,this)"])assert.ok(catalog.includes(label),label);
assert.match(catalog,/Produto &lt;teste&gt;/);
assert.doesNotMatch(catalog,/disabled/);
assert.match(vm.runInContext("productCard({...catalogDemo,image_url:'javascript:alert(1)'})",context),/Imagem ilustrativa/);
assert.doesNotMatch(vm.runInContext("productCard({...catalogDemo,image_url:'javascript:alert(1)'})",context),/javascript:/);
assert.match(vm.runInContext("productCard({...catalogDemo,stock:0})",context),/disabled/);
vm.runInContext('user.preview=true',context);
assert.match(vm.runInContext("productCard(catalogDemo)",context),/disabled/);
vm.runInContext('user={role:"admin"}',context);
assert.match(vm.runInContext("productCard(catalogDemo)",context),/productEditor\(4\)/);
console.log("PASS: redesigned catalog preserves product data, image safety, purchase action, preview restriction and admin editing.");

// The customer dock is compact; shop routes stay together, wallet stays in profile.
const dock=html.split('id="clientDock"')[1].split('</nav>')[0];
assert.deepEqual([...dock.matchAll(/data-page="([^"]+)"/g)].map(m=>m[1]),["overview","products","game","vip","clientTeam","profile"]);
assert.doesNotMatch(html.split('class="client-header"')[1].split('</header>')[0],/client-support-button/);
assert.match(html,/id="whatsappButton"[^>]*>[^<]*<span[^>]*><\/span><b class="support-badge hidden"/);
const shopNavigationMarkup=vm.runInContext('shopNavigation("owned")',context);
for(const label of ["Meus pedidos","Meus produtos","Loja"])assert.ok(shopNavigationMarkup.includes(label));
assert.match(shopNavigationMarkup,/aria-current="page" onclick="go\('owned'\)"/);
assert.doesNotMatch(profile,/Meus pedidos/);
const vipUI=fs.readFileSync("public/vip-ui.js","utf8");
assert.match(vipUI,/function renderVip\(/);
assert.match(vipUI,/vip-medal/);
console.log("PASS: compact dock, grouped shop, VIP placeholder and floating support badge.");
