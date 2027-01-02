"use strict";
// Loyalty demonstration. All monetary values are internal simulated BRL cents.
// No payment gateway or automatic transfer is invoked by this module.
const wallet=require("./demo-wallet");
const percent=require("./coupon-percent");
const bad=(message,status=400)=>Object.assign(new Error(message),{status});
const int=(x,min,max)=>{if(!/^\d+$/.test(String(x??""))||!Number.isSafeInteger(Number(x))||Number(x)<min||Number(x)>max)throw bad("Número inválido.");return Number(x)};
const money=x=>int(x,0,100000000);
function validateLevels(rows){
 if(!Array.isArray(rows)||rows.length!==7)throw bad("Configure os sete níveis.");
 const out=rows.map((r,i)=>{
  if(Number(r.level)!==i+1)throw bad("Nível inválido.");
  const level=i+1,enabled=r.enabled===true,own=money(r.own_cents),referrals=int(r.referrals,0,100000),refSpend=money(r.ref_spend_cents),daily=money(r.checkin_cents),weekly=money(r.weekly_cents),monthly=money(r.monthly_cents);
  if(enabled&&(!own||!referrals||!refSpend))throw bad("Níveis ativos precisam de requisitos positivos.");
  if((level<5&&weekly)||(level<6&&monthly))throw bad("Benefício semanal a partir do VIP 5; mensal a partir do VIP 6.");
  const fee=level<2?1000:int(r.withdraw_fee_bps??1000,0,1000),reward=level<2?0:money(r.rank_reward_cents??0),coupon=money(r.coupon_cents??0),couponBps=int(r.coupon_bps??0,0,9999),commission=level<4?null:(Array.isArray(r.commission_bps)?r.commission_bps.map(x=>int(x,0,10000)):null);
  if(commission&&commission.length!==3)throw bad("Informe três porcentagens de comissão.");
  return {level,enabled,own_cents:own,referrals,ref_spend_cents:refSpend,checkin_cents:daily,weekly_cents:weekly,monthly_cents:monthly,early_access:r.early_access===true,withdraw_fee_bps:fee,rank_reward_cents:reward,coupon_cents:coupon,coupon_bps:couponBps,commission_bps:commission};
 });
 for(let i=1;i<out.length;i++){const a=out[i-1],b=out[i];if(b.enabled&&(!a.enabled||b.own_cents<a.own_cents||b.referrals<a.referrals||b.ref_spend_cents<a.ref_spend_cents||b.withdraw_fee_bps>a.withdraw_fee_bps||(b.own_cents===a.own_cents&&b.referrals===a.referrals&&b.ref_spend_cents===a.ref_spend_cents)))throw bad("Ative os níveis em sequência com requisitos crescentes.");}
 return out;
}
async function init(pool){await pool.query(`
 CREATE TABLE IF NOT EXISTS vip_levels(level INTEGER PRIMARY KEY CHECK(level BETWEEN 1 AND 7), enabled BOOLEAN NOT NULL DEFAULT FALSE, own_cents INTEGER NOT NULL DEFAULT 0, referrals INTEGER NOT NULL DEFAULT 0, ref_spend_cents INTEGER NOT NULL DEFAULT 0, checkin_cents INTEGER NOT NULL DEFAULT 0, weekly_cents INTEGER NOT NULL DEFAULT 0, monthly_cents INTEGER NOT NULL DEFAULT 0, early_access BOOLEAN NOT NULL DEFAULT FALSE);
 ALTER TABLE vip_levels ADD COLUMN IF NOT EXISTS withdraw_fee_bps INTEGER NOT NULL DEFAULT 1000 CHECK(withdraw_fee_bps BETWEEN 0 AND 1000);
 ALTER TABLE vip_levels ADD COLUMN IF NOT EXISTS rank_reward_cents INTEGER NOT NULL DEFAULT 0 CHECK(rank_reward_cents>=0);
 ALTER TABLE vip_levels ADD COLUMN IF NOT EXISTS coupon_cents INTEGER NOT NULL DEFAULT 0 CHECK(coupon_cents>=0);
 ALTER TABLE vip_levels ADD COLUMN IF NOT EXISTS commission_bps INTEGER[];
 CREATE TABLE IF NOT EXISTS vip_rank_awards(user_id INTEGER NOT NULL REFERENCES users(id),level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 7),reward_cents INTEGER NOT NULL CHECK(reward_cents>=0),coupon_cents INTEGER NOT NULL CHECK(coupon_cents>=0),coupon_order_id INTEGER REFERENCES retail_orders(id),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,level));
 ALTER TABLE vip_levels ADD COLUMN IF NOT EXISTS coupon_bps INTEGER NOT NULL DEFAULT 0 CHECK(coupon_bps BETWEEN 0 AND 9999);
 ALTER TABLE vip_rank_awards ADD COLUMN IF NOT EXISTS coupon_bps INTEGER NOT NULL DEFAULT 0 CHECK(coupon_bps BETWEEN 0 AND 9999);
 ALTER TABLE retail_orders ADD COLUMN IF NOT EXISTS vip_coupon_level INTEGER;
 INSERT INTO vip_levels(level) SELECT generate_series(1,7) ON CONFLICT DO NOTHING;
 CREATE TABLE IF NOT EXISTS vip_bonus_requests(id BIGSERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),kind TEXT NOT NULL CHECK(kind IN ('weekly','monthly')),period_start DATE NOT NULL,level INTEGER NOT NULL,amount_cents INTEGER NOT NULL CHECK(amount_cents>0),status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','denied')),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),reviewed_at TIMESTAMPTZ,reviewed_by INTEGER REFERENCES users(id),UNIQUE(user_id,kind,period_start));
 ALTER TABLE products ADD COLUMN IF NOT EXISTS vip_early_level INTEGER NOT NULL DEFAULT 0 CHECK(vip_early_level BETWEEN 0 AND 7);
 ALTER TABLE products ADD COLUMN IF NOT EXISTS vip_public_at TIMESTAMPTZ;
 CREATE INDEX IF NOT EXISTS vip_bonus_user ON vip_bonus_requests(user_id,created_at DESC);
 `)}
