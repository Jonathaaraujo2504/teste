require("dotenv").config();
const express = require("express");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const path = require("path");

const app = express();
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL?.includes("localhost") ? false : { rejectUnauthorized: false } });
const PORT = process.env.PORT || 3000;

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(session({
  store: new PgSession({ pool, createTableIfMissing: true }),
  secret: process.env.SESSION_SECRET || "development-only-change-this-secret",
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
  `);
  await pool.query(`INSERT INTO site_settings(setting_key,setting_value) VALUES
    ('site_name','TESTE'),('site_description','Sua plataforma de vendas'),
    ('support_email',''),('currency','EUR'),('commission_rate','5')
    ON CONFLICT(setting_key) DO NOTHING`);
  const email = String(process.env.ADMIN_EMAIL || "admin@teste.com").trim().toLowerCase();
  const exists = await pool.query("SELECT id FROM users WHERE LOWER(email)=LOWER($1)", [email]);
  if (!exists.rowCount) {
    const hash = await bcrypt.hash(process.env.ADMIN_PASSWORD || "TroqueEstaSenha123!", 12);
    await pool.query("INSERT INTO users(name,email,password_hash,role,referral_code) VALUES($1,$2,$3,'admin',$4)",
      [process.env.ADMIN_NAME || "Administrador", email, hash, "TESTEADMIN"]);
    console.log("Admin inicial criado:", email);
  }
  // ADMIN_EMAIL é o único e-mail autorizado a ter permissões administrativas.
  await pool.query("UPDATE users SET role=CASE WHEN LOWER(email)=LOWER($1) THEN 'admin' ELSE 'customer' END", [email]);
}
const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const requireAuth = (req,res,next) => req.session.user ? next() : res.status(401).json({error:"Faça login para continuar."});
const ADMIN_EMAIL = String(process.env.ADMIN_EMAIL || "admin@teste.com").trim().toLowerCase();
const requireAdmin = (req,res,next) => (req.session.user?.role === "admin" && String(req.session.user.email||"").toLowerCase() === ADMIN_EMAIL) ? next() : res.status(403).json({error:"Acesso restrito ao administrador."});
const cleanUser = u => ({id:u.id,name:u.name,email:u.email,role:u.role,referralCode:u.referral_code});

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
  const {name,email,password,referralCode} = req.body;
  if(!name?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email||"") || (password||"").length<8)
    return res.status(400).json({error:"Informe nome, e-mail válido e senha com pelo menos 8 caracteres."});
  const ref = referralCode ? await pool.query("SELECT id FROM users WHERE referral_code=$1",[referralCode.trim().toUpperCase()]) : {rows:[]};
  const code = require("crypto").randomBytes(4).toString("hex").toUpperCase();
  try {
    const hash=await bcrypt.hash(password,12);
    const result=await pool.query("INSERT INTO users(name,email,password_hash,referral_code,referred_by) VALUES($1,$2,$3,$4,$5) RETURNING *",
      [name.trim(),email.toLowerCase(),hash,code,ref.rows[0]?.id||null]);
    req.session.user=cleanUser(result.rows[0]); res.status(201).json({user:req.session.user});
  } catch(e) { if(e.code==="23505") return res.status(409).json({error:"Este e-mail já está cadastrado."}); throw e; }
}));
app.post("/api/login", asyncRoute(async(req,res)=>{
  const {email,password}=req.body;
  const r=await pool.query("SELECT * FROM users WHERE LOWER(email)=LOWER($1)",[String(email||"").toLowerCase()]);
  if(!r.rowCount || !(await bcrypt.compare(password||"",r.rows[0].password_hash))) return res.status(401).json({error:"E-mail ou senha incorretos."});
  req.session.regenerate(err=>{ if(err) return res.status(500).json({error:"Não foi possível iniciar sessão."}); req.session.user=cleanUser(r.rows[0]); res.json({user:req.session.user}); });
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
app.get("/admin", (req,res)=>res.redirect("/"));
app.use(express.static(path.join(__dirname,"public")));
app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
app.use((err,req,res,next)=>{console.error(err);res.status(500).json({error:"Erro interno. Verifique os logs do servidor."});});

init().then(()=>app.listen(PORT,"0.0.0.0",()=>console.log(`TESTE rodando na porta ${PORT}`))).catch(e=>{console.error("Falha ao iniciar:",e);process.exit(1);});
