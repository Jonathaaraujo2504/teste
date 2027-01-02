"use strict";
// Immediate purchases use the non-withdrawable simulated purchase balance.
const promo=require("./promo");
const percent=require("./coupon-percent");
const wallet=require("./demo-wallet");
const loyalty=require("./loyalty");
const bad=(message,status=400)=>Object.assign(new Error(message),{status});
const int=(v,min,max)=>{if(!/^\d+$/.test(String(v??""))||!Number.isSafeInteger(Number(v))||Number(v)<min||Number(v)>max)throw bad("Número inválido.");return Number(v)};
const id=v=>int(v,1,2147483647);
const txt=(v,min,max)=>{if(typeof v!=="string"||v.trim().length<min||v.trim().length>max)throw bad("Texto inválido.");return v.trim()};
const cents=v=>{const s=String(v??"").replace(",",".");if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(s))throw bad("Valor em reais inválido.");const [a,b=""]=s.split(".");return Number(a)*100+Number(b.padEnd(2,"0"))};
const code=v=>{const s=txt(v,3,40).toUpperCase();if(!/^[A-Z0-9_-]+$/.test(s))throw bad("Código inválido.");return s};
const day=v=>{if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw bad("Data inválida.");return v};
const time=v=>{if(typeof v!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))throw bad("Horário inválido.");return v};
const uuid=v=>{if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(String(v)))throw bad("Identificador inválido.");return String(v)};
async function tx(pool,fn){const c=await pool.connect();try{await c.query("BEGIN");const r=await fn(c);await c.query("COMMIT");return r}catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}}
async function init(pool){await pool.query(`
 CREATE TABLE IF NOT EXISTS retail_coupons(
 id SERIAL PRIMARY KEY,code TEXT UNIQUE NOT NULL,discount_cents INTEGER NOT NULL CHECK(discount_cents>0),max_uses INTEGER NOT NULL CHECK(max_uses>0),valid_until DATE NOT NULL,active BOOLEAN NOT NULL DEFAULT TRUE);
 CREATE TABLE IF NOT EXISTS retail_orders(
 id SERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),product_id INTEGER NOT NULL REFERENCES products(id),product_name TEXT NOT NULL,category_id INTEGER REFERENCES shop_categories(id),category_name TEXT NOT NULL,duration_days INTEGER NOT NULL,
 price_cents INTEGER NOT NULL CHECK(price_cents>0),discount_cents INTEGER NOT NULL CHECK(discount_cents>=0),total_cents INTEGER NOT NULL CHECK(total_cents>0),coupon_id INTEGER REFERENCES retail_coupons(id),request_id UUID NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending_payment' CHECK(status IN('pending_payment','paid','cancelled')),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),paid_at TIMESTAMPTZ,expires_at TIMESTAMPTZ,payment_ref TEXT UNIQUE,reviewed_by INTEGER REFERENCES users(id),reviewed_at TIMESTAMPTZ,
 UNIQUE(user_id,request_id),CHECK(total_cents=price_cents-discount_cents));
 ALTER TABLE retail_orders ADD COLUMN IF NOT EXISTS daily_cents INTEGER NOT NULL DEFAULT 0 CHECK(daily_cents>=0);
 ALTER TABLE retail_orders ADD COLUMN IF NOT EXISTS wallet_paid_cents INTEGER NOT NULL DEFAULT 0 CHECK(wallet_paid_cents>=0 AND wallet_paid_cents<=total_cents);
 -- Preserve rewards already credited by the former automatic system once.
 ALTER TABLE retail_orders ADD COLUMN IF NOT EXISTS claimed_days INTEGER;
 UPDATE retail_orders SET claimed_days=CASE WHEN status='paid' AND paid_at IS NOT NULL AND daily_cents>0 THEN
   LEAST(duration_days,GREATEST(0,(NOW() AT TIME ZONE 'America/Sao_Paulo')::date -
     (paid_at AT TIME ZONE 'America/Sao_Paulo')::date)) ELSE 0 END WHERE claimed_days IS NULL;
 ALTER TABLE retail_orders ALTER COLUMN claimed_days SET DEFAULT 0;
 ALTER TABLE retail_orders ALTER COLUMN claimed_days SET NOT NULL;
 CREATE OR REPLACE VIEW purchased_cycles AS
 SELECT id,user_id,product_name,category_name,paid_at,duration_days,daily_cents,
   claimed_days AS credited_days,
   LEAST(duration_days,GREATEST(0,(NOW() AT TIME ZONE 'America/Sao_Paulo')::date -
     (paid_at AT TIME ZONE 'America/Sao_Paulo')::date)) AS eligible_days,
   product_id
 FROM retail_orders WHERE status='paid' AND paid_at IS NOT NULL;
 CREATE TABLE IF NOT EXISTS retail_claim_audit(id BIGSERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),order_id INTEGER NOT NULL REFERENCES retail_orders(id),amount_cents BIGINT NOT NULL CHECK(amount_cents>0),days INTEGER NOT NULL CHECK(days>0),created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE INDEX IF NOT EXISTS retail_claim_audit_date ON retail_claim_audit(created_at);
 CREATE INDEX IF NOT EXISTS retail_orders_user ON retail_orders(user_id,status);
 CREATE TABLE IF NOT EXISTS retail_percent_coupons(id SERIAL PRIMARY KEY,code TEXT UNIQUE NOT NULL,discount_bps INTEGER NOT NULL CHECK(discount_bps BETWEEN 1 AND 9999),max_uses INTEGER NOT NULL CHECK(max_uses>0),valid_until DATE NOT NULL,active BOOLEAN NOT NULL DEFAULT TRUE);
 ALTER TABLE retail_orders ADD COLUMN IF NOT EXISTS percent_coupon_code TEXT;
 ALTER TABLE retail_orders ADD COLUMN IF NOT EXISTS percent_coupon_id INTEGER REFERENCES retail_percent_coupons(id);
 CREATE UNIQUE INDEX IF NOT EXISTS percent_coupon_user_once ON retail_orders(user_id,percent_coupon_id) WHERE status='paid' AND percent_coupon_id IS NOT NULL;
 CREATE INDEX IF NOT EXISTS percent_coupon_orders ON retail_orders(percent_coupon_id,status);
 CREATE INDEX IF NOT EXISTS retail_orders_coupon ON retail_orders(coupon_id,status);
 CREATE TABLE IF NOT EXISTS retail_checkin_config(id INTEGER PRIMARY KEY CHECK(id=1),active BOOLEAN NOT NULL DEFAULT FALSE,start_date DATE NOT NULL DEFAULT CURRENT_DATE,days INTEGER NOT NULL DEFAULT 7 CHECK(days BETWEEN 1 AND 90),opens TIME NOT NULL DEFAULT '00:00',closes TIME NOT NULL DEFAULT '23:59',CHECK(opens<closes));
 INSERT INTO retail_checkin_config(id) VALUES(1) ON CONFLICT DO NOTHING;
 CREATE TABLE IF NOT EXISTS retail_checkins(id SERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),day DATE NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(user_id,day));
 CREATE TABLE IF NOT EXISTS retail_payment_corrections(id SERIAL PRIMARY KEY,order_id INTEGER NOT NULL REFERENCES retail_orders(id),actor_id INTEGER NOT NULL REFERENCES users(id),old_cents INTEGER NOT NULL,new_cents INTEGER NOT NULL CHECK(new_cents>=0),document_ref TEXT UNIQUE NOT NULL,reason TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 `)}
