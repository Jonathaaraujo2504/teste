/* Locale selection and WhatsApp navigation; admin settings remain in Portuguese. */
let clientLocale="en";
try{if(localStorage.getItem("teste-locale")==="pt-BR")clientLocale="pt-BR"}catch{}
let displayCurrency="USD";
try{if(localStorage.getItem("teste-display-currency")==="BRL")displayCurrency="BRL"}catch{}
function balancePresentation(cents,rate,currency,locale){
 const number=Number(cents);
 if(cents===null||cents===undefined||cents===""||!Number.isFinite(number))return null;
 const brl=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(number/100);
 const en=locale==="en",ex=Number(rate);
 if(currency!=="USD")return {amount:brl,note:""};
 if(!Number.isFinite(ex)||ex<0.01||ex>1000)return {amount:brl,note:en?"USD rate unavailable":"Cotação USD indisponível"};
 const usd=new Intl.NumberFormat(en?"en-US":"pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2}).format(number/100/ex);
 const rateFormat=new Intl.NumberFormat("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:4}).format(ex);
 return {amount:"≈ US$ "+usd,note:brl+" · US$ 1 = R$ "+rateFormat+" ("+(en?"fixed":"fixa")+")"};
}
function refreshBalanceDisplays(){
 const currency=document.getElementById("displayCurrency");if(currency)currency.value=displayCurrency;
 if(!document.body.classList.contains("client-mode"))return;
 const rate=typeof siteConfig!=="undefined"?siteConfig.display_usd_brl:null;
 document.querySelectorAll("[data-money-cents]").forEach(el=>{
  const result=balancePresentation(el.dataset.moneyCents,rate,displayCurrency,clientLocale);
  if(!result)return;
  if(el.textContent!==result.amount)el.textContent=result.amount;
  el.title=legacyMoney(Number(el.dataset.moneyCents));
 });
 const context=document.getElementById("displayCurrencyContext");
 if(context){
  const valid=Number.isFinite(Number(rate))&&Number(rate)>=0.01&&Number(rate)<=1000;
  context.hidden=displayCurrency!=="USD";
  const quote=new Intl.NumberFormat("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:4}).format(Number(rate));
  const content=valid?(clientLocale==="en"?"Estimated USD · US$ 1 = R$ "+quote+" · purchases and Pix settled in BRL":"USD estimado · US$ 1 = R$ "+quote+" · compras e Pix em BRL"):(clientLocale==="en"?"USD rate unavailable · showing BRL":"Cotação USD indisponível · exibindo BRL");
  if(context.textContent!==content)context.textContent=content;
 }
 document.querySelectorAll("[data-display-cents]").forEach(el=>{
  const result=balancePresentation(el.dataset.displayCents,rate,displayCurrency,clientLocale);
  if(!result)return;
  if(el.textContent!==result.amount)el.textContent=result.amount;
  let note=el.nextElementSibling;
  if(!note?.classList.contains("currency-conversion-note")){note=document.createElement("small");note.className="currency-conversion-note";note.setAttribute("data-no-translate","");el.after(note)}
  if(note.textContent!==result.note)note.textContent=result.note;
  note.hidden=!result.note;
 });
}
function setDisplayCurrency(value){
 if(!["USD","BRL"].includes(value))return;
 displayCurrency=value;try{localStorage.setItem("teste-display-currency",value)}catch{}refreshBalanceDisplays();
}
function setBalanceDisplay(el,cents){
 if(cents===null||cents===undefined||cents===""||!Number.isFinite(Number(cents))){
  delete el.dataset.displayCents;
  if(el.nextElementSibling?.classList.contains("currency-conversion-note"))el.nextElementSibling.remove();
  el.textContent="Indisponível";return;
 }
 el.dataset.displayCents=String(Number(cents));
}
const translations=new Map(Object.entries({
"Início":"Home","Loja":"Shop","Meus produtos":"My products","Jogos":"Games","Carteira":"Wallet","Equipe":"Team","Perfil":"Profile","Painel ADM":"Admin panel","Abrir suporte":"Open support","Meu perfil":"My profile","Minha loja":"My shop","Minha loja.":"My shop.","Meu perfil.":"My profile.","Equipe.":"Team.","Minha rede":"My network","Visão geral":"Overview","Olá,":"Hello,",
"Seus produtos, sua carteira e sua conta em uma nova experiência.":"Your products, wallet and account in a new experience.","Explorar loja":"Explore shop","Minha carteira":"My wallet","Ver movimentações ›":"View transactions ›","Saldo disponível":"Available balance","Saldo de depósito":"Deposit balance","Saldo interno · Pix ainda indisponível":"Internal balance · Pix unavailable","Não sacável · exclusivo para compras":"Non-withdrawable · purchases only","Sacar":"Withdraw","Depositar":"Deposit","Consultando…":"Loading…","Indisponível":"Unavailable","Produtos ativos":"Active products","Pedidos concluídos":"Completed orders","Explore a plataforma":"Explore the platform","Conheça nossos produtos":"Explore our products","Conheça os jogos da plataforma":"Explore the platform games","Acesso rápido":"Quick access","Resgatar cupom":"Redeem coupon","Suporte":"Support","Últimas compras":"Recent purchases","Ver todas ›":"View all ›","Nenhuma compra ainda.":"No purchases yet.","Carregando…":"Loading…","Tentar novamente":"Try again","Meus pedidos":"My orders","Histórico de compras":"Purchase history","Consultar cupom":"Redeem a coupon","Participação diária":"Daily participation","Roleta, Minas e Crash":"Wheel, Mines and Crash","Convites e indicações":"Invites and referrals","Minha conta":"My account","Editar perfil":"Edit profile","Dados pessoais":"Personal details","Nome, sobrenome e telefone":"First name, last name and phone","Saldos e movimentações":"Balances and transactions","Histórico anterior":"Previous records","Valores e registros antigos":"Past values and records","Segurança":"Security","Alterar senha":"Change password","Ajuda e suporte":"Help and support","Chat de suporte":"Support chat","Fale com nossa equipe de atendimento":"Talk to our support team","Sair da conta":"Sign out","Nome":"First name","Sobrenome":"Last name","Telefone":"Phone","E-mail":"Email","Senha atual":"Current password","Nova senha":"New password","Salvar":"Save","Salvar alterações":"Save changes","Cancelar":"Cancel",
"Voltar":"Back","Cupons e benefícios":"Coupons and benefits","Seu presente":"Your gift","Seu presente.":"Your gift.","Tem um código? Resgate seu cupom aqui.":"Have a code? Redeem your coupon here.","Digite o código promocional para receber o benefício na sua conta.":"Enter your promotional code to receive the benefit in your account.","Código do cupom":"Coupon code","Digite seu código":"Enter your code","Resgatar agora":"Redeem now","Cada código válido pode ser resgatado uma vez por conta.":"Each valid code can be redeemed once per account.","Precisa de ajuda com seu cupom?":"Need help with your coupon?","Entre com uma conta de cliente para resgatar.":"Sign in with a customer account to redeem.","Validando…":"Validating…","Cupom já utilizado.":"Coupon already used.","Cupom inválido.":"Invalid coupon.","Cupom inválido ou inativo.":"Invalid or inactive coupon.","Cupom expirado.":"Coupon expired.","Cupom esgotado.":"Coupon fully redeemed.",
"Comissão total simulada":"Total simulated commission","Não sacável · demonstração":"Non-withdrawable · demonstration","Tamanho da equipe":"Team size","Novos membros hoje":"New members today","Comissão de hoje":"Today's commission","Compras da equipe":"Team purchases","Sobre compras":"From purchases","Sobre resgates":"From redemptions","Seu convite":"Your invitation","Código de indicação":"Referral code","Copiar código":"Copy code","Link de convite":"Invitation link","Copiar":"Copy","Compartilhar convite":"Share invitation","Compras":"Purchases","Resgates":"Redemptions","Comissão simulada":"Simulated commission","Regras":"Rules","Como funcionam os níveis":"How the levels work","Fechar":"Close","Copiado!":"Copied!","Nenhum membro neste nível.":"No members at this level.","Carregando equipe…":"Loading team…","Nível 1: indicações diretas. Nível 2: convidados do nível 1. Nível 3: convidados do nível 2.":"Level 1: direct referrals. Level 2: referrals from level 1. Level 3: referrals from level 2.",
"Produtos":"Products","Disponíveis":"Available","Ativos":"Active","Encerrados":"Ended","Todas":"All","Sem categoria":"Uncategorized","Sem descrição":"No description","Preço":"Price","Validade":"Validity","Estoque":"Stock","Comprar":"Buy","Saldo de depósito para compras":"Deposit balance for purchases","Sem pontos de fidelidade":"No loyalty points","Nenhum produto disponível nesta categoria.":"No products available in this category.","Nenhum produto ativo.":"No active products.","Nenhum produto encerrado.":"No completed products.","Acompanhe seus produtos e o próximo resgate automático à meia-noite de Brasília.":"Track your products and the next redemption at midnight Brasília time.","Acompanhe seus produtos e o próximo resgate à meia-noite de Brasília.":"Track your products and the next redemption at midnight Brasília time.","Por dia":"Per day","Resgatado":"Redeemed","Ciclo":"Cycle","Próximo resgate":"Next redemption","Automático às 00h · Brasília":"At midnight · Brasília","Ativo":"Active","Encerrado":"Ended","Resgate disponível":"Redemption available","Nenhum resgate ainda.":"No redemptions yet.","Histórico de pedidos":"Order history","Pedidos":"Orders","Pedido":"Order","Valor do pedido":"Order amount","Pendentes":"Pending","Cancelados":"Cancelled","Todos":"All","Registros anteriores":"Previous records","Nenhum registro anterior.":"No previous records.",
"Gerencie seus saldos e acompanhe suas movimentações.":"Manage your balances and track transactions.","Movimentar saldo":"Manage balance","Depósitos e retiradas via Pix.":"Deposits and withdrawals via Pix.","Aguardando ativação":"Awaiting activation","Serviço Pix":"Pix service","Adicionar saldo para compras":"Add balance for purchases","Retirar saldo disponível":"Withdraw available balance","Extrato e movimentações":"Statement and transactions","Movimentações da carteira":"Wallet transactions","Resgates dos produtos":"Product redemptions","Nenhuma movimentação.":"No transactions.","Data":"Date","Motivo":"Reason","Valor":"Amount","Depósito":"Deposit","Disponível":"Available","Dias":"Days","Total":"Total","Valor (R$)":"Amount (R$)","Chave Pix":"Pix key","Gerar QR Code":"Generate QR code","Pix copia e cola":"Pix copy and paste","Copiar código Pix":"Copy Pix code","Aguardando pagamento":"Awaiting payment","Solicitar saque":"Request withdrawal","Serviço Pix aguardando ativação. Nenhum pagamento ou transferência pode ser realizado neste momento.":"Pix service awaiting activation. No payments or transfers can be made at this time.","Equipe de suporte":"Support team","Atendimento":"Support","Enviar":"Send","Digite sua mensagem":"Type your message","Carregando suporte…":"Loading support…","Check-in":"Check-in","Continuar para a loja":"Continue to shop","Fechar aviso":"Close notice","Imagem do aviso da loja":"Store announcement image","Suporte WhatsApp":"WhatsApp support","Grupo WhatsApp":"WhatsApp group","Fale com a equipe":"Talk to our team","Participar do grupo":"Join the group","Abrir WhatsApp":"Open WhatsApp","Jogos da plataforma":"Platform games","Escolha um jogo":"Choose a game","Jogar":"Play","Pontos disponíveis":"Available points","Rodadas disponíveis":"Available rounds","Histórico do jogo":"Game history","Regras e chances":"Rules and odds","Prêmio":"Prize","Aposta":"Stake","Histórico":"History","Sem registros.":"No records.","Iniciar":"Start","Resgatar":"Redeem","Saldo":"Balance","Ver regras":"View rules"
}));
for(const [pt,en] of Object.entries({
"Cupom inválido, inativo ou vencido.":"Coupon invalid, inactive or expired.","Cupom já utilizado ou limite atingido.":"Coupon already used or redemption limit reached.","Escolha seu jogo":"Choose your game","Partidas de demonstração.":"Demonstration games.","JOGOS":"GAMES","← Jogos":"← Games","Roleta de prêmios":"Prize wheel","Seus pontos":"Your points","Girar":"Spin","Girando…":"Spinning…","Sem prêmio":"No prize","SEM PRÊMIO":"NO PRIZE","Pontos de fidelidade":"Loyalty points","Saldo na carteira":"Wallet balance","Saque via Pix":"Pix withdrawal","Depósito via Pix":"Pix deposit","Informe o valor e a chave de destino.":"Enter the amount and destination key.","Adicione saldo à sua carteira de depósito.":"Add funds to your deposit wallet.","Valor do saque":"Withdrawal amount","Valor do depósito":"Deposit amount","Valor mínimo: R$ 1,00":"Minimum amount: R$ 1.00","Tipo de chave Pix":"Pix key type","Valor solicitado":"Requested amount","Valor do Pix":"Pix amount","Gerar QR Code Pix":"Generate Pix QR code","Confira os dados antes de continuar.":"Check the details before continuing.","Como funciona o saque":"How withdrawals work","Acompanhe cada etapa da solicitação.":"Follow each step of your request.","Informe os dados":"Enter your details","Valor e chave Pix da conta de destino.":"Amount and Pix key of the destination account.","Análise administrativa":"Administrative review","Registros anteriores de depósitos e saques":"Previous deposit and withdrawal records","Registros históricos. Não representam transferências Pix confirmadas.":"Historical records. They do not represent confirmed Pix transfers.","Estado registrado":"Recorded status","Tipo":"Type","Saque":"Withdrawal","QR Code Pix":"Pix QR code","Código Pix copiado.":"Pix code copied.","Selecione e copie o código.":"Select and copy the code.","Consultar histórico anterior":"View previous records","Histórico em reais":"History in BRL","Pago com saldo da loja":"Paid with shop balance","Valor da compra":"Purchase amount","Ver meus produtos":"View my products","Validade até":"Valid until","Recompensa por dia":"Reward per day","Histórico do ciclo":"Cycle history","Nenhuma participação neste ciclo.":"No participation in this cycle.","O ciclo terminou.":"The cycle has ended.","Horário de Brasília (America/Sao_Paulo).":"Brasília time (America/Sao_Paulo)."
}))translations.set(pt,en);
for(const [pt,en] of Object.entries({"Loja Brand Capital":"Brand Capital Shop","Explore o catálogo de produtos":"Browse the product catalog","Consulte suas compras":"View your purchases","Categorias":"Categories","Sem imagem":"No image","Resgate de teste / dia":"Test redemption / day","Sem pontos de fidelidade":"No loyalty points","Sem categoria":"Uncategorized","Saldo de depósito para compras":"Deposit balance for purchases","Produtos":"Products"}))translations.set(pt,en);
for(const [pt,en] of Object.entries({
 "Sua plataforma de vendas":"Your sales platform","Controle":"Manage","tudo em":"everything in","um lugar.":"one place.",
 "Seu perfil, pedidos, carteira e atendimento sempre à mão.":"Your profile, orders, wallet and support at your fingertips.",
 "Descubra":"Discover","novos":"new","produtos.":"products.","Explore o catálogo e acompanhe seus pedidos em uma só plataforma.":"Browse the catalog and track your orders in one place.",
 "Sua conta":"Your account","sempre":"always","com você.":"with you.","Acompanhe suas movimentações e encontre ajuda quando precisar.":"Track your transactions and get help when you need it.",
 "Bem-vindo de volta!":"Welcome back!","Entre para acessar sua conta.":"Sign in to access your account.","Crie sua conta":"Create your account","Preencha seus dados para começar.":"Enter your details to get started.",
 "Entrar":"Sign in","Criar conta":"Sign up","Criar minha conta":"Create my account","Senha":"Password","Seu nome":"Your name","Mínimo de 8 caracteres":"At least 8 characters","Código de indicação (opcional)":"Referral code (optional)","♧ Acesso de clientes e administradores":"♧ Customer and administrator access",
 "E-mail ou senha incorretos.":"Incorrect email or password.","Ocorreu um erro.":"An error occurred.","Este e-mail já está cadastrado.":"This email is already registered.","Mostrar senha":"Show password","Ocultar senha":"Hide password","Pausar animação":"Pause animation","Retomar animação":"Resume animation","Próximo slide":"Next slide","Conheça a plataforma":"Explore the platform",
 "Moeda de exibição":"Display currency","Idioma / Language":"Language / Idioma","Cotação fixa":"Fixed exchange rate","Cotação indisponível":"Exchange rate unavailable","Conversão estimada":"Estimated conversion","Operações em BRL":"Transactions in BRL","Produtos.":"Products.","Português":"Português","English":"English","Minha conta":"My account",
 "Saldo disponível de teste":"Available test balance","Disponível no saldo:":"Available balance:","Tipo de operação":"Operation type","Confirmação da transferência":"Transfer confirmation","A solicitação deverá ser analisada antes do envio.":"The request must be reviewed before sending.","O estado será atualizado após confirmação do pagamento.":"The status will update after payment confirmation.",
 "Sem imagem":"No image","Compra realizada! Produto ativo.":"Purchase completed! Product active.","Comprando…":"Purchasing…","Alterar senha":"Change password"
}))translations.set(pt,en);
for(const [pt,en] of Object.entries({
 "À meia-noite de Brasília, o cronômetro libera o botão Resgatar. Após resgatar, começa a próxima contagem.":"At midnight Brasília time, the Redeem button becomes available. Redeem to start the next countdown.",
 "Resgate manual · Brasília":"Manual redemption · Brasília","Resgate no saldo disponível (teste)":"Redeem to available balance (test)","Nenhum produto comprado.":"No purchased products.","Nenhuma solicitação.":"No requests.","Chave aleatória":"Random key","Pendente":"Pending","Aprovado":"Approved","Negado":"Denied","Carteira":"Wallet","Faça login para continuar.":"Sign in to continue.","Não foi possível iniciar sessão.":"Could not start your session.","Não foi possível salvar a sessão. Tente novamente.":"Could not save your session. Try again.",
 "Acesso restrito.":"Access restricted.","Configurações":"Settings","Histórico em reais":"History in BRL","Consulta indisponível":"Unavailable","Registro anterior · somente consulta":"Previous record · view only","Registros anteriores · somente consulta":"Previous records · view only","Produtos ativos":"Active products","Meus pedidos.":"My orders.","Conta":"Account"
}))translations.set(pt,en);
for(const [pt,en] of Object.entries({
 "Saldo interno · Pagamentos ainda indisponíveis":"Internal balance · payments unavailable",
 "Registros históricos. Não representam transferências reais confirmadas.":"Historical records. They do not represent confirmed real transfers.",
 "Depósitos e retiradas via Pix ou USDT.":"Deposits and withdrawals via Pix or USDT.",
 "Serviço de pagamentos":"Payment service","Método de pagamento":"Payment method",
 "Real brasileiro · BRL":"Brazilian real · BRL","Tether · criptomoeda":"Tether · cryptocurrency",
 "Saque via USDT":"USDT withdrawal","Depósito via USDT":"USDT deposit",
 "Envio para uma carteira externa.":"Transfer to an external wallet.","Recebimento pela rede selecionada.":"Receive through the selected network.",
 "Aguardando integração USDT":"Awaiting USDT integration",
 "Valor do saque (USDT)":"Withdrawal amount (USDT)","Valor do depósito (USDT)":"Deposit amount (USDT)",
 "Rede de transferência":"Transfer network","Disponível após integração":"Available after integration",
 "As redes compatíveis serão fornecidas pelo gateway.":"Supported networks will be provided by the gateway.",
 "Endereço da carteira de destino":"Destination wallet address","Valor na carteira (BRL)":"Wallet amount (BRL)",
 "Conversão, limites e taxas dependem da cotação do gateway.":"Conversion, limits and fees depend on the gateway quote.",
 "Solicitar saque USDT":"Request USDT withdrawal","Gerar endereço USDT":"Generate USDT address",
 "Gateway USDT aguardando ativação. Nenhum endereço de recebimento ou saque está disponível.":"USDT gateway awaiting activation. No receiving or withdrawal address is available.",
 "Como funciona o saque USDT":"How USDT withdrawals work","Rede e endereço":"Network and address",
 "Confira a rede e o endereço da carteira de destino.":"Verify the network and destination wallet address.",
 "O estado será atualizado após confirmação do provedor.":"Status will update after the provider confirms the transfer.",
 "Origem":"Source","O saldo de depósito é exclusivo para compras.":"Deposit balance is for purchases only.","Nenhum saque solicitado":"No withdrawal requested",
 "Receber USDT":"Receive USDT","O endereço e a rede serão apresentados somente após a criação pelo gateway.":"The address and network will only appear after the gateway creates them.",
 "Indisponível até a integração":"Unavailable until integration","Endereço de depósito":"Deposit address","Nenhum endereço gerado":"No address generated",
 "Destino do crédito":"Credit destination","Crédito após confirmação do pagamento.":"Credited after payment confirmation.",
 "Confira a rede antes de transferir.":"Verify the network before transferring.",
 "Não envie USDT para uma rede diferente da indicada pelo gateway. Não envie valores enquanto o serviço estiver desativado.":"Do not send USDT to a network other than the one specified by the gateway. Do not send funds while the service is disabled.",
 "USDT indisponível. Aguarde a ativação do gateway e das redes de transferência.":"USDT is unavailable. Wait for the gateway and transfer networks to be activated."
}))translations.set(pt,en);
const englishPatterns=[
 [/^Disponível no saldo: (.+)$/,"Available balance: $1"],[/^Bem-vindo! Você recebeu (.+) de bônus de cadastro\.$/,"Welcome! You received $1 as a signup bonus."],[/^Nível (\d)(.*)$/,"Level $1$2"],[/^Membros do nível (\d)$/,"Level $1 members"],[/^Olá, (.+)$/,"Hello, $1"],[/^Desde (.+)$/,"Since $1"],[/^Cupom resgatado! (.+)$/,"Coupon redeemed! $1"],[/^(\d+) dias?$/,"$1 days"],[/^(\d+) de (\d+) dias$/,"$1 of $2 days"],[/^(\d+) solicitações$/,"$1 requests"],[/^Resgate de teste:$/,"Test redemption:"],[/^ por dia$/," per day"],[/^Pedido #(.+)$/,"Order #$1"],[/^Produtos · Pedido #(.+)$/,"Products · Order #$1"],[/^\+ (\d+) pontos de fidelidade na compra confirmada$/,"+ $1 loyalty points on confirmed purchase"]
];
function translateClientText(value){
 const s=String(value),trim=s.trim();if(!trim)return s;
 let t=translations.get(trim);if(!t){for(const [re,repl] of englishPatterns)if(re.test(trim)){t=trim.replace(re,repl);break}}
 return t?s.replace(trim,t):s;
}
const originalText=new WeakMap(),originalAttrs=new WeakMap();
function translateNode(node,toEnglish){
 if(node.nodeType===3){
  if(node.parentElement?.closest("script,style,textarea,input,[data-no-translate],.notice-body h2,.notice-body p,.chat-message,.shop-card-main h3,.catalog-card-body h3,.catalog-description,.catalog-category,.profile-hero-info h2,.team-member-main strong"))return;
  const cached=originalText.get(node);
  if(!toEnglish){if(cached&&node.nodeValue===cached.en)node.nodeValue=cached.pt;return}
  if(cached&&node.nodeValue===cached.en)return;
  const pt=node.nodeValue,en=translateClientText(pt);if(pt!==en){originalText.set(node,{pt,en});node.nodeValue=en}
 }else if(node.nodeType===1){
  if(node.closest("[data-no-translate],script,style"))return;
  let cache=originalAttrs.get(node)||{};
  for(const key of ["placeholder","aria-label","title"]){
   const value=node.getAttribute(key);if(!value)continue;const prev=cache[key];
   if(!toEnglish){if(prev&&value===prev.en)node.setAttribute(key,prev.pt);continue}
   if(prev&&value===prev.en)continue;
   const en=translateClientText(value);if(value!==en){cache[key]={pt:value,en};node.setAttribute(key,en)}
  }if(Object.keys(cache).length)originalAttrs.set(node,cache);
  for(const child of node.childNodes)translateNode(child,toEnglish);
 }
}
function applyClientLanguage(){
 const customer=!!document.body.classList.contains("client-mode"),auth=!document.getElementById("auth")?.classList.contains("hidden"),eng=(customer||auth)&&clientLocale==="en";
 document.documentElement.lang=eng?"en":"pt-BR";
 const brand=typeof siteConfig!=="undefined"&&siteConfig.site_name?siteConfig.site_name:"Brand Capital";document.title=brand+(eng?" — Shop":" — Loja");
 for(const e of document.querySelectorAll(".client-header,.client-dock,#content,#whatsappFloat,#toast,.notice-dialog,#auth"))translateNode(e,eng);
 const flag=document.getElementById("languageFlag"),short=document.getElementById("languageShort");if(flag&&flag.textContent!==(clientLocale==="en"?"🇺🇸":"🇧🇷"))flag.textContent=clientLocale==="en"?"🇺🇸":"🇧🇷";if(short&&short.textContent!==(clientLocale==="en"?"EN":"PT"))short.textContent=clientLocale==="en"?"EN":"PT";
 document.querySelectorAll("[data-language]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.language===clientLocale?"true":"false"));
 const authLang=document.getElementById("authLanguage");if(authLang)authLang.value=clientLocale;
}
let langScheduled=false;
function scheduleClientLanguage(){if(langScheduled)return;langScheduled=true;queueMicrotask(()=>{langScheduled=false;applyClientLanguage();refreshBalanceDisplays()})}
function setClientLocale(value){if(!["en","pt-BR"].includes(value))return;clientLocale=value;try{localStorage.setItem("teste-locale",value)}catch{}closeExtras();if(typeof rivalryState!=="undefined"&&rivalryState&&document.querySelector("#rivalrySlot"))document.querySelector("#rivalrySlot").innerHTML=rivalCard(rivalryState);applyClientLanguage();if(typeof refreshBalanceDisplays==="function")refreshBalanceDisplays();if(typeof page!=="undefined"&&page==="vip"&&user?.role==="customer")go("vip")}
function closeExtras(){for(const [menu,button] of [["languageMenu","languageButton"],["whatsappMenu","whatsappButton"]]){const e=document.getElementById(menu);if(e)e.hidden=true;document.getElementById(button)?.setAttribute("aria-expanded","false")}}
function safeWhatsAppLink(value,kind){
 try{const u=new URL(value);if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash)return null;
 if(kind==="support"&&((u.hostname==="wa.me"&&/^\/\d{7,15}\/?$/.test(u.pathname)&&[...u.searchParams.keys()].every(k=>k==="text"))||(u.hostname==="api.whatsapp.com"&&u.pathname==="/send"&&/^\d{7,15}$/.test(u.searchParams.get("phone")||"")&&[...u.searchParams.keys()].every(k=>["phone","text"].includes(k)))))return u.href;
 if(kind==="group"&&u.hostname==="chat.whatsapp.com"&&/^\/[A-Za-z0-9_-]{10,64}\/?$/.test(u.pathname)&&!u.search)return u.href;
 }catch{}return null
}
for(const [pt,en] of Object.entries({"Canais oficiais da loja":"Official store channels","Link ainda não configurado":"Link not configured yet","Abrir chat de suporte":"Open support chat"}))translations.set(pt,en);
for(const [pt,en] of Object.entries({"Área VIP em breve.":"VIP area coming soon.","Em preparação":"Coming soon","As condições e os benefícios serão anunciados aqui.":"Terms and benefits will be announced here.","Voltar ao início":"Back to home"}))translations.set(pt,en);
for(const [pt,en] of Object.entries({"Compartilhe seu link de indicação.":"Share your referral link.","Resumo da equipe":"Team summary"}))translations.set(pt,en);
let extrasGeneration=0;
function waElement(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e}
function buildWhatsAppMenu(d={},state="ready"){
 const m=document.getElementById("whatsappMenu");if(!m)return;
 m.replaceChildren();
 const header=waElement("div","wa-menu-header"),title=waElement("div","wa-menu-title");
 const emblem=waElement("span","wa-menu-emblem");emblem.append(waElement("span","wa-brand-mark"));emblem.setAttribute("aria-hidden","true");
 title.append(waElement("strong","","WhatsApp"),waElement("small","","Canais oficiais da loja"));
 const close=waElement("button","wa-menu-close","×");close.type="button";close.setAttribute("aria-label","Fechar");close.onclick=()=>{closeExtras();document.getElementById("whatsappButton")?.focus()};
 header.append(emblem,title,close);m.append(header);
 const content=waElement("div","wa-menu-channels");
 for(const [kind,label,desc,icon] of [["support","Suporte WhatsApp","Fale com a equipe","☎"],["group","Grupo WhatsApp","Participar do grupo","♧"]]){
  const url=state==="ready"?safeWhatsAppLink(d["whatsapp_"+kind],kind):null;
  const item=waElement(url?"a":"div","wa-channel wa-channel-"+kind+(url?"":" wa-channel-disabled"));
  if(url){item.href=url;item.target="_blank";item.rel="noopener noreferrer";item.onclick=closeExtras}
  const symbol=waElement("span","wa-channel-icon",kind==="support"?"":icon);if(kind==="support")symbol.append(waElement("span","wa-brand-mark"));symbol.setAttribute("aria-hidden","true");
  const copy=waElement("span","wa-channel-copy");copy.append(waElement("strong","",label),waElement("small","",url?desc:state==="loading"?"Consultando…":state==="error"?"Consulta indisponível":"Link ainda não configurado"));
  const action=waElement("span",url?"wa-channel-arrow":"wa-channel-status",url?"↗":"—");action.setAttribute("aria-hidden","true");
  item.append(symbol,copy,action);content.append(item);
 }
 m.append(content);
 const fallback=waElement("button","wa-menu-fallback","Abrir chat de suporte");fallback.type="button";fallback.onclick=()=>{closeExtras();go("support")};m.append(fallback);
 if(state==="error"){const retry=waElement("button","wa-menu-retry","Tentar novamente");retry.type="button";retry.onclick=()=>syncClientExtras(true);m.append(retry)}
 scheduleClientLanguage();
}
async function syncClientExtras(reopen=false){
 const g=++extrasGeneration,f=document.getElementById("whatsappFloat");closeExtras();
 if(!f)return;
 const active=document.body.classList.contains("client-mode");f.hidden=!active;scheduleClientLanguage();if(!active)return;
 buildWhatsAppMenu({},"loading");
 if(reopen){document.getElementById("whatsappMenu").hidden=false;document.getElementById("whatsappButton").setAttribute("aria-expanded","true")}
 try{const d=await api("/whatsapp");if(g!==extrasGeneration||!document.body.classList.contains("client-mode"))return;buildWhatsAppMenu(d)}
 catch{if(g===extrasGeneration&&document.body.classList.contains("client-mode"))buildWhatsAppMenu({},"error")}
}
async function renderWhatsAppAdmin(c,t){
 c.innerHTML=blank("Carregando…");
 try{const d=await api("/admin/whatsapp");if(t!==renderGeneration)return;
 c.innerHTML=head("WhatsApp","Configure os links de atendimento e do grupo da loja.")+`<section class="panel wa-settings"><h3>Canais de contato</h3><form id="whatsappSettings"><div class="field"><label for="waSupport">Link 1 · Suporte</label><input id="waSupport" type="url" name="whatsapp_support" placeholder="https://wa.me/5511999999999" maxlength="1000" value="${esc(d.whatsapp_support||"")}"></div><div class="field"><label for="waGroup">Link 2 · Grupo do WhatsApp</label><input id="waGroup" type="url" name="whatsapp_group" placeholder="https://chat.whatsapp.com/..." maxlength="1000" value="${esc(d.whatsapp_group||"")}"></div><p>O botão flutuante permanece visível na área do cliente. Canais sem link ficam indisponíveis e o chat de suporte interno continua acessível.</p><button class="primary" type="submit">Salvar links</button></form></section>`;
 submitLocked($("#whatsappSettings"),async b=>{await api("/admin/whatsapp",jsonOpts("PUT",b));toast("Links do WhatsApp salvos.")});
 }catch(e){if(t===renderGeneration)c.innerHTML=blank(esc(e.message))}
}
document.addEventListener("DOMContentLoaded",()=>{
 const authLang=document.getElementById("authLanguage");if(authLang)authLang.onchange=()=>setClientLocale(authLang.value);
 const currency=document.getElementById("displayCurrency");if(currency)currency.onchange=()=>setDisplayCurrency(currency.value);
 const lang=document.getElementById("languageButton"),lm=document.getElementById("languageMenu"),wa=document.getElementById("whatsappButton"),wm=document.getElementById("whatsappMenu");
 if(lang)lang.onclick=()=>{const open=lm.hidden;closeExtras();lm.hidden=!open;lang.setAttribute("aria-expanded",String(open))};
 if(wa)wa.onclick=()=>{const open=wm.hidden;closeExtras();wm.hidden=!open;wa.setAttribute("aria-expanded",String(open))};
 document.querySelectorAll("[data-language]").forEach(b=>b.onclick=()=>setClientLocale(b.dataset.language));
 document.addEventListener("click",e=>{if(!e.target.closest("#languageSwitch,#whatsappFloat"))closeExtras()});
 document.addEventListener("keydown",e=>{if(e.key==="Escape")closeExtras()});
 const obs=new MutationObserver(records=>{if(records.some(r=>{const el=r.target.nodeType===3?r.target.parentElement:r.target;return el?.closest(".client-header,.client-dock,#content,#toast,#whatsappFloat,.notice-dialog,#auth")||[...r.addedNodes].some(n=>n.nodeType===1&&n.matches(".notice-dialog"))}))scheduleClientLanguage()});
 obs.observe(document.body,{subtree:true,childList:true,characterData:true});scheduleClientLanguage();
});
