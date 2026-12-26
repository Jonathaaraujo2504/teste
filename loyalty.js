"use strict";
const crypto=require("node:crypto");
const promo=require("./promo");
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
function integer(v,min,max){if(!/^\d+$/.test(String(v??""))||!Number.isSafeInteger(Number(v))||Number(v)<min||Number(v)>max)throw fail("Número inválido.");return Number(v)}
function percentage(v){const s=String(v??"").replace(",",".");if(!/^\d{1,3}(?:\.\d{1,2})?$/.test(s))throw fail("Chance inválida.");const [a,b=""]=s.split(".");return integer(Number(a)*100+Number(b.padEnd(2,"0")),0,10000)}
const TYPES=["credit","points","none"];
function parseConfig(b){
 if(!Array.isArray(b?.prizes)||b.prizes.length!==8)throw fail("Configure as oito caixas.");
 const prizes=b.prizes.map((p,i)=>{
  if(!TYPES.includes(p.type))throw fail("Tipo de prêmio inválido.");
  const value=p.type==="credit"?promo.cents(p.value):p.type==="coupon"?integer(p.value,1,100):p.type==="points"?integer(p.value,1,10000):0;
  if(p.type==="credit"&&value<1)throw fail("Crédito deve ser maior que zero.");
  return {slot:i+1,type:p.type,value,weight:percentage(p.chance)};
 });
 if(prizes.reduce((a,p)=>a+p.weight,0)!==10000)throw fail("A soma das chances deve ser exatamente 100%.");
 return {active:b.active===true,cost:integer(b.cost,1,10000),prizes};
}
function choose(prizes,number=crypto.randomInt(10000)){if(!Number.isInteger(number)||number<0||number>=10000||prizes.reduce((s,p)=>s+Number(p.weight),0)!==10000)throw fail("Configuração de chances inválida.",409);let sum=0;for(const p of prizes){sum+=Number(p.weight);if(number<sum)return p}throw fail("Configuração inválida.",409)}
const initial=[
 {slot:1,type:"credit",value:100,weight:3000},{slot:2,type:"credit",value:200,weight:2000},
 {slot:3,type:"credit",value:300,weight:1200},{slot:4,type:"points",value:1,weight:1300},
 {slot:5,type:"points",value:8,weight:1000},{slot:6,type:"credit",value:500,weight:500},
 {slot:7,type:"credit",value:1000,weight:100},{slot:8,type:"none",value:0,weight:900}
];
async function init(pool){await pool.query(`
 ALTER TABLE products ADD COLUMN IF NOT EXISTS game_points INTEGER NOT NULL DEFAULT 0 CHECK(game_points>=0);
 ALTER TABLE retail_orders ADD COLUMN IF NOT EXISTS game_points INTEGER NOT NULL DEFAULT 0 CHECK(game_points>=0);
 CREATE TABLE IF NOT EXISTS loyalty_wallets(user_id INTEGER PRIMARY KEY REFERENCES users(id),points BIGINT NOT NULL DEFAULT 0 CHECK(points>=0));
 CREATE TABLE IF NOT EXISTS loyalty_entries(id BIGSERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),delta INTEGER NOT NULL CHECK(delta<>0),reason TEXT NOT NULL,order_id INTEGER UNIQUE REFERENCES retail_orders(id),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 ALTER TABLE loyalty_entries ADD COLUMN IF NOT EXISTS actor_id INTEGER REFERENCES users(id);
 CREATE INDEX IF NOT EXISTS loyalty_entries_user ON loyalty_entries(user_id,id DESC);
 CREATE TABLE IF NOT EXISTS loyalty_config(id INTEGER PRIMARY KEY CHECK(id=1),active BOOLEAN NOT NULL DEFAULT FALSE,cost INTEGER NOT NULL DEFAULT 1 CHECK(cost BETWEEN 1 AND 10000),prizes JSONB NOT NULL);
 ALTER TABLE loyalty_config ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1;
 CREATE TABLE IF NOT EXISTS loyalty_plays(id BIGSERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),request_id UUID NOT NULL,slot INTEGER NOT NULL,prize_type TEXT NOT NULL,prize_value INTEGER NOT NULL,weight INTEGER NOT NULL,cost INTEGER NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(user_id,request_id));
 ALTER TABLE loyalty_plays ADD COLUMN IF NOT EXISTS config_revision INTEGER;
 ALTER TABLE loyalty_plays ADD COLUMN IF NOT EXISTS prize_snapshot JSONB;
 CREATE INDEX IF NOT EXISTS loyalty_plays_user ON loyalty_plays(user_id,id DESC);
 CREATE TABLE IF NOT EXISTS loyalty_coupons(id BIGSERIAL PRIMARY KEY,play_id BIGINT UNIQUE REFERENCES loyalty_plays(id),user_id INTEGER NOT NULL REFERENCES users(id),code TEXT UNIQUE NOT NULL,discount_percent INTEGER NOT NULL CHECK(discount_percent BETWEEN 1 AND 100),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 ALTER TABLE retail_orders ADD COLUMN IF NOT EXISTS loyalty_coupon_id BIGINT REFERENCES loyalty_coupons(id);
 CREATE UNIQUE INDEX IF NOT EXISTS loyalty_coupon_reserved ON retail_orders(loyalty_coupon_id) WHERE loyalty_coupon_id IS NOT NULL AND status<>'cancelled';
 `);await pool.query("INSERT INTO loyalty_config(id,prizes) VALUES(1,$1::jsonb) ON CONFLICT DO NOTHING",[JSON.stringify(initial)])}
