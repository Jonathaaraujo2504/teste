"use strict";
const bcrypt=require("bcryptjs");
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const int=(v,min,max,label)=>{const s=String(v??"");if(!/^\d+$/.test(s)||!Number.isSafeInteger(Number(s))||Number(s)<min||Number(s)>max)throw fail(label+" inválido.");return Number(s)};
const id=v=>int(v,1,2147483647,"ID");
const text=(v,max,label,required=true)=>{if(typeof v!=="string"||(required&&!v.trim())||v.trim().length>max)throw fail(label+" inválido.");return v.trim()};
const email=v=>{const s=text(v,254,"E-mail").toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))throw fail("E-mail inválido.");return s};
const nameFields=b=>({name:text(b?.name,80,"Nome"),surname:text(b?.surname??"",100,"Sobrenome",false),phone:text(b?.phone??"",40,"Telefone",false)});
const password=v=>{if(typeof v!=="string"||v.length<8||Buffer.byteLength(v)>72)throw fail("A senha deve ter de 8 a 72 bytes.");return v};
const productInput=b=>({name:text(b?.name,100,"Nome"),description:text(b?.description??"",2000,"Descrição",false),credits:int(b?.credit_price,1,10000000,"Preço em créditos"),stock:int(b?.stock,0,1000000,"Estoque"),duration:int(b?.duration_days,1,3650,"Duração"),category:id(b?.category_id),limit:int(b?.user_limit,1,100,"Limite por produto"),active:b?.active===true});
async function init(pool){
 await pool.query(`
 ALTER TABLE users ADD COLUMN IF NOT EXISTS surname TEXT NOT NULL DEFAULT '';
 ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
 ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_version INTEGER NOT NULL DEFAULT 0;
 CREATE TABLE IF NOT EXISTS shop_categories (
  id SERIAL PRIMARY KEY,name TEXT UNIQUE NOT NULL,description TEXT NOT NULL DEFAULT '',active_limit INTEGER NOT NULL CHECK(active_limit BETWEEN 1 AND 100),active BOOLEAN NOT NULL DEFAULT TRUE
 );
 ALTER TABLE products ADD COLUMN IF NOT EXISTS shop_category_id INTEGER REFERENCES shop_categories(id);
 ALTER TABLE products ADD COLUMN IF NOT EXISTS credit_price INTEGER CHECK(credit_price>0);
 ALTER TABLE products ADD COLUMN IF NOT EXISTS duration_days INTEGER NOT NULL DEFAULT 30;
 ALTER TABLE products ADD COLUMN IF NOT EXISTS user_limit INTEGER NOT NULL DEFAULT 1;
 CREATE TABLE IF NOT EXISTS shop_credit_wallets (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),balance BIGINT NOT NULL DEFAULT 0 CHECK(balance BETWEEN 0 AND 1000000000)
 );
 CREATE TABLE IF NOT EXISTS shop_credit_entries (
  id BIGSERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),delta INTEGER NOT NULL,kind TEXT NOT NULL,
  note TEXT NOT NULL,order_id BIGINT,actor_id INTEGER REFERENCES users(id),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
 );
 CREATE TABLE IF NOT EXISTS shop_orders (
  id BIGSERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),product_id INTEGER NOT NULL REFERENCES products(id),
  product_name TEXT NOT NULL,category_id INTEGER NOT NULL REFERENCES shop_categories(id),category_name TEXT NOT NULL,
  credit_price INTEGER NOT NULL CHECK(credit_price>0),duration_days INTEGER NOT NULL CHECK(duration_days>0),
  request_id UUID NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),expires_at TIMESTAMPTZ NOT NULL,
  UNIQUE(user_id,request_id)
 );
 CREATE INDEX IF NOT EXISTS shop_orders_active_idx ON shop_orders(user_id,expires_at,category_id,product_id);
 CREATE INDEX IF NOT EXISTS shop_credit_entries_idx ON shop_credit_entries(user_id,id DESC);
 `);
}
async function tx(pool,fn){const c=await pool.connect();try{await c.query("BEGIN");const v=await fn(c);await c.query("COMMIT");return v}catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}}
async function walletLock(c,uid){await c.query("INSERT INTO shop_credit_wallets(user_id) VALUES($1) ON CONFLICT DO NOTHING",[uid]);return Number((await c.query("SELECT balance FROM shop_credit_wallets WHERE user_id=$1 FOR UPDATE",[uid])).rows[0].balance)}
async function walletChange(c,uid,delta,kind,note,orderId,actor){
 const q=await c.query("UPDATE shop_credit_wallets SET balance=balance+$2 WHERE user_id=$1 AND balance+$2 BETWEEN 0 AND 1000000000 RETURNING balance",[uid,delta]);
 if(!q.rowCount)throw fail("Créditos insuficientes ou limite atingido.",409);
 await c.query("INSERT INTO shop_credit_entries(user_id,delta,kind,note,order_id,actor_id) VALUES($1,$2,$3,$4,$5,$6)",[uid,delta,kind,note,orderId,actor]);return Number(q.rows[0].balance)
}
const profileColumns="id,name,surname,phone,email,created_at";
const orderColumns="o.*, CASE WHEN o.expires_at>NOW() THEN 'active' ELSE 'ended' END AS access_status";
function install({app,pool,requireAuth,requireAdmin,requireCustomer,adminEmail}){
 const wrap=fn=>async(req,res,next)=>{try{await fn(req,res)}catch(e){if(e.status)return res.status(e.status).json({error:e.message});if(e.code==="23505")return res.status(409).json({error:"Este registro já existe."});next(e)}};
 const auth=(m,p,f)=>app[m](p,requireAuth,wrap(f)),admin=(m,p,f)=>app[m](p,requireAuth,requireAdmin,wrap(f)),customer=(m,p,f)=>app[m](p,requireAuth,requireCustomer,wrap(f));
 const uid=r=>r.session.user.id;
 auth("get","/api/profile",async(r,s)=>{const q=await pool.query("SELECT "+profileColumns+" FROM users WHERE id=$1",[uid(r)]);s.json(q.rows[0])});
 auth("put","/api/profile",async(r,s)=>{const p=nameFields(r.body);const v=await pool.query("UPDATE users SET name=$1,surname=$2,phone=$3 WHERE id=$4 RETURNING "+profileColumns,[p.name,p.surname,p.phone,uid(r)]);r.session.user.name=v.rows[0].name;s.json(v.rows[0])});
 auth("post","/api/profile/password",async(r,s)=>{const next=password(r.body?.password);const v=await pool.query("SELECT password_hash FROM users WHERE id=$1",[uid(r)]);if(r.session.user.role==="admin")throw fail("Altere a senha do administrador nas variáveis do serviço.");if(typeof r.body.current!=="string"||!(await bcrypt.compare(r.body.current,v.rows[0].password_hash)))throw fail("Senha atual incorreta.");const hash=await bcrypt.hash(next,12);await pool.query("UPDATE users SET password_hash=$1,auth_version=auth_version+1 WHERE id=$2",[hash,uid(r)]);r.session.destroy(()=>s.json({ok:true}))});
 admin("get","/api/customers",async(r,s)=>{const q=await pool.query(`SELECT u.id,u.name,u.surname,u.phone,u.email,u.created_at,COALESCE(w.balance,0) balance,(SELECT COUNT(*) FROM shop_orders o WHERE o.user_id=u.id)::int purchases FROM users u LEFT JOIN shop_credit_wallets w ON w.user_id=u.id WHERE u.role='customer' ORDER BY u.created_at DESC`);s.json(q.rows)});
 admin("get","/api/customers/:id",async(r,s)=>{const cid=id(r.params.id);const q=await pool.query("SELECT "+profileColumns+" FROM users WHERE role='customer' AND id=$1",[cid]);if(!q.rowCount)throw fail("Cliente não encontrado.",404);const [orders,w,old]=await Promise.all([pool.query("SELECT "+orderColumns+" FROM shop_orders o WHERE o.user_id=$1 ORDER BY o.id DESC",[cid]),pool.query("SELECT balance FROM shop_credit_wallets WHERE user_id=$1",[cid]),pool.query("SELECT o.id,o.created_at,o.status,COALESCE(json_agg(json_build_object('name',i.product_name,'quantity',i.quantity)) FILTER(WHERE i.id IS NOT NULL),'[]') AS items FROM orders o LEFT JOIN order_items i ON i.order_id=o.id WHERE o.user_id=$1 GROUP BY o.id ORDER BY o.id DESC",[cid])]);s.json({profile:q.rows[0],orders:orders.rows,balance:Number(w.rows[0]?.balance||0),legacy_orders:old.rows})});
 admin("put","/api/customers/:id",async(r,s)=>{const cid=id(r.params.id),p=nameFields(r.body),mail=email(r.body.email);if(mail===adminEmail)throw fail("E-mail reservado ao administrador.");const hash=r.body.password?await bcrypt.hash(password(r.body.password),12):null;
 const result=await tx(pool,async c=>{const original=await c.query("SELECT id,email FROM users WHERE id=$1 AND role='customer' FOR UPDATE",[cid]);if(!original.rowCount)throw fail("Cliente não encontrado.",404);const dup=await c.query("SELECT id FROM users WHERE LOWER(TRIM(email))=$1 AND id<>$2",[mail,cid]);if(dup.rowCount)throw fail("E-mail em uso.",409);const revoke=hash||original.rows[0].email!==mail;return(await c.query("UPDATE users SET name=$1,surname=$2,phone=$3,email=$4,password_hash=COALESCE($5,password_hash),auth_version=auth_version+$6 WHERE id=$7 RETURNING "+profileColumns,[p.name,p.surname,p.phone,mail,hash,revoke?1:0,cid])).rows[0]});s.json(result)});
 admin("post","/api/customers/:id/credits",async(r,s)=>{const cid=id(r.params.id),amount=int(r.body?.amount,1,100000,"Quantidade"),note=text(r.body?.note,200,"Motivo");const balance=await tx(pool,async c=>{const found=await c.query("SELECT id FROM users WHERE id=$1 AND role='customer'",[cid]);if(!found.rowCount)throw fail("Cliente não encontrado.",404);await walletLock(c,cid);return walletChange(c,cid,amount,"grant",note,null,uid(r))});s.json({balance})});
 customer("get","/api/wallet",async(r,s)=>{const [w,e]=await Promise.all([pool.query("SELECT balance FROM shop_credit_wallets WHERE user_id=$1",[uid(r)]),pool.query("SELECT id,delta,kind,note,created_at FROM shop_credit_entries WHERE user_id=$1 ORDER BY id DESC LIMIT 100",[uid(r)])]);s.json({balance:Number(w.rows[0]?.balance||0),entries:e.rows})});
 auth("get","/api/categories",async(r,s)=>{const q=await pool.query("SELECT * FROM shop_categories "+(r.session.user.role==="admin"?"":"WHERE active=TRUE")+" ORDER BY name");s.json(q.rows)});
 const catInput=b=>({name:text(b?.name,80,"Nome"),description:text(b?.description??"",300,"Descrição",false),limit:int(b?.active_limit,1,100,"Limite por cliente"),active:b?.active===true});
 admin("post","/api/categories",async(r,s)=>{const p=catInput(r.body);s.status(201).json((await pool.query("INSERT INTO shop_categories(name,description,active_limit,active) VALUES($1,$2,$3,$4) RETURNING *",[p.name,p.description,p.limit,p.active])).rows[0])});
 admin("put","/api/categories/:id",async(r,s)=>{const p=catInput(r.body);const q=await pool.query("UPDATE shop_categories SET name=$1,description=$2,active_limit=$3,active=$4 WHERE id=$5 RETURNING *",[p.name,p.description,p.limit,p.active,id(r.params.id)]);if(!q.rowCount)throw fail("Categoria não encontrada.",404);s.json(q.rows[0])});
 auth("get","/api/products",async(r,s)=>{const a=r.session.user.role==="admin";const q=await pool.query(`SELECT p.*,c.name AS category_name,c.active_limit,c.active AS category_active
 FROM products p LEFT JOIN shop_categories c ON c.id=p.shop_category_id ${a?"":"WHERE p.active=TRUE AND c.active=TRUE AND p.credit_price IS NOT NULL"} ORDER BY p.created_at DESC`);s.json(q.rows)});
 admin("post","/api/products",async(r,s)=>{const p=productInput(r.body);const q=await pool.query("INSERT INTO products(name,description,price,stock,active,shop_category_id,credit_price,duration_days,user_limit) VALUES($1,$2,0,$3,$4,$5,$6,$7,$8) RETURNING *",[p.name,p.description,p.stock,p.active,p.category,p.credits,p.duration,p.limit]);s.status(201).json(q.rows[0])});
 admin("put","/api/products/:id",async(r,s)=>{const p=productInput(r.body);const q=await pool.query("UPDATE products SET name=$1,description=$2,stock=$3,active=$4,shop_category_id=$5,credit_price=$6,duration_days=$7,user_limit=$8 WHERE id=$9 RETURNING *",[p.name,p.description,p.stock,p.active,p.category,p.credits,p.duration,p.limit,id(r.params.id)]);if(!q.rowCount)throw fail("Produto não encontrado.",404);s.json(q.rows[0])});
 auth("get","/api/orders",async(r,s)=>{const a=r.session.user.role==="admin";const q=await pool.query("SELECT "+orderColumns+",u.name AS customer FROM shop_orders o JOIN users u ON u.id=o.user_id "+(a?"":"WHERE o.user_id=$1")+" ORDER BY o.id DESC",a?[]:[uid(r)]);s.json(q.rows)});
 customer("post","/api/orders",async(r,s)=>{
  const productId=id(r.body?.product_id),request=String(r.body?.request_id||"");
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(request))throw fail("Identificador de compra inválido.");
  const result=await tx(pool,async c=>{
   const balance=await walletLock(c,uid(r));
   const previous=await c.query("SELECT * FROM shop_orders WHERE user_id=$1 AND request_id=$2",[uid(r),request]);if(previous.rowCount)return previous.rows[0];
   const q=await c.query("SELECT p.*,c.name category_name,c.active_limit,c.active category_active FROM products p JOIN shop_categories c ON c.id=p.shop_category_id WHERE p.id=$1 AND p.active=TRUE FOR UPDATE OF p,c",[productId]);
   const p=q.rows[0];if(!p||!p.category_active||!p.credit_price||p.stock<1)throw fail("Produto indisponível.",409);
   if(balance<p.credit_price)throw fail("Créditos insuficientes.",409);
   const counts=(await c.query("SELECT COUNT(*) FILTER(WHERE product_id=$2) AS product_count,COUNT(*) FILTER(WHERE category_id=$3) AS category_count FROM shop_orders WHERE user_id=$1 AND expires_at>NOW()",[uid(r),p.id,p.shop_category_id])).rows[0];
   if(Number(counts.product_count)>=p.user_limit||Number(counts.category_count)>=p.active_limit)throw fail("Limite de produtos ativos atingido. Aguarde o fim da validade.",409);
   const o=(await c.query("INSERT INTO shop_orders(user_id,product_id,product_name,category_id,category_name,credit_price,duration_days,request_id,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,NOW()+($7::integer*INTERVAL '24 hours')) RETURNING *",[uid(r),p.id,p.name,p.shop_category_id,p.category_name,p.credit_price,p.duration_days,request])).rows[0];
   await walletChange(c,uid(r),-p.credit_price,"purchase","Compra: "+p.name,o.id,uid(r));await c.query("UPDATE products SET stock=stock-1 WHERE id=$1",[p.id]);return o;
  });s.status(201).json(result) 
 });
 auth("get","/api/dashboard",async(r,s)=>{const a=r.session.user.role==="admin",u=uid(r);const filter=a?"":"WHERE user_id=$1",args=a?[]:[u];
  const [k,customers,recent]=await Promise.all([pool.query("SELECT COALESCE(SUM(credit_price),0) total,COUNT(*) count,COUNT(*) FILTER(WHERE expires_at>NOW()) active FROM shop_orders "+filter,args),pool.query("SELECT COUNT(*) count FROM users WHERE role='customer'"),pool.query("SELECT "+orderColumns+",u.name customer FROM shop_orders o JOIN users u ON u.id=o.user_id "+(a?"":"WHERE o.user_id=$1")+" ORDER BY o.id DESC LIMIT 8",args)]);s.json({sales:Number(k.rows[0].total),orders:Number(k.rows[0].count),active:Number(k.rows[0].active),customers:Number(customers.rows[0].count),recent:recent.rows})});
}
module.exports={init,install,productInput,nameFields,id,int};
