"use strict";
// Simulated commission ledger. Never credits a cash or deposit wallet.
const defaults=[500,300,100];
const bad=message=>Object.assign(Error(message),{status:400});
function parseRates(body){
 const rates=body?.rates;
 if(!Array.isArray(rates)||rates.length!==3)throw bad("Informe os três níveis.");
 return rates.map(v=>{
  const s=String(v??"").replace(",",".");
  if(!/^\d{1,3}(?:\.\d{1,2})?$/.test(s)||Number(s)>100)throw bad("Percentuais entre 0 e 100, com até duas casas decimais.");
  return Math.round(Number(s)*100);
 });
}
const amount=(base,bps)=>Math.round(base*bps/10000);
async function init(pool){
 await pool.query(`
 CREATE TABLE IF NOT EXISTS team_referral_config(id INTEGER PRIMARY KEY CHECK(id=1),rates INTEGER[] NOT NULL CHECK(array_length(rates,1)=3 AND 0<=ALL(rates) AND 10000>=ALL(rates)));
 INSERT INTO team_referral_config(id,rates) VALUES(1,ARRAY[500,300,100]) ON CONFLICT DO NOTHING;
 CREATE TABLE IF NOT EXISTS team_referral_simulations(
  id BIGSERIAL PRIMARY KEY, beneficiary_id INTEGER NOT NULL REFERENCES users(id),member_id INTEGER NOT NULL REFERENCES users(id),
  level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 3),order_id INTEGER NOT NULL REFERENCES retail_orders(id),
  kind TEXT NOT NULL CHECK(kind IN('purchase','claim')),event_day INTEGER NOT NULL CHECK(event_day>=0),
  base_cents BIGINT NOT NULL CHECK(base_cents>=0),rate_bps INTEGER NOT NULL CHECK(rate_bps BETWEEN 0 AND 10000),
  commission_cents BIGINT NOT NULL CHECK(commission_cents>=0),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK(beneficiary_id<>member_id),UNIQUE(beneficiary_id,order_id,kind,event_day));
 CREATE INDEX IF NOT EXISTS team_referral_beneficiary ON team_referral_simulations(beneficiary_id,created_at);
 CREATE INDEX IF NOT EXISTS team_referral_parent ON users(referred_by);
 `);
}
async function config(db){return (await db.query("SELECT rates FROM team_referral_config WHERE id=1")).rows[0]?.rates||defaults}
async function record(db,{memberId,orderId,kind,day=0,base}){
 if(!Number.isSafeInteger(base)||base<=0)return;
 const ancestors=(await db.query(`WITH RECURSIVE parents AS (
  SELECT p.id,p.referred_by,1 AS level,ARRAY[u.id,p.id] AS path FROM users u JOIN users p ON p.id=u.referred_by WHERE u.id=$1 AND p.id<>u.id AND p.role='customer'
  UNION ALL SELECT p.id,p.referred_by,a.level+1,a.path||p.id FROM parents a JOIN users p ON p.id=a.referred_by WHERE a.level<3 AND p.role='customer' AND NOT p.id=ANY(a.path)
 ) SELECT id,level FROM parents ORDER BY level`,[memberId])).rows;
 if(!ancestors.length)return;
 const rates=await config(db);
 for(const a of ancestors){
  const effective=await require("./vip").commissionRates(db,a.id,rates);const rate=effective[a.level-1],commission=amount(base,rate);
  await db.query(`INSERT INTO team_referral_simulations(beneficiary_id,member_id,level,order_id,kind,event_day,base_cents,rate_bps,commission_cents)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(beneficiary_id,order_id,kind,event_day) DO NOTHING`,[a.id,memberId,a.level,orderId,kind,day,base,rate,commission]);
 }
}
async function overview(db,uid){
 const [cfg,profile,members,summary]=await Promise.all([
 config(db),db.query("SELECT referral_code FROM users WHERE id=$1",[uid]),
 db.query(`WITH RECURSIVE descendants AS (
  SELECT id,name,created_at,1 AS level,ARRAY[$1::integer,id] AS path FROM users WHERE referred_by=$1 AND role='customer' AND id<>$1
  UNION ALL SELECT u.id,u.name,u.created_at,d.level+1,d.path||u.id FROM descendants d JOIN users u ON u.referred_by=d.id WHERE d.level<3 AND u.role='customer' AND NOT u.id=ANY(d.path)
 ) SELECT d.id,split_part(trim(d.name),' ',1) AS name,d.level,d.created_at,
  (d.created_at AT TIME ZONE 'America/Sao_Paulo')::date=(NOW() AT TIME ZONE 'America/Sao_Paulo')::date AS is_new,
  COALESCE((SELECT SUM(o.wallet_paid_cents) FROM retail_orders o WHERE o.user_id=d.id AND o.status='paid'),0) AS spent_cents,
  COALESCE((SELECT SUM(o.claimed_days::bigint*o.daily_cents) FROM retail_orders o WHERE o.user_id=d.id AND o.status='paid' AND o.wallet_paid_cents>0),0) AS claimed_cents,
  COALESCE((SELECT SUM(s.commission_cents) FROM team_referral_simulations s WHERE s.beneficiary_id=$1 AND s.member_id=d.id),0) AS commission_cents
 FROM descendants d ORDER BY d.level,d.created_at DESC,d.id`,[uid]),
 db.query(`SELECT COALESCE(SUM(commission_cents),0) AS total_cents,
 COALESCE(SUM(commission_cents) FILTER(WHERE (created_at AT TIME ZONE 'America/Sao_Paulo')::date=(NOW() AT TIME ZONE 'America/Sao_Paulo')::date),0) AS today_cents,
 COALESCE(SUM(commission_cents) FILTER(WHERE kind='purchase'),0) AS purchase_cents,COALESCE(SUM(commission_cents) FILTER(WHERE kind='claim'),0) AS claim_cents
 FROM team_referral_simulations WHERE beneficiary_id=$1`,[uid])]);
 return {mode:"simulation",rates:await require("./vip").commissionRates(db,uid,cfg),referral_code:profile.rows[0]?.referral_code||null,members:members.rows,summary:summary.rows[0]};
}
function install({app,pool,requireAuth,requireAdmin,requireCustomer}){
 const wrap=f=>async(req,res,next)=>{try{await f(req,res)}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e)}};
 app.get("/api/team-referrals",requireAuth,requireCustomer,wrap(async(r,s)=>s.json(await overview(pool,r.session.user.id))));
 app.get("/api/admin/team-referrals",requireAuth,requireAdmin,wrap(async(r,s)=>s.json({rates:await config(pool),mode:"simulation"})));
 app.put("/api/admin/team-referrals",requireAuth,requireAdmin,wrap(async(r,s)=>{
  const rates=parseRates(r.body);await pool.query("UPDATE team_referral_config SET rates=$1 WHERE id=1",[rates]);
  s.json({rates,mode:"simulation"});
 }));
}
module.exports={init,install,record,overview,parseRates,amount};
