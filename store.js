const smsSecurity=require('./sms-security');
const registrationSecurity=require('./registration-security');
"use strict";
const bcrypt=require("bcryptjs");
const {imageData}=require("./announcement");
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const int=(v,min,max,label)=>{const s=String(v??"");if(!/^\d+$/.test(s)||!Number.isSafeInteger(Number(s))||Number(s)<min||Number(s)>max)throw fail(label+" inválido.");return Number(s)};
const id=v=>int(v,1,2147483647,"ID");
const text=(v,max,label,required=true)=>{if(typeof v!=="string"||(required&&!v.trim())||v.trim().length>max)throw fail(label+" inválido.");return v.trim()};
const email=v=>{const s=text(v,254,"E-mail").toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))throw fail("E-mail inválido.");return s};
const nameFields=b=>({name:text(b?.name,80,"Nome"),surname:text(b?.surname??"",100,"Sobrenome",false),phone:text(b?.phone??"",40,"Telefone",false)});
const password=v=>{if(typeof v!=="string"||v.length<8||Buffer.byteLength(v)>72)throw fail("A senha deve ter de 8 a 72 bytes.");return v};
const brlPrice=v=>{const x=String(v??"").replace(",",".");if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(x)||Number(x)<=0)throw fail("Preço em reais inválido.");return Number(x).toFixed(2)};
function dailyCents(value=0){
 const raw=String(value).trim().replace(",",".");
 if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(raw))throw fail("Informe o valor diário com até duas casas decimais.");
 return Math.round(Number(raw)*100);
}
const productInput=b=>({imageChanged:Object.hasOwn(b||{},"image"),image:Object.hasOwn(b||{},"image")?imageData(b.image):null,daily:dailyCents(b?.daily_amount),name:text(b?.name,100,"Nome"),description:text(b?.description??"",2000,"Descrição",false),price:brlPrice(b?.price),stock:int(b?.stock,0,1000000,"Estoque"),duration:int(b?.duration_days,1,3650,"Duração"),category:id(b?.category_id),limit:int(b?.user_limit,1,100,"Limite por produto"),points:int(b?.game_points??0,0,10000,"Pontos por compra"),active:b?.active===true});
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
 ALTER TABLE products ADD COLUMN IF NOT EXISTS daily_cents INTEGER NOT NULL DEFAULT 0 CHECK(daily_cents>=0);
 ALTER TABLE products ADD COLUMN IF NOT EXISTS duration_days INTEGER NOT NULL DEFAULT 30;
 ALTER TABLE products ADD COLUMN IF NOT EXISTS user_limit INTEGER NOT NULL DEFAULT 1;
 ALTER TABLE products ADD COLUMN IF NOT EXISTS image_data TEXT;
 ALTER TABLE products ADD COLUMN IF NOT EXISTS image_revision INTEGER NOT NULL DEFAULT 0;
 CREATE TABLE IF NOT EXISTS shop_orders (
  id BIGSERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),product_id INTEGER NOT NULL REFERENCES products(id),
  product_name TEXT NOT NULL,category_id INTEGER NOT NULL REFERENCES shop_categories(id),category_name TEXT NOT NULL,
  credit_price INTEGER NOT NULL CHECK(credit_price>0),duration_days INTEGER NOT NULL CHECK(duration_days>0),
  request_id UUID NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),expires_at TIMESTAMPTZ NOT NULL,
  UNIQUE(user_id,request_id)
 );
 CREATE INDEX IF NOT EXISTS shop_orders_active_idx ON shop_orders(user_id,expires_at,category_id,product_id);

 `);
}
async function tx(pool,fn){const c=await pool.connect();try{await c.query("BEGIN");const v=await fn(c);await c.query("COMMIT");return v}catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}}
const profileColumns="id,name,surname,phone,email,created_at,blocked,sms_verified_phone";
const orderColumns="o.id,o.user_id,o.product_id,o.product_name,o.category_id,o.category_name,o.duration_days,o.created_at,o.expires_at, CASE WHEN o.expires_at>NOW() THEN 'active' ELSE 'ended' END AS access_status";
function install({app,pool,requireAuth,requireAdmin,requireCustomer,adminEmail,vip}){
 const wrap=fn=>async(req,res,next)=>{try{await fn(req,res)}catch(e){if(e.status)return res.status(e.status).json({error:e.message});if(e.code==="23505")return res.status(409).json({error:"Este registro já existe."});next(e)}};
 const auth=(m,p,f)=>app[m](p,requireAuth,wrap(f)),admin=(m,p,f)=>app[m](p,requireAuth,requireAdmin,wrap(f)),customer=(m,p,f)=>app[m](p,requireAuth,requireCustomer,wrap(f));
 const uid=r=>r.session.user.id;
 auth("get","/api/profile",async(r,s)=>{const q=await pool.query("SELECT "+profileColumns+" FROM users WHERE id=$1",[uid(r)]);s.json(q.rows[0])});
 auth("put","/api/profile",async(r,s)=>{const p=nameFields(r.body);const v=await pool.query("UPDATE users SET name=$1,surname=$2,phone=CASE WHEN sms_verified_phone IS NULL THEN $3 ELSE sms_verified_phone END WHERE id=$4 AND (sms_verified_phone IS NULL OR sms_verified_phone=$3) RETURNING "+profileColumns,[p.name,p.surname,p.phone,uid(r)]);if(!v.rowCount)throw fail("O telefone verificado não pode ser alterado diretamente. Contate o suporte.",409);r.session.user.name=v.rows[0].name;s.json(v.rows[0])});
 auth("post","/api/profile/password",async(r,s)=>{const next=password(r.body?.password);const v=await pool.query("SELECT password_hash FROM users WHERE id=$1",[uid(r)]);if(r.session.user.isOwner)throw fail("Altere a senha do proprietário nas variáveis do serviço.");if(typeof r.body.current!=="string"||!(await bcrypt.compare(r.body.current,v.rows[0].password_hash)))throw fail("Senha atual incorreta.");const hash=await bcrypt.hash(next,12);
 if(smsSecurity.config().required&&r.session.user.role==="customer"){const proof=await smsSecurity.verifyChange(r,pool,registrationSecurity.limit,bcrypt);const changed=await pool.query("UPDATE users SET password_hash=$1,auth_version=auth_version+1,sms_verified_phone=$4,phone=$4 WHERE id=$2 AND auth_version=$3 AND phone=$5 AND role='customer' AND blocked=FALSE RETURNING id",[hash,proof.id,proof.version,proof.phone,proof.originalPhone]);if(!changed.rowCount)throw fail("Conta alterada. Solicite outro código.",409)}
 else await pool.query("UPDATE users SET password_hash=$1,auth_version=auth_version+1 WHERE id=$2",[hash,uid(r)]);r.session.destroy(()=>s.json({ok:true}))});
 admin("get","/api/customers",async(r,s)=>{const q=await pool.query(`SELECT u.id,u.name,u.surname,u.phone,u.email,u.created_at,u.blocked,host(u.signup_ip) signup_ip,host(u.last_ip) last_ip,u.referred_by,ARRAY(SELECT v.id FROM users v WHERE v.role='customer' AND v.id<>u.id AND (v.signup_ip IN (u.signup_ip,u.last_ip) OR v.last_ip IN (u.signup_ip,u.last_ip)) ORDER BY v.id) linked_ids,(SELECT COUNT(*) FROM shop_orders o WHERE o.user_id=u.id)::int purchases FROM users u WHERE u.role='customer' ORDER BY u.created_at DESC`);s.json(q.rows)});
 admin("put","/api/customers/:id/access",async(r,s)=>{const cid=id(r.params.id),blocked=r.body?.blocked;if(typeof blocked!=="boolean")throw fail("Ação inválida.");const q=await pool.query("UPDATE users SET blocked=$1,auth_version=auth_version+CASE WHEN blocked<>$1 THEN 1 ELSE 0 END WHERE id=$2 AND role='customer' AND LOWER(TRIM(email))<>$3 AND bc_closed_at IS NULL RETURNING id,blocked",[blocked,cid,adminEmail]);if(!q.rowCount)throw fail("Cliente não encontrado ou conta protegida.",404);s.json(q.rows[0])});
 admin("get","/api/customers/:id",async(r,s)=>{const cid=id(r.params.id);const q=await pool.query("SELECT "+profileColumns+" FROM users WHERE role='customer' AND id=$1",[cid]);if(!q.rowCount)throw fail("Cliente não encontrado.",404);const [orders,old]=await Promise.all([pool.query("SELECT "+orderColumns+" FROM shop_orders o WHERE o.user_id=$1 ORDER BY o.id DESC",[cid]),pool.query("SELECT o.id,o.created_at,o.status,COALESCE(json_agg(json_build_object('name',i.product_name,'quantity',i.quantity)) FILTER(WHERE i.id IS NOT NULL),'[]') AS items FROM orders o LEFT JOIN order_items i ON i.order_id=o.id WHERE o.user_id=$1 GROUP BY o.id ORDER BY o.id DESC",[cid])]);s.json({profile:q.rows[0],orders:orders.rows,legacy_orders:old.rows})});
 admin("put","/api/customers/:id",async(r,s)=>{const cid=id(r.params.id),p=nameFields(r.body),mail=email(r.body.email);if(mail===adminEmail)throw fail("E-mail reservado ao administrador.");if(r.body.password&&smsSecurity.config().required)throw fail("Com SMS ativo, o cliente deve alterar a própria senha mediante código.",409);const hash=r.body.password?await bcrypt.hash(password(r.body.password),12):null;
 const result=await tx(pool,async c=>{const original=await c.query("SELECT id,email,sms_verified_phone FROM users WHERE id=$1 AND role='customer' FOR UPDATE",[cid]);if(!original.rowCount)throw fail("Cliente não encontrado.",404);if(original.rows[0].sms_verified_phone&&original.rows[0].sms_verified_phone!==p.phone)throw fail("Telefone verificado protegido.",409);const dup=await c.query("SELECT id FROM users WHERE LOWER(TRIM(email))=$1 AND id<>$2",[mail,cid]);if(dup.rowCount)throw fail("E-mail em uso.",409);const revoke=hash||original.rows[0].email!==mail;return(await c.query("UPDATE users SET name=$1,surname=$2,phone=$3,email=$4,password_hash=COALESCE($5,password_hash),auth_version=auth_version+$6 WHERE id=$7 RETURNING "+profileColumns,[p.name,p.surname,p.phone,mail,hash,revoke?1:0,cid])).rows[0]});s.json(result)});
 auth("get","/api/categories",async(r,s)=>{const q=await pool.query("SELECT * FROM shop_categories "+(r.session.user.role==="admin"?"":"WHERE active=TRUE")+" ORDER BY name");s.json(q.rows)});
 const catInput=b=>({name:text(b?.name,80,"Nome"),description:text(b?.description??"",300,"Descrição",false),limit:int(b?.active_limit,1,100,"Limite por cliente"),active:b?.active===true});
 admin("post","/api/categories",async(r,s)=>{const p=catInput(r.body);s.status(201).json((await pool.query("INSERT INTO shop_categories(name,description,active_limit,active) VALUES($1,$2,$3,$4) RETURNING *",[p.name,p.description,p.limit,p.active])).rows[0])});
 admin("put","/api/categories/:id",async(r,s)=>{const p=catInput(r.body);const q=await pool.query("UPDATE shop_categories SET name=$1,description=$2,active_limit=$3,active=$4 WHERE id=$5 RETURNING *",[p.name,p.description,p.limit,p.active,id(r.params.id)]);if(!q.rowCount)throw fail("Categoria não encontrada.",404);s.json(q.rows[0])});
 auth("get","/api/products",async(r,s)=>{const a=r.session.user.role==="admin";const q=await pool.query(`SELECT p.id,p.name,p.description,p.price,p.stock,p.active,p.shop_category_id,p.duration_days,p.daily_cents,p.user_limit,p.game_points,p.loyalty_team,${vip?"p.vip_early_level,p.vip_public_at,":""}CASE WHEN p.image_data IS NOT NULL THEN '/api/products/'||p.id||'/image?v='||p.image_revision ELSE NULL END AS image_url,c.name AS category_name,c.active_limit,c.active AS category_active
 FROM products p LEFT JOIN shop_categories c ON c.id=p.shop_category_id ${a?"":"WHERE p.active=TRUE AND (c.active=TRUE OR p.shop_category_id IS NULL) AND p.price > 0 AND p.loyalty_team=(SELECT loyalty_team FROM users WHERE id=$1)"} ORDER BY p.price ASC,p.id ASC`,a?[]:[uid(r)]);const progress=!a&&vip?await vip.progress(pool,uid(r)):null;s.json(progress?q.rows.filter(p=>vip.isEarlyAllowed(p,progress)):q.rows)});
 auth("get","/api/products/:id/image",async(r,s)=>{
  const a=r.session.user.role==="admin";if(!a&&vip){const p=(await pool.query("SELECT vip_early_level,vip_public_at FROM products WHERE id=$1",[id(r.params.id)])).rows[0];if(p&&!(await vip.canAccess(pool,uid(r),p))){const owned=await pool.query("SELECT 1 FROM retail_orders WHERE product_id=$1 AND user_id=$2 AND status='paid' UNION ALL SELECT 1 FROM shop_orders WHERE product_id=$1 AND user_id=$2",[id(r.params.id),uid(r)]);if(!owned.rowCount)throw fail("Imagem não encontrada.",404)}}const q=await pool.query("SELECT p.image_data FROM products p LEFT JOIN shop_categories c ON c.id=p.shop_category_id WHERE p.id=$1 AND p.image_data IS NOT NULL "+(a?"":"AND ((p.active=TRUE AND (c.active=TRUE OR p.shop_category_id IS NULL) AND p.price>0 AND p.loyalty_team=(SELECT loyalty_team FROM users WHERE id=$2)) OR EXISTS(SELECT 1 FROM retail_orders o WHERE o.product_id=p.id AND o.user_id=$2 AND o.status='paid') OR EXISTS(SELECT 1 FROM shop_orders o WHERE o.product_id=p.id AND o.user_id=$2))"),a?[id(r.params.id)]:[id(r.params.id),uid(r)]);
  if(!q.rowCount)throw fail("Imagem não encontrada.",404);
  const data=imageData(q.rows[0].image_data);const m=/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(data||"");if(!m)throw fail("Imagem não encontrada.",404);
  s.set("Cache-Control","no-store");s.type(m[1]).send(Buffer.from(m[2],"base64"));
 });
 admin("post","/api/products",async(r,s)=>{const p=productInput(r.body);const q=await pool.query("INSERT INTO products(name,description,price,stock,active,shop_category_id,duration_days,user_limit,game_points,daily_cents,image_data) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id,name,description,price,stock,active",[p.name,p.description,p.price,p.stock,p.active,p.category,p.duration,p.limit,p.points,p.daily,p.image]);s.status(201).json(q.rows[0])});
 admin("put","/api/products/:id",async(r,s)=>{const p=productInput(r.body);const q=await pool.query("UPDATE products SET name=$1,description=$2,price=$3,stock=$4,active=$5,shop_category_id=$6,duration_days=$7,user_limit=$8,game_points=$9,daily_cents=$10,image_data=CASE WHEN $11 THEN $12 ELSE image_data END,image_revision=image_revision+CASE WHEN $11 THEN 1 ELSE 0 END WHERE id=$13 RETURNING id,name,description,price,stock,active",[p.name,p.description,p.price,p.stock,p.active,p.category,p.duration,p.limit,p.points,p.daily,p.imageChanged,p.image,id(r.params.id)]);if(!q.rowCount)throw fail("Produto não encontrado.",404);s.json(q.rows[0])});
 auth("get","/api/orders",async(r,s)=>{const a=r.session.user.role==="admin";const q=await pool.query("SELECT "+orderColumns+",u.name AS customer FROM shop_orders o JOIN users u ON u.id=o.user_id "+(a?"":"WHERE o.user_id=$1")+" ORDER BY o.id DESC",a?[]:[uid(r)]);s.json(q.rows)});
 auth("get","/api/dashboard",async(r,s)=>{const a=r.session.user.role==="admin",u=uid(r);const filter=a?"":"WHERE user_id=$1",args=a?[]:[u];
  const [k,customers,recent,catalog]=await Promise.all([pool.query("SELECT COUNT(*) count,COUNT(*) FILTER(WHERE expires_at>NOW()) active FROM shop_orders "+filter,args),pool.query("SELECT COUNT(*) count FROM users WHERE role='customer'"),pool.query("SELECT "+orderColumns+",u.name customer FROM shop_orders o JOIN users u ON u.id=o.user_id "+(a?"":"WHERE o.user_id=$1")+" ORDER BY o.id DESC LIMIT 8",args),pool.query("SELECT COUNT(*) count FROM products")]);s.json({catalog:Number(catalog.rows[0].count),orders:Number(k.rows[0].count),active:Number(k.rows[0].active),customers:Number(customers.rows[0].count),recent:recent.rows})});
}
module.exports={init,install,productInput,nameFields,id,int};
