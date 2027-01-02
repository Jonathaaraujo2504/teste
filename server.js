const bcExtensions=require("./bc-extensions");
const registrationSecurity=require('./registration-security');
const smsSecurity=require('./sms-security');
const gameFinance=require("./game-finance");
const siteFinance=require("./site-finance");
const teamProducts=require("./team-products");
const vip=require("./vip");
const rivalry=require("./rivalry");
const whatsapp=require("./whatsapp");
const teamReferrals=require("./team-referrals");
const announcement=require("./announcement");
const payments=require("./payments");
const adminNotifications=require("./admin-notifications");
const demoWallet=require("./demo-wallet");
const commerce=require("./commerce");
const promo=require("./promo");
const loyalty=require("./loyalty");
const mines=require("./mines");
const crash=require("./crash");
const arcade=require("./arcade");
const welcome=require("./welcome");
require("dotenv").config();
const express = require("express");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const path = require("path");
const crypto = require("crypto");
const store = require("./store");
const archive = require("./archive");

const app = express();
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL?.includes("localhost") ? false : { rejectUnauthorized: false } });
const PORT = process.env.PORT || 3000;
const normalizeEmail = value => String(value || "").trim().toLowerCase();
const ADMIN_EMAIL = normalizeEmail(process.env.ADMIN_EMAIL);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const adminEnabled = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ADMIN_EMAIL) &&
  ADMIN_PASSWORD.length >= 8 && Buffer.byteLength(ADMIN_PASSWORD, "utf8") <= 72;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
if (!process.env.SESSION_SECRET) console.warn("SESSION_SECRET ausente; sessões serão reiniciadas a cada deploy.");
// Railway termina o HTTPS no proxy, não diretamente no processo Node.
app.set("trust proxy", 1);
const adminVersion = adminEnabled
  ? crypto.createHmac("sha256", SESSION_SECRET).update(JSON.stringify([ADMIN_EMAIL, ADMIN_PASSWORD])).digest("hex")
  : null;

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "3mb" }));
app.use(session({
  store: new PgSession({ pool, createTableIfMissing: true }),
  secret: SESSION_SECRET,
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 7*24*60*60*1000 }
}));

