"use strict";
// Coupon configuration and redemption; amounts are credited into the unified simulated wallet.
const wallet=require("./demo-wallet");
const {randomInt}=require("node:crypto");
const bad=(message,status=400)=>Object.assign(new Error(message),{status});
const int=(v,min,max)=>{if(!/^\d+$/.test(String(v??""))||!Number.isSafeInteger(Number(v))||Number(v)<min||Number(v)>max)throw bad("Número inválido.");return Number(v)};
function cents(v){const s=String(v??"").replace(",",".");if(!/^\d{1,6}(?:\.\d{1,2})?$/.test(s))throw bad("Valor inválido.");const [a,b=""]=s.split(".");return Number(a)*100+Number(b.padEnd(2,"0"))}
const text=(v,min,max)=>{const s=String(v??"").trim();if(s.length<min||s.length>max)throw bad("Texto inválido.");return s};
const code=v=>{const s=text(v,3,40).toUpperCase();if(!/^[A-Z0-9_-]+$/.test(s))throw bad("Código inválido.");return s};
const day=v=>{const s=String(v??"");if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s)throw bad("Data inválida.");return s};
const couponInput=b=>{const min=cents(b.min),max=cents(b.max);if(min<1||max<min)throw bad("Confira os valores mínimo e máximo.");return [code(b.code),min,max,int(b.max_uses,1,1000000),day(b.valid_until),b.active===true]};
// Keep legacy coupon tables untouched: old installations use a different schema.
// All current credit coupon operations use dedicated tables. Import once, preserving
// used codes and per-user history; legacy coupons without expiry remain disabled.
async function init(pool){await tx(pool,async c=>{
 await c.query("SELECT pg_advisory_xact_lock(435032519)");
 await c.query(`
 CREATE TABLE IF NOT EXISTS promo_wallets(user_id INTEGER PRIMARY KEY REFERENCES users(id),balance_cents BIGINT NOT NULL DEFAULT 0 CHECK(balance_cents>=0));
 CREATE TABLE IF NOT EXISTS promo_entries(id BIGSERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),delta_cents BIGINT NOT NULL CHECK(delta_cents<>0),category TEXT NOT NULL,reason TEXT NOT NULL,actor_id INTEGER REFERENCES users(id),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 CREATE INDEX IF NOT EXISTS promo_entries_user ON promo_entries(user_id,id DESC);
 CREATE TABLE IF NOT EXISTS store_credit_coupons(
  id SERIAL PRIMARY KEY,code TEXT UNIQUE NOT NULL,min_cents INTEGER NOT NULL CHECK(min_cents>0),
  max_cents INTEGER NOT NULL CHECK(max_cents>=min_cents),max_uses INTEGER NOT NULL CHECK(max_uses>0),
  valid_until DATE,active BOOLEAN NOT NULL DEFAULT FALSE,CHECK(NOT active OR valid_until IS NOT NULL)
 );
 CREATE TABLE IF NOT EXISTS store_credit_redemptions(
  coupon_id INTEGER NOT NULL REFERENCES store_credit_coupons(id),user_id INTEGER NOT NULL REFERENCES users(id),
  amount_cents INTEGER NOT NULL CHECK(amount_cents>0),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source TEXT NOT NULL DEFAULT 'current' CHECK(source IN ('current','previous','historical')),
  PRIMARY KEY(coupon_id,user_id)
 );
 CREATE TABLE IF NOT EXISTS store_credit_migrations(name TEXT PRIMARY KEY,completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 ALTER TABLE retail_checkin_config ADD COLUMN IF NOT EXISTS reward_cents INTEGER NOT NULL DEFAULT 0 CHECK(reward_cents>=0);
 ALTER TABLE retail_orders ADD COLUMN IF NOT EXISTS credit_cents INTEGER NOT NULL DEFAULT 0 CHECK(credit_cents>=0 AND credit_cents<=discount_cents);
 `);
 const done=await c.query("SELECT name FROM store_credit_migrations WHERE name='legacy-coupons-v1'");
 if(done.rowCount)return;
 const tables=(await c.query("SELECT to_regclass('promo_coupons') IS NOT NULL AS coupons,to_regclass('promo_redemptions') IS NOT NULL AS previous,to_regclass('promo_coupon_redemptions') IS NOT NULL AS historical")).rows[0];
 if(tables.coupons){
  // to_jsonb makes optional legacy fields safe even when the column does not exist.
  // Never invent an expiry or automatically enable a previously historical coupon.
  await c.query(`
   INSERT INTO store_credit_coupons(code,min_cents,max_cents,max_uses,valid_until,active)
   SELECT DISTINCT ON (UPPER(BTRIM(c.code))) UPPER(BTRIM(c.code)),c.min_cents,c.max_cents,c.max_uses,
    NULLIF(to_jsonb(c)->>'valid_until','')::date,
    (c.active IS TRUE AND NULLIF(to_jsonb(c)->>'valid_until','') IS NOT NULL
       AND COUNT(*) OVER (PARTITION BY UPPER(BTRIM(c.code)))=1)
   FROM promo_coupons c
   WHERE c.code IS NOT NULL AND BTRIM(c.code)<>'' AND c.min_cents>0 AND c.max_cents>=c.min_cents AND c.max_uses>0
   ORDER BY UPPER(BTRIM(c.code)),c.id
   ON CONFLICT(code) DO NOTHING
  `);
  // Copy usages, not balances or wallet credits. Historical use still counts
  // against the coupon and prevents a second redemption by the same customer.
  const importUses=async(table,source)=>c.query(`
   INSERT INTO store_credit_redemptions(coupon_id,user_id,amount_cents,created_at,source)
   SELECT n.id,d.user_id,d.amount_cents,COALESCE(d.created_at,NOW()),$1
   FROM ${table} d JOIN promo_coupons old ON old.id=d.coupon_id
   JOIN store_credit_coupons n ON n.code=UPPER(BTRIM(old.code))
   JOIN users u ON u.id=d.user_id
   WHERE d.amount_cents>0
   ORDER BY d.created_at NULLS LAST
   ON CONFLICT(coupon_id,user_id) DO NOTHING
  `,[source]);
  if(tables.previous)await importUses("promo_redemptions","previous");
  if(tables.historical)await importUses("promo_coupon_redemptions","historical");
 }
 await c.query("INSERT INTO store_credit_migrations(name) VALUES('legacy-coupons-v1') ON CONFLICT DO NOTHING");
})}
async function tx(pool,fn){const c=await pool.connect();try{await c.query("BEGIN");const r=await fn(c);await c.query("COMMIT");return r}catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}}
const {lockWallet,change,view}=wallet;
function install({app,pool,requireAuth,requireAdmin,requireCustomer}){
 const wrap=f=>async(r,s,n)=>{try{if(r.method&&r.method!=="GET"&&r.is&&!r.is("application/json"))throw bad("Envie JSON.",415);await f(r,s)}catch(e){if(e.status)return s.status(e.status).json({error:e.message});if(e.code==="23505")return s.status(409).json({error:"Código ou registro já utilizado."});n(e)}};
 const admin=(m,p,f)=>app[m](p,requireAuth,requireAdmin,wrap(f)),customer=(m,p,f)=>app[m](p,requireAuth,requireCustomer,wrap(f)),uid=r=>r.session.user.id;
 customer("get","/api/promo/me",async(r,s)=>s.json(await view(pool,uid(r))));
 admin("get","/api/promo/customers/:id",async(r,s)=>{const id=int(r.params.id,1,2147483647);if(!(await pool.query("SELECT id FROM users WHERE id=$1 AND role='customer'",[id])).rowCount)throw bad("Cliente não encontrado.",404);s.json(await view(pool,id))});
 admin("post","/api/promo/customers/:id",async(r,s)=>{const id=int(r.params.id,1,2147483647),amount=cents(r.body.amount),reason=text(r.body.reason,5,300);if(!amount||!["credit","debit"].includes(r.body.action))throw bad("Informe a operação e o valor.");await tx(pool,async c=>{if(!(await c.query("SELECT id FROM users WHERE id=$1 AND role='customer' FOR UPDATE",[id])).rowCount)throw bad("Cliente não encontrado.",404);const target=r.body.wallet??"available";if(!["available","purchase"].includes(target))throw bad("Carteira inválida.");await (target==="purchase"?wallet.changePurchase:change)(c,id,r.body.action==="debit"?-amount:amount,"adjustment",reason,uid(r))});s.json(await view(pool,id))});
 admin("get","/api/promo/coupons",async(r,s)=>s.json((await pool.query("SELECT c.*,c.valid_until::text AS valid_until,(SELECT COUNT(*) FROM store_credit_redemptions d WHERE d.coupon_id=c.id) AS uses FROM store_credit_coupons c ORDER BY c.id DESC")).rows));
 admin("get","/api/promo/redemptions",async(r,s)=>s.json((await pool.query("SELECT d.amount_cents,d.created_at,d.source,c.code,u.name,u.email FROM store_credit_redemptions d JOIN store_credit_coupons c ON c.id=d.coupon_id JOIN users u ON u.id=d.user_id ORDER BY d.created_at DESC LIMIT 500")).rows));
 admin("post","/api/promo/coupons",async(r,s)=>s.status(201).json((await pool.query("INSERT INTO store_credit_coupons(code,min_cents,max_cents,max_uses,valid_until,active) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",couponInput(r.body))).rows[0]));
 admin("put","/api/promo/coupons/:id",async(r,s)=>{const id=int(r.params.id,1,2147483647),v=couponInput(r.body);s.json(await tx(pool,async c=>{if(!(await c.query("SELECT id FROM store_credit_coupons WHERE id=$1 FOR UPDATE",[id])).rowCount)throw bad("Cupom não encontrado.",404);const uses=Number((await c.query("SELECT COUNT(*) AS n FROM store_credit_redemptions WHERE coupon_id=$1",[id])).rows[0].n);if(uses>v[3])throw bad("Limite abaixo dos resgates realizados.");return (await c.query("UPDATE store_credit_coupons SET code=$1,min_cents=$2,max_cents=$3,max_uses=$4,valid_until=$5,active=$6 WHERE id=$7 RETURNING *",[...v,id])).rows[0]}))});
 customer("post","/api/promo/redeem",async(r,s)=>{const k=code(r.body.code);s.json(await tx(pool,async c=>{const cp=(await c.query("SELECT * FROM store_credit_coupons WHERE code=$1 AND active AND valid_until>=((NOW() AT TIME ZONE 'America/Sao_Paulo')::date) FOR UPDATE",[k])).rows[0];if(!cp)throw bad("Cupom inválido, inativo ou vencido.");const n=(await c.query("SELECT COUNT(*) AS n,COUNT(*) FILTER(WHERE user_id=$2) AS personal FROM store_credit_redemptions WHERE coupon_id=$1",[cp.id,uid(r)])).rows[0];if(Number(n.n)>=cp.max_uses||Number(n.personal))throw bad("Cupom já utilizado ou limite atingido.",409);const amount=randomInt(cp.min_cents,cp.max_cents+1);await c.query("INSERT INTO store_credit_redemptions(coupon_id,user_id,amount_cents) VALUES($1,$2,$3)",[cp.id,uid(r),amount]);const balance=await change(c,uid(r),amount,"coupon","Cupom "+cp.code);return {amount_cents:amount,balance_cents:balance}}))});
}
module.exports={init,install,change,lockWallet,couponInput,cents};
