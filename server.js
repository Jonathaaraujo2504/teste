require("dotenv").config();
const express = require("express");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const path = require("path");
const crypto = require("crypto");
const wallet = require("./wallet");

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
app.use(express.json({ limit: "1mb" }));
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
    ('site_name','TESTE'),('site_description','Sua plataforma de vendas'),
    ('support_email',''),('currency','EUR'),('commission_rate','5')
    ON CONFLICT(setting_key) DO NOTHING`);
  await wallet.init(pool);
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
    await client.query("UPDATE users SET role='customer' WHERE role='admin' AND id<>$1", [adminId]);
    await client.query("COMMIT");
    console.log("Admin configurado com sucesso:", ADMIN_EMAIL);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}
const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const isAdmin = user => adminEnabled && user?.role === "admin" && normalizeEmail(user.email) === ADMIN_EMAIL;
const requireAuth = (req,res,next) => req.session.user ? next() : res.status(401).json({error:"Faça login para continuar."});
const requireAdmin = (req,res,next) => isAdmin(req.session.user) && req.session.adminVersion === adminVersion
  ? next() : res.status(403).json({error:"Acesso restrito ao administrador."});
const cleanUser = u => ({id:u.id,name:u.name,email:u.email,role:isAdmin(u)?"admin":"customer",referralCode:u.referral_code});

// Invalidar sessões administrativas antigas e sessões de clientes promovidos a admin.
// A versão é guardada apenas no servidor; nenhuma senha é enviada ao navegador.
app.use("/api", (req,res,next) => {
  res.set("Cache-Control", "no-store");
  const user = req.session.user;
  if (user && ((user.role === "admin" && (!isAdmin(user) || req.session.adminVersion !== adminVersion)) ||
      (user.role !== "admin" && adminEnabled && normalizeEmail(user.email) === ADMIN_EMAIL))) {
    delete req.session.user;
    delete req.session.adminVersion;
  }
  next();
});
function startSession(req,res,user,status=200) {
  req.session.regenerate(err => {
    if (err) return res.status(500).json({error:"Não foi possível iniciar sessão."});
    req.session.user = cleanUser(user);
    if (isAdmin(user)) req.session.adminVersion = adminVersion;
    req.session.save(err => {
      if (err) return res.status(500).json({error:"Não foi possível salvar a sessão. Tente novamente."});
      res.status(status).json({user:req.session.user});
    });
  });
}

app.get("/api/health", (req,res) => res.json({ok:true, app:"TESTE"}));
app.get("/api/site-config", asyncRoute(async(req,res)=>{
  const r=await pool.query("SELECT setting_key,setting_value FROM site_settings");
  res.json(Object.fromEntries(r.rows.map(x=>[x.setting_key,x.setting_value])));
}));
app.get("/api/admin/settings",requireAuth,requireAdmin,asyncRoute(async(req,res)=>{
  const r=await pool.query("SELECT setting_key,setting_value FROM site_settings ORDER BY setting_key");
  res.json(Object.fromEntries(r.rows.map(x=>[x.setting_key,x.setting_value])));
}));
app.put("/api/admin/settings",requireAuth,requireAdmin,asyncRoute(async(req,res)=>{
  const {site_name,site_description,support_email,currency,commission_rate}=req.body;
  const rate=Number(commission_rate);
  if(!String(site_name||'').trim() || String(site_name).length>60) return res.status(400).json({error:"Informe um nome de loja com até 60 caracteres."});
  if(!Number.isFinite(rate)||rate<0||rate>100) return res.status(400).json({error:"A comissão deve estar entre 0 e 100%."});
  if(!["EUR","BRL","USD"].includes(currency)) return res.status(400).json({error:"Moeda inválida."});
  if(support_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(support_email)) return res.status(400).json({error:"E-mail de suporte inválido."});
  const values={site_name:String(site_name).trim(),site_description:String(site_description||'').trim().slice(0,180),support_email:String(support_email||'').trim(),currency,commission_rate:String(rate)};
  const client=await pool.connect();
  try { await client.query("BEGIN"); for(const [k,v] of Object.entries(values)) await client.query("INSERT INTO site_settings(setting_key,setting_value) VALUES($1,$2) ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_at=NOW()",[k,v]); await client.query("COMMIT"); res.json(values); }
  catch(e){await client.query("ROLLBACK");throw e;} finally{client.release();}
}));
app.post("/api/register", asyncRoute(async(req,res)=>{
  const {name,password,referralCode} = req.body;
  const email = normalizeEmail(req.body.email);
  if(!name?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email||"") || (password||"").length<8)
    return res.status(400).json({error:"Informe nome, e-mail válido e senha com pelo menos 8 caracteres."});
  if (ADMIN_EMAIL && email === ADMIN_EMAIL) return res.status(409).json({error:"Este e-mail já está reservado. Use a opção Entrar."});
  const ref = referralCode ? await pool.query("SELECT id FROM users WHERE referral_code=$1",[referralCode.trim().toUpperCase()]) : {rows:[]};
  const code = require("crypto").randomBytes(4).toString("hex").toUpperCase();
  try {
    const hash=await bcrypt.hash(password,12);
    const result=await pool.query("INSERT INTO users(name,email,password_hash,referral_code,referred_by) VALUES($1,$2,$3,$4,$5) RETURNING *",
      [name.trim(),email.toLowerCase(),hash,code,ref.rows[0]?.id||null]);
    startSession(req,res,result.rows[0],201);
  } catch(e) { if(e.code==="23505") return res.status(409).json({error:"Este e-mail já está cadastrado."}); throw e; }
}));
app.post("/api/login", asyncRoute(async(req,res)=>{
  const {email,password}=req.body;
  const r=await pool.query("SELECT * FROM users WHERE LOWER(TRIM(email))=$1",[normalizeEmail(email)]);
  if(!r.rowCount || (r.rows[0].role==="admin" && !isAdmin(r.rows[0])) || typeof password!=="string" || !(await bcrypt.compare(password,r.rows[0].password_hash))) return res.status(401).json({error:"E-mail ou senha incorretos."});
  startSession(req,res,r.rows[0]);
}));
app.post("/api/logout",(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get("/api/me",(req,res)=>res.json({user:req.session.user||null}));

app.get("/api/dashboard",requireAuth,asyncRoute(async(req,res)=>{
  const admin=req.session.user.role==="admin";
  const uid=req.session.user.id;
  const [sales,orders,customers,commission,recent]=await Promise.all([
    pool.query(`SELECT COALESCE(SUM(total),0) total FROM orders ${admin?"":"WHERE user_id=$1"}`,admin?[]:[uid]),
    pool.query(`SELECT COUNT(*) count FROM orders ${admin?"":"WHERE user_id=$1"}`,admin?[]:[uid]),
    pool.query("SELECT COUNT(*) count FROM users WHERE role='customer'"),
    pool.query(`SELECT COALESCE(SUM(amount),0) total FROM commissions WHERE referrer_id=$1`,[uid]),
    pool.query(`SELECT o.id,o.total,o.status,o.created_at,u.name customer FROM orders o LEFT JOIN users u ON u.id=o.user_id ${admin?"":"WHERE o.user_id=$1"} ORDER BY o.created_at DESC LIMIT 8`,admin?[]:[uid])
  ]);
  res.json({sales:sales.rows[0].total,orders:orders.rows[0].count,customers:customers.rows[0].count,commission:commission.rows[0].total,recent:recent.rows});
}));
app.get("/api/products",requireAuth,asyncRoute(async(req,res)=>{
  const r=await pool.query(`SELECT * FROM products ${req.session.user.role==="admin"?"":"WHERE active=TRUE"} ORDER BY created_at DESC`);
  res.json(r.rows);
}));
app.post("/api/products",requireAuth,requireAdmin,asyncRoute(async(req,res)=>{
  const {name,description="",price,stock=0}=req.body;
  if(!name?.trim() || !Number.isFinite(Number(price)) || Number(price)<0 || !Number.isInteger(Number(stock)) || Number(stock)<0) return res.status(400).json({error:"Confira nome, preço e estoque."});
  const r=await pool.query("INSERT INTO products(name,description,price,stock) VALUES($1,$2,$3,$4) RETURNING *",[name.trim(),description,price,stock]);res.status(201).json(r.rows[0]);
}));
app.put("/api/products/:id",requireAuth,requireAdmin,asyncRoute(async(req,res)=>{
  const {name,description="",price,stock=0,active=true}=req.body;
  const r=await pool.query("UPDATE products SET name=$1,description=$2,price=$3,stock=$4,active=$5 WHERE id=$6 RETURNING *",[name,description,price,stock,active,req.params.id]);
  if(!r.rowCount)return res.status(404).json({error:"Produto não encontrado."});res.json(r.rows[0]);
}));
app.delete("/api/products/:id",requireAuth,requireAdmin,asyncRoute(async(req,res)=>{
  await pool.query("UPDATE products SET active=FALSE WHERE id=$1",[req.params.id]);res.json({ok:true});
}));
app.post("/api/orders",requireAuth,asyncRoute(async(req,res)=>{
  const items=req.body.items;
  if(!Array.isArray(items)||!items.length)return res.status(400).json({error:"Adicione produtos ao pedido."});
  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    let total=0, lines=[];
    for(const item of items){
      const qty=Number(item.quantity);
      if(!Number.isInteger(qty)||qty<1||qty>100)throw new Error("Quantidade inválida.");
      const p=await client.query("SELECT * FROM products WHERE id=$1 AND active=TRUE FOR UPDATE",[item.productId]);
      if(!p.rowCount||p.rows[0].stock<qty)throw new Error("Produto indisponível ou estoque insuficiente.");
      const product=p.rows[0]; total+=Number(product.price)*qty; lines.push({product,qty});
      await client.query("UPDATE products SET stock=stock-$1 WHERE id=$2",[qty,product.id]);
    }
    const o=await client.query("INSERT INTO orders(user_id,total) VALUES($1,$2) RETURNING *",[req.session.user.id,total]);
    for(const l of lines)await client.query("INSERT INTO order_items(order_id,product_id,product_name,quantity,unit_price) VALUES($1,$2,$3,$4,$5)",[o.rows[0].id,l.product.id,l.product.name,l.qty,l.product.price]);
    const buyer=await client.query("SELECT referred_by FROM users WHERE id=$1",[req.session.user.id]);
    const cfg=await client.query("SELECT setting_value FROM site_settings WHERE setting_key='commission_rate'");
    const commissionRate=Number(cfg.rows[0]?.setting_value ?? 5)/100;
    if(buyer.rows[0].referred_by && commissionRate>0)await client.query("INSERT INTO commissions(referrer_id,order_id,amount) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",[buyer.rows[0].referred_by,o.rows[0].id,total*commissionRate]);
    await client.query("COMMIT");res.status(201).json(o.rows[0]);
  }catch(e){await client.query("ROLLBACK");res.status(400).json({error:e.message});}finally{client.release();}
}));
app.get("/api/customers",requireAuth,requireAdmin,asyncRoute(async(req,res)=>{const r=await pool.query("SELECT id,name,email,referral_code,created_at FROM users WHERE role='customer' ORDER BY created_at DESC");res.json(r.rows);}));
app.get("/api/orders",requireAuth,asyncRoute(async(req,res)=>{
 const admin=req.session.user.role==="admin";const r=await pool.query(`SELECT o.*,u.name customer FROM orders o LEFT JOIN users u ON u.id=o.user_id ${admin?"":"WHERE o.user_id=$1"} ORDER BY o.created_at DESC`,admin?[]:[req.session.user.id]);res.json(r.rows);
}));
app.patch("/api/orders/:id",requireAuth,requireAdmin,asyncRoute(async(req,res)=>{
 const allowed=["pending","paid","shipped","completed","cancelled"];if(!allowed.includes(req.body.status))return res.status(400).json({error:"Status inválido."});
 const r=await pool.query("UPDATE orders SET status=$1 WHERE id=$2 RETURNING *",[req.body.status,req.params.id]);if(!r.rowCount)return res.status(404).json({error:"Pedido não encontrado."});res.json(r.rows[0]);
}));
app.get("/api/commissions",requireAuth,asyncRoute(async(req,res)=>{
 const r=await pool.query("SELECT c.*,o.total order_total FROM commissions c LEFT JOIN orders o ON o.id=c.order_id WHERE c.referrer_id=$1 ORDER BY c.created_at DESC",[req.session.user.id]);res.json(r.rows);
}));
app.get("/api/profile",requireAuth,asyncRoute(async(req,res)=>{
 const r=await pool.query("SELECT id,name,email,referral_code,created_at FROM users WHERE id=$1",[req.session.user.id]);res.json(r.rows[0]);
}));
app.put("/api/profile",requireAuth,asyncRoute(async(req,res)=>{
 const {name}=req.body;if(!name?.trim())return res.status(400).json({error:"Informe seu nome."});
 const r=await pool.query("UPDATE users SET name=$1 WHERE id=$2 RETURNING id,name,email,role,referral_code",[name.trim(),req.session.user.id]);req.session.user={...req.session.user,name:r.rows[0].name};res.json(r.rows[0]);
}));
// Suporte privado: o cliente sempre acessa a conversa vinculada à própria sessão.
const requireCustomer = (req,res,next) => req.session.user.role === "customer" ? next() : res.status(403).json({error:"Área exclusiva do cliente."});
wallet.install({app,pool,requireAuth,requireAdmin,requireCustomer});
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
app.get(["/admin","/admin.html"], (req,res)=>res.redirect("/"));
app.use(express.static(path.join(__dirname,"public")));
app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
app.use((err,req,res,next)=>{console.error(err);res.status(500).json({error:"Erro interno. Verifique os logs do servidor."});});

init().then(()=>app.listen(PORT,"0.0.0.0",()=>console.log(`TESTE rodando na porta ${PORT}`))).catch(e=>{console.error("Falha ao iniciar:",e);process.exit(1);});