const couponInput=b=>{const discount=cents(b?.discount);if(!discount)throw bad("Desconto deve ser maior que zero.");return [code(b?.code),discount,int(b?.max_uses,1,1000000),day(b?.valid_until),b?.active===true]};
function checkedDiscount(price,discount){if(discount>=price)throw bad("Este cupom não se aplica a este preço.");return discount}
const percentInput=b=>[code(b?.code),percent.basis(b?.percent),int(b?.max_uses,1,1000000),day(b?.valid_until),b?.active===true];
async function findPercentCoupon(db,uid,value,price,lock=false){
 const q=await db.query("SELECT * FROM retail_percent_coupons WHERE code=$1 AND active AND valid_until>= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date"+(lock?" FOR UPDATE":""),[value]);
 const c=q.rows[0];if(!c)throw bad("Cupom de desconto inválido ou vencido.",409);
 const uses=(await db.query("SELECT COUNT(*) AS uses,COUNT(*) FILTER(WHERE user_id=$2) AS own FROM retail_orders WHERE percent_coupon_id=$1 AND status='paid'",[c.id,uid])).rows[0];
 if(Number(uses.own)||Number(uses.uses)>=Number(c.max_uses))throw bad("Cupom já utilizado ou limite atingido.",409);
 return {id:c.id,code:c.code,discount_bps:Number(c.discount_bps),discount_cents:percent.discount(price,Number(c.discount_bps))};
}
const orderSelect="o.id,o.user_id,o.product_id,o.product_name,o.category_id,o.category_name,o.duration_days,o.price_cents,o.discount_cents,o.percent_coupon_id,o.vip_coupon_level,o.credit_cents,o.wallet_paid_cents,o.game_points,o.total_cents,o.status,o.created_at,o.paid_at,o.expires_at,CASE WHEN o.status='paid' AND o.expires_at>NOW() THEN 'active' WHEN o.status='paid' THEN 'ended' ELSE o.status END AS access_status";
const configSql="SELECT active,start_date::text,days,reward_cents,left(opens::text,5) AS opens,left(closes::text,5) AS closes,(NOW() AT TIME ZONE 'America/Sao_Paulo')::date::text AS today,to_char(NOW() AT TIME ZONE 'America/Sao_Paulo','HH24:MI') AS now_time,((NOW() AT TIME ZONE 'America/Sao_Paulo')::date-start_date+1) AS cycle_day FROM retail_checkin_config WHERE id=1";
function install({app,pool,requireAuth,requireAdmin,requireCustomer,teamReferrals,vip}){
 const wrap=f=>async(r,s,n)=>{try{if(r.method&&r.method!=="GET"&&r.is&&!r.is("application/json"))throw bad("Envie JSON.",415);await f(r,s)}catch(e){if(e.status)return s.status(e.status).json({error:e.message});if(e.code==="23505")return s.status(409).json({error:"Código, referência ou registro já utilizado."});n(e)}};
 const admin=(m,p,f)=>app[m](p,requireAuth,requireAdmin,wrap(f)),customer=(m,p,f)=>app[m](p,requireAuth,requireCustomer,wrap(f)),auth=(m,p,f)=>app[m](p,requireAuth,wrap(f)),uid=r=>r.session.user.id;
 admin("get","/api/retail/coupons",async(r,s)=>s.json((await pool.query("SELECT c.*, c.valid_until::text AS valid_until,(SELECT COUNT(*) FROM retail_orders o WHERE o.coupon_id=c.id AND o.status='paid') AS uses,(SELECT COUNT(*) FROM retail_orders o WHERE o.coupon_id=c.id AND o.status='pending_payment') AS reserved FROM retail_coupons c ORDER BY c.id DESC")).rows));
 admin("get","/api/retail/discount-coupons",async(r,s)=>s.json((await pool.query("SELECT c.*,c.valid_until::text AS valid_until,(SELECT COUNT(*) FROM retail_orders o WHERE o.percent_coupon_id=c.id AND o.status='paid') AS uses FROM retail_percent_coupons c ORDER BY c.id DESC")).rows));
 admin("post","/api/retail/discount-coupons",async(r,s)=>{const a=percentInput(r.body);s.status(201).json((await pool.query("INSERT INTO retail_percent_coupons(code,discount_bps,max_uses,valid_until,active) VALUES($1,$2,$3,$4,$5) RETURNING *",a)).rows[0])});
 admin("put","/api/retail/discount-coupons/:id",async(r,s)=>{const a=percentInput(r.body);const q=await pool.query("UPDATE retail_percent_coupons SET code=$1,discount_bps=$2,max_uses=$3,valid_until=$4,active=$5 WHERE id=$6 RETURNING *",[...a,id(r.params.id)]);if(!q.rowCount)throw bad("Cupom não encontrado.",404);s.json(q.rows[0])});
 customer("post","/api/retail/discount-quote",async(r,s)=>{
 const pid=id(r.body?.product_id),p=(await pool.query("SELECT p.price,p.loyalty_team,p.active,u.loyalty_team AS buyer_team FROM products p CROSS JOIN users u WHERE p.id=$1 AND u.id=$2",[pid,uid(r)])).rows[0];
 if(!p||!p.active||p.loyalty_team!==p.buyer_team)throw bad("Produto indisponível.",409);
 const price=cents(p.price),c=await findPercentCoupon(pool,uid(r),code(r.body?.coupon),price);
 s.json({...c,price_cents:price,total_cents:price-c.discount_cents});
 });
 customer("get","/api/my-products",async(r,s)=>{
   const q=await pool.query(`
     SELECT o.*,CASE WHEN p.image_data IS NOT NULL THEN '/api/products/'||p.id||'/image?v='||p.image_revision ELSE NULL END AS image_url,
       NOW() AS server_time,
       ((NOW() AT TIME ZONE 'America/Sao_Paulo')::date+1)::timestamp
         AT TIME ZONE 'America/Sao_Paulo' AS next_midnight
     FROM (
       SELECT id::text,user_id,product_name,category_name,paid_at,duration_days,daily_cents,credited_days,eligible_days,product_id
       FROM purchased_cycles WHERE user_id=$1
       UNION ALL
       SELECT 'C-'||id,user_id,product_name,category_name,created_at,duration_days,0,0,0,product_id
       FROM shop_orders WHERE user_id=$1
     ) o LEFT JOIN products p ON p.id=o.product_id ORDER BY paid_at DESC,o.id DESC`,[uid(r)]);
   s.set('Cache-Control','no-store').json(q.rows);
 });
 // The wallet reads claimed_days from purchased_cycles, so credit is counted
 // exactly once. Lock the same user row used by wallet updates.
 customer("post","/api/my-products/:id/claim",async(r,s)=>{
   const oid=id(r.params.id);
   const result=await tx(pool,async c=>{
     await c.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[uid(r)]);
     const q=await c.query(`UPDATE retail_orders o SET claimed_days=v.eligible_days
       FROM purchased_cycles v WHERE o.id=$1 AND o.user_id=$2 AND o.status='paid'
       AND v.id=o.id AND v.daily_cents>0 AND v.eligible_days>o.claimed_days
       RETURNING o.claimed_days-v.credited_days AS days,o.daily_cents,o.claimed_days,o.wallet_paid_cents`,[oid,uid(r)]);
     if(!q.rowCount)throw bad("Nenhum resgate disponível para este produto.",409);
     const days=Number(q.rows[0].days),amount=days*Number(q.rows[0].daily_cents);
     await c.query("INSERT INTO retail_claim_audit(user_id,order_id,amount_cents,days) VALUES($1,$2,$3,$4)",[uid(r),oid,amount,days]);
     if(teamReferrals&&Number(q.rows[0].wallet_paid_cents)>0){
       const end=Number(q.rows[0].claimed_days);
       for(let d=end-days+1;d<=end;d++)await teamReferrals.record(c,{memberId:uid(r),orderId:oid,kind:"claim",day:d,base:Number(q.rows[0].daily_cents)});
     }
     return {ok:true,days,amount_cents:amount};
   });
   s.json(result);
 });
 auth("get","/api/retail/orders",async(r,s)=>{const a=r.session.user.role==="admin";s.json((await pool.query("SELECT "+orderSelect+",u.name AS customer FROM retail_orders o JOIN users u ON u.id=o.user_id "+(a?"":"WHERE o.user_id=$1")+" ORDER BY o.id DESC",a?[]:[uid(r)])).rows)});
 customer("post","/api/retail/orders",async(r,s)=>{
 const pid=id(r.body?.product_id),request=uuid(r.body?.request_id);
 const discountCode=r.body?.coupon?code(r.body.coupon):null;
 if(discountCode&&r.body?.vip_coupon_level)throw bad("Use apenas um cupom por compra.");
 const expected=int(r.body?.expected_price_cents,1,999999999),vipCoupon=r.body?.vip_coupon_level?int(r.body.vip_coupon_level,1,7):null;
 const result=await tx(pool,async c=>{
  const buyer=await c.query("SELECT id,loyalty_team FROM users WHERE id=$1 FOR UPDATE",[uid(r)]);
  const prev=await c.query("SELECT * FROM retail_orders WHERE user_id=$1 AND request_id=$2",[uid(r),request]);
  if(prev.rowCount){
   const order=prev.rows[0];
   if(Number(order.product_id)!==pid||Number(order.price_cents)!==expected||Number(order.vip_coupon_level||0)!==Number(vipCoupon||0)||order.status!=="paid"||!!order.percent_coupon_id!==!!discountCode)throw bad("Identificador de compra já utilizado.",409);
   if(discountCode&&order.percent_coupon_code!==discountCode)throw bad("Identificador de compra já utilizado.",409);
   return order;
  }
  const p=(await c.query("SELECT p.*,c.name AS category_name,c.active AS category_active,c.active_limit FROM products p LEFT JOIN shop_categories c ON c.id=p.shop_category_id WHERE p.id=$1 FOR UPDATE OF p",[pid])).rows[0];
  if(!p||((p.loyalty_team||"nokia")!==(buyer.rows[0]?.loyalty_team||"nokia"))||!p.active||p.stock<1||(p.shop_category_id!==null&&!p.category_active))throw bad("Produto indisponível.",409);
  if(vip&&!(await vip.canAccess(c,uid(r),p)))throw bad("Produto ainda indisponível para seu nível VIP.",409);
  const price=cents(p.price);
  if(!price||price!==expected)throw bad("O preço mudou. Atualize a loja e confira o valor.",409);
  const counts=(await c.query("SELECT COUNT(*) FILTER(WHERE product_id=$2) AS products,COUNT(*) FILTER(WHERE category_id=$3) AS categories FROM (SELECT product_id,category_id FROM retail_orders WHERE user_id=$1 AND status='paid' AND expires_at>NOW() UNION ALL SELECT product_id,category_id FROM shop_orders WHERE user_id=$1 AND expires_at>NOW()) x",[uid(r),pid,p.shop_category_id])).rows[0];
  if(Number(counts.products)>=p.user_limit||(p.shop_category_id!==null&&Number(counts.categories)>=p.active_limit))throw bad("Limite de produtos ativos atingido.",409);
  // Same transaction: full price, stock, order, cycle and points. No external
  // payment is inferred and no historical real-money balance is debited.
  const applied=discountCode?await findPercentCoupon(c,uid(r),discountCode,price,true):null;
  const discount=vipCoupon?await vip.couponFor(c,uid(r),vipCoupon,price):applied?.discount_cents||0,total=price-discount;
  if((vipCoupon||discountCode)&&int(r.body?.expected_discount_cents,0,999999999)!==discount)throw bad("Desconto alterado. Confira o novo valor antes de comprar.",409);
  const available=await wallet.lockPurchase(c,uid(r));
  if(available<total)throw bad("Saldo de depósito insuficiente. Faça um depósito.",409);
  const stock=await c.query("UPDATE products SET stock=stock-1 WHERE id=$1 AND stock>0 RETURNING id",[pid]);
  if(!stock.rowCount)throw bad("Estoque insuficiente.",409);
  await wallet.changePurchase(c,uid(r),-total,"purchase","Compra imediata: "+p.name);
  const order=(await c.query(`
   INSERT INTO retail_orders(user_id,product_id,product_name,category_id,category_name,duration_days,price_cents,discount_cents,total_cents,request_id,credit_cents,wallet_paid_cents,game_points,daily_cents,status,paid_at,expires_at,vip_coupon_level,percent_coupon_id,percent_coupon_code)
   VALUES($1,$2,$3,$4,$5,$6::integer,$7,$11,$12,$8,0,$12,$9,$10,'paid',NOW(),NOW()+($6::integer * INTERVAL '24 hours'),$13,$14,$15) RETURNING *
   `,[uid(r),pid,p.name,p.shop_category_id,p.category_name||"Sem categoria",p.duration_days,price,request,Number(p.game_points||0),discount?Math.floor(Number(p.daily_cents||0)*total/price):Number(p.daily_cents||0),discount,total,vipCoupon,applied?.id||null,discountCode])).rows[0];
  if(vipCoupon)await vip.useCoupon(c,uid(r),vipCoupon,order.id);
  await loyalty.award(c,order);
  if(teamReferrals)await teamReferrals.record(c,{memberId:uid(r),orderId:order.id,kind:"purchase",base:total});
  return order;
 });if(vip){try{await vip.registerAwards(pool,uid(r));const parent=(await pool.query("SELECT referred_by FROM users WHERE id=$1",[uid(r)])).rows[0]?.referred_by;if(parent)await vip.registerAwards(pool,parent)}catch(e){console.warn("VIP benefício: sincronização será refeita no painel.",e.code||e.name)}}s.status(201).json(result)});
 admin("get","/api/retail/checkin",async(r,s)=>{const [config,rows]=await Promise.all([pool.query(configSql),pool.query("SELECT k.day::text,k.created_at,u.name,u.email FROM retail_checkins k JOIN users u ON u.id=k.user_id ORDER BY k.id DESC LIMIT 500")]);s.json({config:config.rows[0],rows:rows.rows,...(vip?{vip_levels:await vip.levels(pool)}:{})})});
 admin("put","/api/retail/checkin",async(r,s)=>{const b=r.body||{},start=day(b.start_date),n=int(b.days,1,90),open=time(b.opens),close=time(b.closes);if(open>=close)throw bad("A abertura deve ser antes do fechamento.");await pool.query("UPDATE retail_checkin_config SET active=$1,start_date=$2,days=$3,opens=$4,closes=$5,reward_cents=$6 WHERE id=1",[b.active===true,start,n,open,close,promo.cents(b.reward??"0")]);s.json({ok:true})});
 customer("get","/api/retail/checkin/me",async(r,s)=>{const conf=(await pool.query(configSql)).rows[0];const rows=(await pool.query("SELECT day::text FROM retail_checkins WHERE user_id=$1 AND day>=$2::date AND day<$2::date+$3::integer ORDER BY day",[uid(r),conf.start_date,conf.days])).rows;if(vip)Object.assign(conf,await vip.effectiveCheckin(pool,uid(r),conf.reward_cents));s.json({config:conf,rows})});
 customer("post","/api/retail/checkin/me",async(r,s)=>{const value=await tx(pool,async c=>{await c.query("SELECT id FROM retail_checkin_config WHERE id=1 FOR SHARE");const d=(await c.query(configSql)).rows[0];if(!d.active||Number(d.cycle_day)<1||Number(d.cycle_day)>d.days||d.now_time<d.opens||d.now_time>d.closes)throw bad("Check-in fora do período configurado.",409);const q=await c.query("INSERT INTO retail_checkins(user_id,day) VALUES($1,$2) ON CONFLICT(user_id,day) DO NOTHING RETURNING id",[uid(r),d.today]);if(!q.rowCount)throw bad("Check-in de hoje já registrado.",409);const effective=vip?await vip.effectiveCheckin(c,uid(r),d.reward_cents):{reward_cents:Number(d.reward_cents||0),level:0};if(effective.reward_cents>0)await promo.change(c,uid(r),effective.reward_cents,"checkin","Check-in "+d.today+(effective.level?" · VIP "+effective.level:""));return {ok:true,...effective}});s.json(value)});
 // Reconciliation is a separate immutable accounting note, never a wallet mutation.
 admin("get","/api/retail/customers/:id/payments",async(r,s)=>{const cid=id(r.params.id);const [orders,notes]=await Promise.all([pool.query("SELECT o.id,o.product_name,o.total_cents,o.payment_ref,COALESCE((SELECT new_cents FROM retail_payment_corrections n WHERE n.order_id=o.id ORDER BY n.id DESC LIMIT 1),o.total_cents) AS recorded_cents FROM retail_orders o WHERE o.user_id=$1 AND o.status='paid' AND o.wallet_paid_cents=0 ORDER BY o.id DESC",[cid]),pool.query("SELECT n.*,u.name AS actor FROM retail_payment_corrections n JOIN retail_orders o ON o.id=n.order_id JOIN users u ON u.id=n.actor_id WHERE o.user_id=$1 ORDER BY n.id DESC LIMIT 100",[cid])]);s.json({orders:orders.rows,notes:notes.rows})});
 admin("post","/api/retail/customers/:id/payments",async(r,s)=>{const cid=id(r.params.id),oid=id(r.body?.order_id),amount=cents(r.body?.amount),doc=txt(r.body?.document_ref,6,150),reason=txt(r.body?.reason,10,300);if(r.body?.verified!==true)throw bad("Confirme a conferência do comprovante externo.");const note=await tx(pool,async c=>{
 const o=(await c.query("SELECT id,total_cents FROM retail_orders WHERE id=$1 AND user_id=$2 AND status='paid' AND wallet_paid_cents=0 FOR UPDATE",[oid,cid])).rows[0];if(!o)throw bad("Pedido pago não encontrado.",404);
 const prev=(await c.query("SELECT new_cents FROM retail_payment_corrections WHERE order_id=$1 ORDER BY id DESC LIMIT 1",[oid])).rows[0];const before=prev?.new_cents??o.total_cents;if(before===amount)throw bad("O valor já está registrado.");
 return (await c.query("INSERT INTO retail_payment_corrections(order_id,actor_id,old_cents,new_cents,document_ref,reason) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",[oid,uid(r),before,amount,doc,reason])).rows[0];
 });s.status(201).json(note)});
}
module.exports={init,install,cents,couponInput,checkedDiscount,percentInput,findPercentCoupon};