async function levels(db){return (await db.query("SELECT * FROM vip_levels ORDER BY level")).rows}
async function progress(db,uid){
 const own=Number((await db.query("SELECT COALESCE(SUM(wallet_paid_cents),0) AS total FROM retail_orders WHERE user_id=$1 AND status='paid'",[uid])).rows[0].total);
 const refs=(await db.query("SELECT u.id,COALESCE(SUM(o.wallet_paid_cents),0) AS total FROM users u LEFT JOIN retail_orders o ON o.user_id=u.id AND o.status='paid' WHERE u.role='customer' AND u.referred_by=$1 AND u.id<>$1 GROUP BY u.id",[uid])).rows;
 const rows=(await levels(db)).map(r=>({...r,qualified:r.ref_spend_cents>0?refs.filter(x=>Number(x.total)>=r.ref_spend_cents).length:0}));
 let level=0;
 for(const r of rows){if(!r.enabled||own<r.own_cents||r.qualified<r.referrals)break;level=r.level}
 return {level,own_cents:own,referrals_total:refs.length,levels:rows,current:rows.find(r=>r.level===level)||null};
}
async function effectiveCheckin(db,uid,base){const p=await progress(db,uid);return {level:p.level,reward_cents:p.current?Number(p.current.checkin_cents)||0:Number(base)||0}}
async function withdrawalRate(db,uid){const p=await progress(db,uid);return p.level>=2?Number(p.current.withdraw_fee_bps??1000):1000}
async function commissionRates(db,uid,base){const p=await progress(db,uid);return p.level>=4&&Array.isArray(p.current?.commission_bps)&&p.current.commission_bps.length===3?p.current.commission_bps:base}
async function syncAwards(db,uid,p){
 for(const r of p.levels.filter(x=>x.level<=p.level)){
  await db.query("INSERT INTO vip_rank_awards(user_id,level,reward_cents,coupon_cents,coupon_bps) VALUES($1,$2,$3,$4,$5) ON CONFLICT(user_id,level) DO NOTHING",[uid,r.level,0,0,Number(r.coupon_bps)||0]);
 }
}
async function awards(db,uid){return (await db.query("SELECT level,reward_cents,coupon_cents,coupon_bps,coupon_order_id,created_at FROM vip_rank_awards WHERE user_id=$1 ORDER BY level DESC",[uid])).rows}
async function registerAwards(pool,uid){return tx(pool,async c=>{await c.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[uid]);const p=await progress(c,uid);await syncAwards(c,uid,p);return p})}
async function couponFor(db,uid,level,price){
 const p=await progress(db,uid);await syncAwards(db,uid,p);
 const a=(await db.query("SELECT * FROM vip_rank_awards WHERE user_id=$1 AND level=$2 FOR UPDATE",[uid,level])).rows[0];
 if(!a||Number(a.coupon_order_id))throw bad("Cupom VIP indisponível para esta compra.",409);
 if(Number(a.coupon_bps))return percent.discount(price,Number(a.coupon_bps));
 if(!Number(a.coupon_cents)||Number(a.coupon_cents)>=price)throw bad("Cupom VIP indisponível para esta compra.",409);
 return Number(a.coupon_cents)
}
async function useCoupon(db,uid,level,orderId){const q=await db.query("UPDATE vip_rank_awards SET coupon_order_id=$3 WHERE user_id=$1 AND level=$2 AND coupon_order_id IS NULL RETURNING level",[uid,level,orderId]);if(!q.rowCount)throw bad("Cupom VIP já utilizado.",409)}
function isEarlyAllowed(product,p,now=Date.now()){return !product.vip_early_level||!product.vip_public_at||Date.parse(product.vip_public_at)<=now||!!(p.current?.early_access&&p.level>=Number(product.vip_early_level))}
async function canAccess(db,uid,product){if(!product.vip_early_level||!product.vip_public_at||Date.parse(product.vip_public_at)<=Date.now())return true;return isEarlyAllowed(product,await progress(db,uid))}
async function tx(pool,fn){const c=await pool.connect();try{await c.query("BEGIN");const r=await fn(c);await c.query("COMMIT");return r}catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}}
const periodSql="SELECT date_trunc('week',NOW() AT TIME ZONE 'America/Sao_Paulo')::date::text AS weekly,date_trunc('month',NOW() AT TIME ZONE 'America/Sao_Paulo')::date::text AS monthly";
async function view(db,uid){const p=await registerAwards(db,uid);const periods=(await db.query(periodSql)).rows[0];const [history,checkins]=await Promise.all([db.query("SELECT id,kind,period_start::text,level,amount_cents,status,created_at FROM vip_bonus_requests WHERE user_id=$1 ORDER BY id DESC LIMIT 100",[uid]),db.query("SELECT delta_cents AS amount_cents,reason,created_at FROM unified_wallet_entries WHERE user_id=$1 AND category='checkin' ORDER BY id DESC LIMIT 100",[uid])]);return {...p,periods,history:history.rows,checkins:checkins.rows,rank_awards:await awards(db,uid),mode:"simulation"}}
function install({app,pool,requireAuth,requireAdmin,requireCustomer}){
 const wrap=f=>async(r,s,n)=>{try{if(r.method!=="GET"&&r.is&&!r.is("application/json"))throw bad("Envie JSON.",415);await f(r,s)}catch(e){if(e.status)return s.status(e.status).json({error:e.message});if(e.code==="23505")return s.status(409).json({error:"Registro já existe."});n(e)}};
 const a=(m,p,f)=>app[m](p,requireAuth,requireAdmin,wrap(f)),u=(m,p,f)=>app[m](p,requireAuth,requireCustomer,wrap(f)),uid=r=>r.session.user.id;
 u("get","/api/vip/me",async(r,s)=>{s.set("Cache-Control","no-store").json(await view(pool,uid(r)))});
 a("get","/api/admin/vip",async(r,s)=>{const [l,b,p]=await Promise.all([levels(pool),pool.query("SELECT b.*,u.name,u.email FROM vip_bonus_requests b JOIN users u ON u.id=b.user_id ORDER BY (b.status='pending') DESC,b.id DESC LIMIT 200"),pool.query("SELECT id,name,vip_early_level,vip_public_at FROM products ORDER BY name")]);const members=(await pool.query(`WITH spend AS (SELECT user_id,SUM(wallet_paid_cents) AS total FROM retail_orders WHERE status='paid' GROUP BY user_id), recent AS (SELECT id,name,email FROM users WHERE role='customer' ORDER BY id DESC LIMIT 200) SELECT u.id,u.name,u.email,COALESCE(s.total,0) AS own_cents,COALESCE((SELECT MAX(v.level) FROM vip_levels v WHERE v.enabled AND v.own_cents<=COALESCE(s.total,0) AND (SELECT COUNT(*) FROM users r JOIN spend rs ON rs.user_id=r.id WHERE r.role='customer' AND r.referred_by=u.id AND r.id<>u.id AND rs.total>=v.ref_spend_cents)>=v.referrals),0) AS level FROM recent u LEFT JOIN spend s ON s.user_id=u.id ORDER BY level DESC,u.id DESC`)).rows;const rank_awards=(await pool.query("SELECT a.*,u.name FROM vip_rank_awards a JOIN users u ON u.id=a.user_id WHERE a.reward_cents>0 ORDER BY a.created_at DESC LIMIT 200")).rows;s.json({levels:l,requests:b.rows,products:p.rows,members,rank_awards})});
 a("put","/api/admin/vip",async(r,s)=>{const rows=validateLevels(r.body?.levels);await tx(pool,async c=>{for(const r of rows)await c.query("UPDATE vip_levels SET enabled=$2,own_cents=$3,referrals=$4,ref_spend_cents=$5,checkin_cents=$6,weekly_cents=$7,monthly_cents=$8,early_access=$9,withdraw_fee_bps=$10,rank_reward_cents=$11,coupon_cents=$12,commission_bps=$13,coupon_bps=$14 WHERE level=$1",[r.level,r.enabled,r.own_cents,r.referrals,r.ref_spend_cents,r.checkin_cents,r.weekly_cents,r.monthly_cents,r.early_access,r.withdraw_fee_bps,r.rank_reward_cents,r.coupon_cents,r.commission_bps,r.coupon_bps])});s.json({ok:true})});
 a("put","/api/admin/vip/checkin",async(r,s)=>{const vals=r.body?.values;if(!Array.isArray(vals)||vals.length!==7)throw bad("Informe sete valores.");await tx(pool,async c=>{const rows=await levels(c);const updated=validateLevels(rows.map((l,i)=>({...l,checkin_cents:money(vals[i])})));for(const l of updated)await c.query("UPDATE vip_levels SET checkin_cents=$2 WHERE level=$1",[l.level,l.checkin_cents])});s.json({ok:true})});
 a("put","/api/admin/vip/product/:id",async(r,s)=>{const id=int(r.params.id,1,2147483647),level=int(r.body?.level,0,7);const at=level?new Date(r.body?.public_at):null;if(level&&(!at||!Number.isFinite(at.getTime())||at.getTime()<=Date.now()))throw bad("Informe uma data futura para liberação geral.");const result=await pool.query("UPDATE products SET vip_early_level=$2,vip_public_at=$3 WHERE id=$1 RETURNING id",[id,level,at?.toISOString()||null]);if(!result.rowCount)throw bad("Produto não encontrado.",404);s.json({ok:true})});
 u("post","/api/vip/bonus",async(r,s)=>{const kind=r.body?.kind;if(!["weekly","monthly"].includes(kind))throw bad("Benefício inválido.");const result=await tx(pool,async c=>{await c.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[uid(r)]);const p=await progress(c,uid(r)),period=(await c.query(periodSql)).rows[0][kind];const amount=Number(p.current?.[kind+"_cents"]||0);if(!amount||p.level<(kind==="weekly"?5:6))throw bad("Benefício não habilitado.",409);const q=await c.query("INSERT INTO vip_bonus_requests(user_id,kind,period_start,level,amount_cents) VALUES($1,$2,$3,$4,$5) ON CONFLICT(user_id,kind,period_start) DO NOTHING RETURNING id",[uid(r),kind,period,p.level,amount]);if(!q.rowCount)throw bad("Benefício já solicitado neste período.",409);return q.rows[0]});s.status(201).json(result)});
 a("post","/api/admin/vip/bonus/:id",async(r,s)=>{const id=int(r.params.id,1,Number.MAX_SAFE_INTEGER),decision=r.body?.decision;if(!["approved","denied"].includes(decision))throw bad("Decisão inválida.");if(decision==="approved"&&r.body?.confirmed!==true)throw bad("Confirme o registro da bonificação interna.");await tx(pool,async c=>{const q=(await c.query("SELECT * FROM vip_bonus_requests WHERE id=$1 FOR UPDATE",[id])).rows[0];if(!q||q.status!=="pending")throw bad("Solicitação não pendente.",409);if(decision==="approved")await wallet.change(c,q.user_id,Number(q.amount_cents),"vip_bonus","Bonificação VIP "+q.level+" · "+q.kind,uid(r));await c.query("UPDATE vip_bonus_requests SET status=$2,reviewed_at=NOW(),reviewed_by=$3 WHERE id=$1",[id,decision,uid(r)])});s.json({ok:true})});
}
module.exports={init,install,levels,progress,effectiveCheckin,isEarlyAllowed,canAccess,validateLevels,withdrawalRate,commissionRates,syncAwards,awards,registerAwards,couponFor,useCoupon};