async function init() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'customer',
      referral_code TEXT UNIQUE, referred_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS products (
      id SERIAL PRIMARY KEY, name TEXT NOT NULL, description TEXT DEFAULT '',
      price NUMERIC(12,2) NOT NULL DEFAULT 0, stock INTEGER NOT NULL DEFAULT 0,
      active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY, user_id INTEGER REFERENCES users(id),
      total NUMERIC(12,2) NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id SERIAL PRIMARY KEY, order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id), product_name TEXT NOT NULL,
      quantity INTEGER NOT NULL, unit_price NUMERIC(12,2) NOT NULL
    );
    CREATE TABLE IF NOT EXISTS site_settings (
      setting_key TEXT PRIMARY KEY, setting_value TEXT NOT NULL, updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS commissions (
      id SERIAL PRIMARY KEY, referrer_id INTEGER REFERENCES users(id),
      order_id INTEGER REFERENCES orders(id), amount NUMERIC(12,2) NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending', created_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(referrer_id, order_id)
    );
    CREATE TABLE IF NOT EXISTS support_conversations (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS support_messages (
      id SERIAL PRIMARY KEY,
      conversation_id INTEGER NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id),
      sender_role TEXT NOT NULL CHECK (sender_role IN ('customer','admin')),
      body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      read_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS support_messages_conversation_idx ON support_messages(conversation_id,id);
    CREATE INDEX IF NOT EXISTS support_messages_unread_idx ON support_messages(conversation_id,sender_role) WHERE read_at IS NULL;
  `);
  await pool.query(`INSERT INTO site_settings(setting_key,setting_value) VALUES
    ('site_name','Brand Capital'),('site_description','Sua plataforma de vendas'),
    ('support_email',''),('currency','BRL'),('display_usd_brl','5.42')
    ON CONFLICT(setting_key) DO NOTHING`);
  // Migrate only the old default brand; preserve customer accounts and custom settings.
  await pool.query("UPDATE site_settings SET setting_value='Brand Capital' WHERE setting_key='site_name' AND UPPER(BTRIM(setting_value)) IN ('TESTE','JUST INVEST')");
  await whatsapp.installDefaults(pool);
  await store.init(pool);
  await registrationSecurity.init(pool);
  await smsSecurity.init(pool);
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS blocked BOOLEAN NOT NULL DEFAULT FALSE");
  await demoWallet.init(pool);
  await payments.init(pool);
  await adminNotifications.init(pool);
  await commerce.init(pool);
  await rivalry.init(pool);
  await teamReferrals.init(pool);
  await promo.init(pool);
  await vip.init(pool);
  await loyalty.init(pool);
  await teamProducts.init(pool);
  await mines.init(pool);
  await arcade.init(pool);
  await crash.init(pool);
  await welcome.init(pool);
  await announcement.init(pool);
  await bcExtensions.init(pool);
  // Nunca criar uma conta administrativa com credenciais padrão públicas.
  if (!adminEnabled) {
    console.warn("ADMIN desativado: configure ADMIN_EMAIL e ADMIN_PASSWORD (8 a 72 bytes) nas variáveis do serviço Railway.");
    return;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query(
      "SELECT id, password_hash FROM users WHERE LOWER(TRIM(email))=$1 ORDER BY id FOR UPDATE",
      [ADMIN_EMAIL]
    );
    if (existing.rowCount > 1) throw new Error("Existem contas duplicadas para ADMIN_EMAIL. Corrija os e-mails no banco.");
    let adminId;
    if (existing.rowCount) {
      // ADMIN_PASSWORD no Railway é a fonte de verdade, inclusive para contas antigas.
      const account = existing.rows[0];
      const hash = await bcrypt.compare(ADMIN_PASSWORD, account.password_hash)
        ? account.password_hash : await bcrypt.hash(ADMIN_PASSWORD, 12);
      await client.query("UPDATE users SET email=$1,password_hash=$2,role='admin' WHERE id=$3",
        [ADMIN_EMAIL, hash, account.id]);
      adminId = account.id;
    } else {
      const hash = await bcrypt.hash(ADMIN_PASSWORD, 12);
      const code = crypto.randomBytes(8).toString("hex").toUpperCase();
      const result = await client.query(
        "INSERT INTO users(name,email,password_hash,role,referral_code) VALUES($1,$2,$3,'admin',$4) RETURNING id",
        [process.env.ADMIN_NAME || "Administrador", ADMIN_EMAIL, hash, code]
      );
      adminId = result.rows[0].id;
    }
    // Outros administradores autorizados permanecem com o cargo.
    await client.query("COMMIT");
    console.log("Admin configurado com sucesso:", ADMIN_EMAIL);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}
const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const isAdmin = user => adminEnabled && user?.role === "admin";
const isOwner = user => isAdmin(user) && normalizeEmail(user.email) === ADMIN_EMAIL;
const requireAuth = (req,res,next) => req.session.user ? next() : res.status(401).json({error:"Faça login para continuar."});
const requireAdmin = (req,res,next) => isAdmin(req.session.user) && req.session.adminVersion === adminVersion && !req.session.preview
  ? next() : res.status(403).json({error:"Acesso restrito ao administrador."});
const requireOwner=(req,res,next)=>isOwner(req.session.user)&&!req.session.preview?next():res.status(403).json({error:"Somente o administrador proprietário pode gerenciar cargos."});
const cleanUser = (u,preview=false) => ({id:u.id,name:u.name,email:u.email,role:isAdmin(u)&&!preview?"admin":"customer",canAdmin:isAdmin(u),isOwner:isOwner(u),preview:!!(isAdmin(u)&&preview)});

// Revalidação do cargo e versão de autenticação a cada chamada.
// O modo cliente de um admin é apenas visualização, nunca uma conta de cliente real.
app.use("/api", asyncRoute(async (req,res,next) => {
 res.set("Cache-Control","no-store");
 if(req.session.user){
  const r=await pool.query("SELECT id,role,name,email,auth_version,blocked FROM users WHERE id=$1",[req.session.user.id]);const current=r.rows[0];
  const wasAdmin=req.session.user.canAdmin===true||req.session.user.role==="admin";
  if(!current||(current.role==="customer"&&current.blocked)||Number(req.session.authVersion)!==Number(current.auth_version)||wasAdmin!==!!isAdmin(current)||(wasAdmin&&req.session.adminVersion!==adminVersion)||(!wasAdmin&&current.role!=="customer")){
   delete req.session.user;delete req.session.authVersion;delete req.session.adminVersion;delete req.session.preview;
  }else{
   req.session.user=cleanUser(current,req.session.preview);
   if(req.session.user.preview&&req.method!=="GET"&&!["/admin/view","/logout"].includes(req.path))return res.status(403).json({error:"Visualização do cliente: alterações desativadas. Volte ao painel administrativo."});
   if(req.session.user.preview&&req.path==="/support/unread")return res.json({count:0});
   if(req.session.user.preview&&req.path==="/support")return res.json({conversation:{status:"open"},messages:[]});
  }
 }
 next();
}));
function startSession(req,res,user,status=200,extra={}) {
  req.session.regenerate(err => {
    if (err) return res.status(500).json({error:"Não foi possível iniciar sessão."});
    req.session.user = cleanUser(user);
    req.session.authVersion = Number(user.auth_version||0);
    if (isAdmin(user)) req.session.adminVersion = adminVersion;
    req.session.save(err => {
      if (err) return res.status(500).json({error:"Não foi possível salvar a sessão. Tente novamente."});
      res.status(status).json({user:req.session.user,...extra});
    });
  });
}

app.get("/api/health", (req,res) => res.json({ok:true, app:"Brand Capital"}));
app.get("/api/site-config", asyncRoute(async(req,res)=>{
  const r=await pool.query("SELECT setting_key,setting_value FROM site_settings WHERE setting_key IN ('site_name','site_description','support_email','display_usd_brl')");
  res.json(Object.fromEntries(r.rows.map(x=>[x.setting_key,x.setting_value])));
}));
app.get("/api/admin/settings",requireAuth,requireAdmin,asyncRoute(async(req,res)=>{
  const r=await pool.query("SELECT setting_key,setting_value FROM site_settings WHERE setting_key IN ('site_name','site_description','support_email','display_usd_brl') ORDER BY setting_key");
  res.json(Object.fromEntries(r.rows.map(x=>[x.setting_key,x.setting_value])));
}));
app.put("/api/admin/settings",requireAuth,requireAdmin,asyncRoute(async(req,res)=>{
  const {site_name,site_description,support_email,display_usd_brl}=req.body;
  if(!String(site_name||'').trim() || String(site_name).length>60) return res.status(400).json({error:"Informe um nome de loja com até 60 caracteres."});
  if(support_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(support_email)) return res.status(400).json({error:"E-mail de suporte inválido."});
  const values={site_name:String(site_name).trim(),site_description:String(site_description||'').trim().slice(0,180),support_email:String(support_email||'').trim()};
  // The rate controls presentation only; BRL ledger entries and payment amounts are unchanged.
  if(display_usd_brl!==undefined){
    const raw=String(display_usd_brl).trim().replace(',','.'),rate=Number(raw);
    if(!/^\d{1,4}(\.\d{1,4})?$/.test(raw)||!Number.isFinite(rate)||rate<0.01||rate>1000)return res.status(400).json({error:"Informe uma cotação entre R$ 0,01 e R$ 1.000,00 por US$ 1 (até quatro casas decimais)."});
    values.display_usd_brl=String(rate);
  }
  const client=await pool.connect();
  try { await client.query("BEGIN"); for(const [k,v] of Object.entries(values)) await client.query("INSERT INTO site_settings(setting_key,setting_value) VALUES($1,$2) ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_at=NOW()",[k,v]); await client.query("COMMIT"); res.json(values); }
  catch(e){await client.query("ROLLBACK");throw e;} finally{client.release();}
}));
welcome.install(app,pool,requireAuth,requireAdmin,asyncRoute);
registrationSecurity.install(app,pool,asyncRoute);
smsSecurity.install(app,pool,asyncRoute,requireAuth,{limit:registrationSecurity.limit,robot:registrationSecurity.robot,bcrypt});
app.post("/api/register", asyncRoute(async(req,res)=>{
  const {name,phone="",password} = req.body;
  const surname="";
  const email = normalizeEmail(req.body.email);
  if(typeof name!=="string"||!name.trim()||name.trim().length>80||typeof surname!=="string"||surname.length>100||typeof phone!=="string"||phone.length>40||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email||"")||typeof password!=="string"||password.length<8||Buffer.byteLength(password)>72)
    return res.status(400).json({error:"Informe nome, e-mail válido e senha com pelo menos 8 caracteres."});
  if (email.endsWith("@demo.invalid")) return res.status(409).json({error:"Domínio reservado a demonstrações."});
  if (ADMIN_EMAIL && email === ADMIN_EMAIL) return res.status(409).json({error:"Este e-mail já está reservado. Use a opção Entrar."});
  const verifiedPhone=await registrationSecurity.verify(req,pool,email);
  const code = require("crypto").randomBytes(4).toString("hex").toUpperCase();
  try {
    const hash=await bcrypt.hash(password,12);
    const referral=String(req.body.referral_code||'').trim().toUpperCase();
    const ref=referral?await pool.query("SELECT id FROM users WHERE referral_code=$1 AND role='customer'",[referral]):null;
    if(referral&&!ref.rowCount)return res.status(400).json({error:"Código de indicação inválido."});
    const client=await pool.connect();
    let newUser,bonus;
    try {
      await client.query("BEGIN");
      for(let attempt=0;attempt<32;attempt++){
        const result=await client.query("INSERT INTO users(id,name,email,password_hash,referral_code,surname,phone,referred_by,signup_ip,last_ip,sms_verified_phone) VALUES($9,$1,$2,$3,$4,$5,$6,$7,$8,$8,$10) ON CONFLICT(id) DO NOTHING RETURNING *",
          [name.trim(),email,hash,code,surname.trim(),verifiedPhone||phone.trim(),ref?.rows[0]?.id||null,req.ip,crypto.randomInt(100000,1000000),verifiedPhone||null]);
        if(result.rowCount){newUser=result.rows[0];break}
      }
      if(!newUser)throw Object.assign(new Error("Não foi possível gerar um ID. Tente novamente."),{status:503});
      bonus=await welcome.grant(client,newUser.id);
      await client.query("COMMIT");
    } catch(e) { await client.query("ROLLBACK"); throw e; }
    finally { client.release(); }
    startSession(req,res,newUser,201,{welcome_bonus_cents:bonus});
  } catch(e) { if(e.code==="23505") return res.status(409).json({error:"Este e-mail ou telefone já está cadastrado."}); throw e; }
}));
app.post("/api/login", asyncRoute(async(req,res)=>{
  const {email,password}=req.body;
  if(await bcExtensions.demoLogin(pool,req,res,normalizeEmail(email),password))return;
  const r=await pool.query("SELECT * FROM users WHERE LOWER(TRIM(email))=$1",[normalizeEmail(email)]);
  if(!r.rowCount || (r.rows[0].role==="admin" && !isAdmin(r.rows[0])) || typeof password!=="string" || !(await bcrypt.compare(password,r.rows[0].password_hash))) return res.status(401).json({error:"E-mail ou senha incorretos."});
  if(r.rows[0].role==="customer"&&r.rows[0].blocked)return res.status(403).json({error:"Conta bloqueada. Entre em contato com o suporte."});
  await pool.query("UPDATE users SET last_ip=$1 WHERE id=$2",[req.ip,r.rows[0].id]);
  startSession(req,res,r.rows[0]);
}));
app.post("/api/logout",(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get("/api/version",(req,res)=>res.set("Cache-Control","no-store").json({version:"BRL-3.3-welcome-bonus"}));
app.get("/api/me",(req,res)=>res.json({user:req.session.user||null}));
app.post("/api/admin/view",requireAuth,(req,res)=>{
 if(!req.session.user.canAdmin||req.session.adminVersion!==adminVersion)return res.status(403).json({error:"Acesso restrito."});
 if(!["admin","customer"].includes(req.body.mode))return res.status(400).json({error:"Modo inválido."});
 const u={...req.session.user,role:"admin"};req.session.preview=req.body.mode==="customer";req.session.user=cleanUser(u,req.session.preview);
 req.session.save(e=>e?res.status(500).json({error:"Não foi possível alternar o painel."}):res.json({user:req.session.user}));
});
app.get("/api/admin/team",requireAuth,requireAdmin,requireOwner,asyncRoute(async(req,res)=>{
 const r=await pool.query("SELECT id,name,email,role FROM users ORDER BY role,name LIMIT 1000");res.json(r.rows.map(x=>({...x,owner:normalizeEmail(x.email)===ADMIN_EMAIL})));
}));
app.put("/api/admin/team/:id",requireAuth,requireAdmin,requireOwner,asyncRoute(async(req,res)=>{
 const id=Number(req.params.id),role=req.body.role;if(!Number.isInteger(id)||id<1||id>2147483647||!["admin","customer"].includes(role))return res.status(400).json({error:"Cargo inválido."});
 const r=await pool.query("UPDATE users SET role=$1,auth_version=auth_version+1 WHERE id=$2 AND LOWER(TRIM(email))<>$3 AND role<>$1 AND blocked=FALSE RETURNING id,name,email,role",[role,id,ADMIN_EMAIL]);
 if(!r.rowCount)return res.status(409).json({error:"Cargo já aplicado ou conta protegida."});res.json(r.rows[0]);
}));


// Suporte privado: o cliente sempre acessa a conversa vinculada à própria sessão.
const requireCustomer = (req,res,next) => req.session.user.role === "customer" ? next() : res.status(403).json({error:"Área exclusiva do cliente."});
demoWallet.install({app,pool,requireAuth,requireAdmin,requireCustomer});
payments.install({app,pool,requireAuth,requireAdmin,requireCustomer,requireOwner});
adminNotifications.install({app,pool,requireAuth,requireAdmin,asyncRoute});
announcement.install({app,pool,requireAuth,requireAdmin,requireCustomer,asyncRoute});
store.install({app,pool,requireAuth,requireAdmin,requireCustomer,adminEmail:ADMIN_EMAIL,vip});
archive.install({app,pool,requireAuth,requireAdmin,requireCustomer});
commerce.install({app,pool,requireAuth,requireAdmin,requireCustomer,teamReferrals,vip});
teamReferrals.install({app,pool,requireAuth,requireAdmin,requireCustomer});
rivalry.install({app,pool,requireAuth,requireAdmin,requireCustomer});
vip.install({app,pool,requireAuth,requireAdmin,requireCustomer});
whatsapp.install({app,pool,requireAuth,requireAdmin});
promo.install({app,pool,requireAuth,requireAdmin,requireCustomer});
loyalty.install({app,pool,requireAuth,requireAdmin,requireCustomer});
mines.install({app,pool,requireAuth,requireAdmin,requireCustomer});
arcade.install({app,pool,requireAuth,requireAdmin,requireCustomer});
crash.install({app,pool,requireAuth,requireAdmin,requireCustomer});
gameFinance.install({app,pool,requireAuth,requireAdmin,asyncRoute});
siteFinance.install({app,pool,requireAuth,requireAdmin,asyncRoute});
const validSupportId = value => /^[1-9]\d{0,9}$/.test(String(value)) && Number(value) <= 2147483647;
const validMessage = value => typeof value === "string" && value.trim().length > 0 && value.trim().length <= 2000;
const openSupport = async uid => {
  const result = await pool.query(
    "INSERT INTO support_conversations(user_id) VALUES($1) ON CONFLICT(user_id) DO UPDATE SET user_id=EXCLUDED.user_id RETURNING *", [uid]);
  return result.rows[0];
};
async function supportDetail(conversation, recipientRole) {
  // Retorna mensagens em ordem cronológica, preservando as mais recentes.
  const result = await pool.query(
    "SELECT * FROM (SELECT id,sender_role,body,created_at FROM support_messages WHERE conversation_id=$1 ORDER BY id DESC LIMIT 300) recent ORDER BY id", [conversation.id]);
  if(result.rowCount) await pool.query(
    "UPDATE support_messages SET read_at=NOW() WHERE conversation_id=$1 AND sender_role<>$2 AND read_at IS NULL AND id<=$3",
    [conversation.id,recipientRole,result.rows[result.rows.length-1].id]);
  return {conversation,messages:result.rows};
}
async function sendSupport(conversationId, sender, text) {
  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("UPDATE support_conversations SET status='open',updated_at=NOW() WHERE id=$1",[conversationId]);
    const result=await client.query(
      "INSERT INTO support_messages(conversation_id,sender_id,sender_role,body) VALUES($1,$2,$3,$4) RETURNING id,sender_role,body,created_at",
      [conversationId,sender.id,sender.role,text.trim()]);
    await client.query("COMMIT");
    return result.rows[0];
  } catch(e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
}
app.get("/api/support/unread",requireAuth,asyncRoute(async(req,res)=>{
  const admin=isAdmin(req.session.user);
  const r=await pool.query(
    `SELECT COUNT(*) AS count FROM support_messages m JOIN support_conversations c ON c.id=m.conversation_id WHERE m.read_at IS NULL AND m.sender_role=$1 ${admin?"":"AND c.user_id=$2"}`,
    admin?["customer"]:["admin",req.session.user.id]);
  res.json({count:Number(r.rows[0].count)});
}));
app.post("/api/support/open",requireAuth,requireCustomer,asyncRoute(async(req,res)=>{
  const conversation=await openSupport(req.session.user.id);
  res.json(await supportDetail(conversation,"customer"));
}));
app.get("/api/support",requireAuth,requireCustomer,asyncRoute(async(req,res)=>{
  const r=await pool.query("SELECT * FROM support_conversations WHERE user_id=$1",[req.session.user.id]);
  if(!r.rowCount)return res.json({conversation:null,messages:[]});
  res.json(await supportDetail(r.rows[0],"customer"));
}));
app.post("/api/support/messages",requireAuth,requireCustomer,asyncRoute(async(req,res)=>{
  const body=req.body?.body;
  if(!validMessage(body))return res.status(400).json({error:"Digite uma mensagem de 1 a 2000 caracteres."});
  const conversation=await openSupport(req.session.user.id);
  res.status(201).json(await sendSupport(conversation.id,req.session.user,body));
}));
app.get("/api/admin/support",requireAuth,requireAdmin,asyncRoute(async(req,res)=>{
  const r=await pool.query(`SELECT c.id,c.status,c.updated_at,u.name,u.email,
    (SELECT COUNT(*) FROM support_messages m WHERE m.conversation_id=c.id AND m.sender_role='customer' AND m.read_at IS NULL)::int unread,
    (SELECT m.body FROM support_messages m WHERE m.conversation_id=c.id ORDER BY m.id DESC LIMIT 1) last_message
    FROM support_conversations c JOIN users u ON u.id=c.user_id
    ORDER BY (c.status='open') DESC,c.updated_at DESC,c.id DESC`);
  res.json(r.rows);
}));
async function findSupport(req,res) {
  if(!validSupportId(req.params.id)){res.status(400).json({error:"Conversa inválida."});return null;}
  const r=await pool.query("SELECT c.id,c.status,c.updated_at,u.name,u.email FROM support_conversations c JOIN users u ON u.id=c.user_id WHERE c.id=$1",[req.params.id]);
  if(!r.rowCount){res.status(404).json({error:"Conversa não encontrada."});return null;}
  return r.rows[0];
}
app.get("/api/admin/support/:id",requireAuth,requireAdmin,asyncRoute(async(req,res)=>{
  const conversation=await findSupport(req,res);
  if(conversation)res.json(await supportDetail(conversation,"admin"));
}));
app.post("/api/admin/support/:id/messages",requireAuth,requireAdmin,asyncRoute(async(req,res)=>{
  if(!validMessage(req.body?.body))return res.status(400).json({error:"Digite uma mensagem de 1 a 2000 caracteres."});
  const conversation=await findSupport(req,res);
  if(conversation)res.status(201).json(await sendSupport(conversation.id,req.session.user,req.body.body));
}));
app.patch("/api/admin/support/:id",requireAuth,requireAdmin,asyncRoute(async(req,res)=>{
  if(!["open","closed"].includes(req.body?.status))return res.status(400).json({error:"Estado inválido."});
  const conversation=await findSupport(req,res);
  if(!conversation)return;
  const r=await pool.query("UPDATE support_conversations SET status=$1,updated_at=NOW() WHERE id=$2 RETURNING id,status,updated_at",[req.body.status,conversation.id]);
  res.json(r.rows[0]);
}));
bcExtensions.install({app,pool,requireAuth,requireAdmin,requireCustomer,asyncRoute,express});
app.use("/api", (req,res)=>res.status(404).json({error:"Função não disponível nesta versão de loja."}));
app.get(["/admin","/admin.html"], (req,res)=>res.redirect("/"));
app.use(express.static(path.join(__dirname,"public"),{etag:false,lastModified:false,setHeaders:res=>res.setHeader("Cache-Control","no-store")}));
app.get("*",(req,res)=>res.set("Cache-Control","no-store").sendFile(path.join(__dirname,"public","index.html")));
app.use((err,req,res,next)=>{if(err.registrationSafe)return res.status(err.status).json({error:err.message});console.error(err);res.status(500).json({error:"Erro interno. Verifique os logs do servidor."});});

init().then(()=>{payments.startReconciliation(pool);return bcExtensions.start(pool).then(()=> app.listen(PORT,"0.0.0.0",()=>console.log(`Brand Capital rodando na porta ${PORT}`)))}).catch(e=>{console.error("Falha ao iniciar:",e);process.exit(1);});
