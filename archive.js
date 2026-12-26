"use strict";
// Historical records only. Never transfer, credit, redeem, pay, cancel or modify them.
const TABLES={
 wallets:"promo_wallets",entries:"promo_wallet_entries",checkin:"promo_checkin_claims",
 redemptions:"promo_coupon_redemptions",coupons:"promo_coupons",withdrawals:"promo_withdrawals",
 orders:"orders",items:"order_items",commissions:"commissions"
};
async function availableTables(db){
 const r=await db.query("SELECT "+Object.entries(TABLES).map(([key,name])=>"to_regclass('"+name+"') IS NOT NULL AS "+key).join(","));
 return r.rows[0];
}
async function readOnly(pool,fn){
 const db=await pool.connect();try{
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const t=await availableTables(db);const data=await fn(db,t);await db.query("COMMIT");return data;
 }catch(e){await db.query("ROLLBACK");throw e}finally{db.release()}
}
async function customerArchive(pool,uid){
 return readOnly(pool,async(db,t)=>{
  const fallback={rows:[]};
  const query=(flag,sql,args=[uid])=>flag?db.query(sql,args):Promise.resolve(fallback);
  const [w,e,k,c,s,o]=await Promise.all([
   query(t.wallets,"SELECT balance_cents FROM promo_wallets WHERE user_id=$1"),
   query(t.entries,"SELECT id,category,delta_cents,created_at FROM promo_wallet_entries WHERE user_id=$1 ORDER BY id DESC LIMIT 500"),
   query(t.checkin,"SELECT id,claim_date::text AS claim_date,cycle_day,amount_cents,created_at FROM promo_checkin_claims WHERE user_id=$1 ORDER BY id DESC LIMIT 500"),
   query(t.redemptions&&t.coupons,"SELECT r.id,c.code,r.amount_cents,r.created_at FROM promo_coupon_redemptions r JOIN promo_coupons c ON c.id=r.coupon_id WHERE r.user_id=$1 ORDER BY r.id DESC LIMIT 500"),
   query(t.withdrawals,"SELECT id,amount_cents,fee_cents,net_cents,status,created_at,due_at,resolved_at FROM promo_withdrawals WHERE user_id=$1 ORDER BY id DESC LIMIT 500"),
   query(t.orders&&t.items,"SELECT o.id,o.total,o.status,o.created_at,COALESCE(json_agg(json_build_object('name',i.product_name,'quantity',i.quantity)) FILTER(WHERE i.id IS NOT NULL),'[]') AS items FROM orders o LEFT JOIN order_items i ON i.order_id=o.id WHERE o.user_id=$1 GROUP BY o.id ORDER BY o.id DESC LIMIT 500")
  ]);
  return {tables:t,legacy_balance_cents:w.rows[0]?.balance_cents??null,entries:e.rows,checkins:k.rows,redemptions:c.rows,withdrawals:s.rows,orders:o.rows,limit:500};
 });
}
async function balanceOverview(pool){
 return readOnly(pool,async(db,t)=>{
  const wallets=t.wallets?"w.balance_cents":"NULL::bigint";
  const join=t.wallets?"LEFT JOIN promo_wallets w ON w.user_id=u.id":"";
  const claims=t.checkin?"(SELECT COUNT(*) FROM promo_checkin_claims c WHERE c.user_id=u.id)":"NULL";
  const coupons=t.redemptions?"(SELECT COUNT(*) FROM promo_coupon_redemptions c WHERE c.user_id=u.id)":"NULL";
  const withdrawals=t.withdrawals?"(SELECT COUNT(*) FROM promo_withdrawals w2 WHERE w2.user_id=u.id AND w2.status='pending')":"NULL";
  const r=await db.query(`SELECT u.id,u.name,u.surname,u.email,${wallets} AS legacy_balance_cents,${claims} AS checkins,${coupons} AS redemptions,${withdrawals} AS legacy_pending_count FROM users u ${join} WHERE u.role='customer' ORDER BY u.id`);
  return {tables:t,customers:r.rows};
 });
}
// Dedicated historical views for reconciliation. No financial actions are exposed.
const ADMIN_SECTIONS={
 checkin:{table:"checkin",sql:"SELECT c.id,u.name,u.email,c.claim_date::text AS claim_date,c.cycle_day,c.amount_cents FROM promo_checkin_claims c JOIN users u ON u.id=c.user_id ORDER BY c.id DESC LIMIT 500"},
 coupons:{table:"coupons",sql:"SELECT c.id,c.code,COALESCE(to_jsonb(c)->>'mode',CASE WHEN c.min_cents=c.max_cents THEN 'fixed' ELSE 'random' END) AS mode,c.min_cents,c.max_cents,c.max_uses,c.active,(to_jsonb(c)->>'created_at')::timestamptz AS created_at FROM promo_coupons c ORDER BY c.id DESC LIMIT 500"},
 withdrawals:{table:"withdrawals",sql:"SELECT w.id,u.name,u.email,w.amount_cents,w.fee_cents,w.net_cents,w.status,w.created_at FROM promo_withdrawals w JOIN users u ON u.id=w.user_id ORDER BY CASE WHEN w.status='pending' THEN 0 ELSE 1 END,w.id DESC LIMIT 500"},
 referrals:{sql:"SELECT u.id,u.name,u.email,u.referral_code,r.name AS referred_by_name,u.created_at FROM users u LEFT JOIN users r ON r.id=u.referred_by WHERE u.role='customer' ORDER BY u.id DESC LIMIT 500"},
 commissions:{table:"commissions",sql:"SELECT c.id,u.name,c.order_id,c.amount,c.status,c.created_at FROM commissions c LEFT JOIN users u ON u.id=c.referrer_id ORDER BY c.id DESC LIMIT 500"}
};
async function adminSection(pool,section){
 if(!Object.hasOwn(ADMIN_SECTIONS,section))return null;
 return readOnly(pool,async(db,t)=>{
  const spec=ADMIN_SECTIONS[section],available=!spec.table||t[spec.table];
  if(!available)return {available:false,rows:[],limit:500};
  const sql=section==="coupons"&&t.redemptions?spec.sql.replace("AS created_at FROM","AS created_at,(SELECT COUNT(*) FROM promo_coupon_redemptions r WHERE r.coupon_id=c.id) AS uses FROM"):spec.sql;
  const r=await db.query(sql);
  return {available:true,rows:r.rows,limit:500};
 });
}
function install({app,pool,requireAuth,requireCustomer,requireAdmin}){
 const wrap=fn=>async(req,res,next)=>{try{await fn(req,res)}catch(e){next(e)}};
 app.get("/api/archive/me",requireAuth,requireCustomer,wrap(async(req,res)=>res.json(await customerArchive(pool,req.session.user.id))));
 app.get("/api/admin/archive",requireAuth,requireAdmin,wrap(async(req,res)=>res.json(await balanceOverview(pool))));
 app.get("/api/admin/archive/section/:section",requireAuth,requireAdmin,wrap(async(req,res)=>{
  const result=await adminSection(pool,req.params.section);
  if(!result)return res.status(404).json({error:"Seção não encontrada."});
  res.json(result);
 }));
 app.get("/api/admin/archive/:id",requireAuth,requireAdmin,wrap(async(req,res)=>{
  const value=String(req.params.id);if(!/^\d{1,10}$/.test(value)||Number(value)<1||Number(value)>2147483647)return res.status(400).json({error:"Cliente inválido."});
  const found=await pool.query("SELECT id,name,surname,email FROM users WHERE id=$1 AND role='customer'",[Number(value)]);if(!found.rowCount)return res.status(404).json({error:"Cliente não encontrado."});
  res.json({...await customerArchive(pool,Number(value)),profile:found.rows[0]});
 }));
}
module.exports={install,customerArchive,balanceOverview,availableTables,adminSection};