async function tx(pool,fn){const c=await pool.connect();try{await c.query("BEGIN");const r=await fn(c);await c.query("COMMIT");return r}catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}}
async function wallet(c,uid){await c.query("INSERT INTO loyalty_wallets(user_id) VALUES($1) ON CONFLICT DO NOTHING",[uid]);return Number((await c.query("SELECT points FROM loyalty_wallets WHERE user_id=$1 FOR UPDATE",[uid])).rows[0].points)}
async function change(c,uid,delta,reason,orderId=null,actorId=null){const before=await wallet(c,uid);const after=before+delta;if(after<0||!Number.isSafeInteger(after))throw fail("Pontos insuficientes.",409);if(!delta)return before;const result=await c.query("INSERT INTO loyalty_entries(user_id,delta,reason,order_id,actor_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT(order_id) DO NOTHING RETURNING id",[uid,delta,reason,orderId,actorId]);if(!result.rowCount)return before;await c.query("UPDATE loyalty_wallets SET points=$2 WHERE user_id=$1",[uid,after]);return after}
async function award(c,order){const pts=Number(order.game_points||0);if(pts>0)await change(c,order.user_id,pts,"Compra confirmada #"+order.id,order.id)}
async function personalCoupon(c,uid,code,price){const cp=(await c.query("SELECT * FROM loyalty_coupons WHERE code=$1 AND user_id=$2 FOR UPDATE",[code,uid])).rows[0];if(!cp)return null;const used=await c.query("SELECT id FROM retail_orders WHERE loyalty_coupon_id=$1 AND status<>'cancelled'",[cp.id]);if(used.rowCount)throw fail("Cupom do jogo já utilizado ou reservado.",409);return {id:cp.id,discount:Math.min(price-1,Math.floor(price*cp.discount_percent/100))}}
async function config(c){return (await c.query("SELECT active,cost,prizes,revision FROM loyalty_config WHERE id=1")).rows[0]}
async function view(pool,uid){const [conf,w,h,c]=await Promise.all([config(pool),pool.query("SELECT points FROM loyalty_wallets WHERE user_id=$1",[uid]),pool.query("SELECT p.*,c.code FROM loyalty_plays p LEFT JOIN loyalty_coupons c ON c.play_id=p.id WHERE p.user_id=$1 ORDER BY p.id DESC LIMIT 100",[uid]),pool.query("SELECT c.code,c.discount_percent,EXISTS(SELECT 1 FROM retail_orders o WHERE o.loyalty_coupon_id=c.id AND o.status<>'cancelled') AS used FROM loyalty_coupons c WHERE c.user_id=$1 ORDER BY c.id DESC",[uid])]);return {config:conf,points:Number(w.rows[0]?.points||0),history:h.rows,coupons:c.rows}}
function install({app,pool,requireAuth,requireAdmin,requireCustomer}){
 const wrap=f=>async(r,s,n)=>{try{if(r.method&&r.method!=="GET"&&r.is&&!r.is("application/json"))throw fail("Envie JSON.",415);await f(r,s)}catch(e){if(e.status)return s.status(e.status).json({error:e.message});if(e.code==="23505")return s.status(409).json({error:"Registro já utilizado."});n(e)}};
 const admin=(m,p,f)=>app[m](p,requireAuth,requireAdmin,wrap(f)),customer=(m,p,f)=>app[m](p,requireAuth,requireCustomer,wrap(f)),uid=r=>r.session.user.id;
 admin("get","/api/game/customers/:id/points",async(r,s)=>{const id=integer(r.params.id,1,2147483647);const q=await pool.query("SELECT COALESCE(w.points,0) AS points FROM users u LEFT JOIN loyalty_wallets w ON w.user_id=u.id WHERE u.id=$1 AND u.role='customer'",[id]);if(!q.rowCount)throw fail("Cliente não encontrado.",404);s.json({points:Number(q.rows[0].points)})});
 admin("post","/api/game/customers/:id/points",async(r,s)=>{const id=integer(r.params.id,1,2147483647),amount=integer(r.body.amount,1,1000000),reason=String(r.body.reason??"").trim();if(!["credit","debit"].includes(r.body.action)||reason.length<5||reason.length>300)throw fail("Confira a operação e o motivo.");const points=await tx(pool,async c=>{if(!(await c.query("SELECT id FROM users WHERE id=$1 AND role='customer' FOR UPDATE",[id])).rowCount)throw fail("Cliente não encontrado.",404);return change(c,id,r.body.action==="debit"?-amount:amount,reason,null,uid(r))});s.json({points})});
 admin("get","/api/game/config",async(r,s)=>{const [conf,h]=await Promise.all([config(pool),pool.query("SELECT p.*,u.name,u.email,c.code FROM loyalty_plays p JOIN users u ON u.id=p.user_id LEFT JOIN loyalty_coupons c ON c.play_id=p.id ORDER BY p.id DESC LIMIT 200")]);s.json({config:conf,history:h.rows})});
 admin("put","/api/game/config",async(r,s)=>{const v=parseConfig(r.body);await pool.query("UPDATE loyalty_config SET active=$1,cost=$2,prizes=$3::jsonb,revision=revision+1 WHERE id=1",[v.active,v.cost,JSON.stringify(v.prizes)]);s.json({config:v})});
 customer("get","/api/game/me",async(r,s)=>s.json(await view(pool,uid(r))));
 customer("post","/api/game/play",async(r,s)=>{
  const request=String(r.body?.request_id||"");if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(request))throw fail("Identificador inválido.");
  const result=await tx(pool,async c=>{
   await c.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[uid(r)]);
   const existing=(await c.query("SELECT p.*,c.code FROM loyalty_plays p LEFT JOIN loyalty_coupons c ON c.play_id=p.id WHERE p.user_id=$1 AND p.request_id=$2",[uid(r),request])).rows[0];
   if(existing)return {play:existing,points:await wallet(c,uid(r))};
   const conf=(await c.query("SELECT active,cost,prizes,revision FROM loyalty_config WHERE id=1 FOR SHARE")).rows[0];if(!conf.active)throw fail("Jogo desativado.",409);if(conf.prizes.some(p=>p.type==="coupon"&&p.weight>0))throw fail("Aguarde a atualização dos prêmios pelo administrador.",409);if(Number(r.body.revision)!==Number(conf.revision))throw fail("As regras do jogo mudaram. Atualize a tela antes de jogar.",409);
   const before=await wallet(c,uid(r));if(before<conf.cost)throw fail("Pontos insuficientes.",409);
   const p=choose(conf.prizes);let points=await change(c,uid(r),-conf.cost,"Participação no jogo");
   const play=(await c.query("INSERT INTO loyalty_plays(user_id,request_id,slot,prize_type,prize_value,weight,cost,config_revision,prize_snapshot) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb) RETURNING *",[uid(r),request,p.slot,p.type,p.value,p.weight,conf.cost,conf.revision,JSON.stringify(conf.prizes)])).rows[0];
   if(p.type==="credit")await promo.change(c,uid(r),p.value,"game","Prêmio do jogo #"+play.id);
   if(p.type==="points")points=await change(c,uid(r),p.value,"Prêmio do jogo #"+play.id);
   if(p.type==="coupon"){const code="JOGO-"+crypto.randomBytes(9).toString("hex").toUpperCase();await c.query("INSERT INTO loyalty_coupons(play_id,user_id,code,discount_percent) VALUES($1,$2,$3,$4)",[play.id,uid(r),code,p.value]);play.code=code}
   return {play,points};
  });s.json(result)
 });
}
module.exports={init,install,award,personalCoupon,parseConfig,choose,change};
