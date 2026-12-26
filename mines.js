"use strict";
// Simulated game only. No external payment, payout or gateway.
const crypto=require("node:crypto");
const wallet=require("./demo-wallet");
const {cents}=require("./promo");
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const int=(v,min,max)=>{if(!/^\d+$/.test(String(v??""))||!Number.isSafeInteger(Number(v))||Number(v)<min||Number(v)>max)throw fail("Número inválido.");return Number(v)};
const uuid=v=>{if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(String(v)))throw fail("Identificador inválido.");return String(v)};
const BOARD=25,MAX_FACTOR=100;
function parseConfig(b){
 const mines=int(b.mines,1,10),max_reveals=int(b.max_reveals,1,10),return_bps=int(Math.round(Number(b.return_percent)*100),5000,10000),min_cents=cents(b.min),max_cents=cents(b.max);
 if(min_cents<100||max_cents<min_cents||max_cents>100000)throw fail("Use limites entre R$ 1,00 e R$ 1.000,00.");
 return {active:b.active===true,mines,max_reveals,return_bps,min_cents,max_cents};
}
function probability(mines,count){let p=1;for(let i=0;i<count;i++)p*=(BOARD-mines-i)/(BOARD-i);return p}
function payout(stake,mines,count,returnBps){if(!count)return 0;return Math.floor(stake*Math.min(MAX_FACTOR,(returnBps/10000)/probability(mines,count)))}
function mineLayout(n,randomInt=crypto.randomInt){const cells=Array.from({length:BOARD},(_,i)=>i);for(let i=0;i<n;i++){const j=randomInt(i,BOARD);[cells[i],cells[j]]=[cells[j],cells[i]]}return cells.slice(0,n).sort((a,b)=>a-b)}
function publicRound(r){
 if(!r)return null;const revealed=r.revealed||[],done=r.status!=="active",count=revealed.filter(i=>!r.mine_cells.includes(i)).length;
 return {id:r.id,status:r.status,stake_cents:r.stake_cents,mines:r.mines,max_reveals:r.max_reveals,return_bps:r.return_bps,revealed,safe_count:count,potential_cents:r.status==="lost"?0:payout(r.stake_cents,r.mines,count,r.return_bps),payout_cents:r.payout_cents,next_safe_probability:count<r.max_reveals?(BOARD-r.mines-count)/(BOARD-count):0,created_at:r.created_at,...(done?{mine_cells:r.mine_cells}:{})};
}
async function init(pool){await pool.query(`
 CREATE TABLE IF NOT EXISTS mines_config(id INTEGER PRIMARY KEY CHECK(id=1),active BOOLEAN NOT NULL DEFAULT TRUE,mines INTEGER NOT NULL DEFAULT 3 CHECK(mines BETWEEN 1 AND 10),max_reveals INTEGER NOT NULL DEFAULT 8 CHECK(max_reveals BETWEEN 1 AND 10),return_bps INTEGER NOT NULL DEFAULT 9500 CHECK(return_bps BETWEEN 5000 AND 10000),min_cents INTEGER NOT NULL DEFAULT 100,max_cents INTEGER NOT NULL DEFAULT 10000,revision INTEGER NOT NULL DEFAULT 1,CHECK(min_cents>=100 AND max_cents>=min_cents AND max_cents<=100000));
 INSERT INTO mines_config(id) VALUES(1) ON CONFLICT DO NOTHING;
 CREATE TABLE IF NOT EXISTS mines_rounds(id UUID PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),request_id UUID NOT NULL,stake_cents INTEGER NOT NULL CHECK(stake_cents>0),mines INTEGER NOT NULL,max_reveals INTEGER NOT NULL,return_bps INTEGER NOT NULL,config_revision INTEGER NOT NULL,mine_cells INTEGER[] NOT NULL,revealed INTEGER[] NOT NULL DEFAULT '{}',status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','lost','cashed')),payout_cents INTEGER NOT NULL DEFAULT 0 CHECK(payout_cents>=0),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),finished_at TIMESTAMPTZ,UNIQUE(user_id,request_id));
 CREATE UNIQUE INDEX IF NOT EXISTS mines_single_active ON mines_rounds(user_id) WHERE status='active';
 CREATE INDEX IF NOT EXISTS mines_history ON mines_rounds(user_id,created_at DESC);
 `)}
async function tx(pool,fn){const c=await pool.connect();try{await c.query("BEGIN");const r=await fn(c);await c.query("COMMIT");return r}catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}}
const config=async(db,lock=false)=>(await db.query("SELECT active,mines,max_reveals,return_bps,min_cents,max_cents,revision FROM mines_config WHERE id=1"+(lock?" FOR SHARE":""))).rows[0];
function install({app,pool,requireAuth,requireAdmin,requireCustomer}){
 const wrap=f=>async(req,res,next)=>{try{if(req.method&&req.method!=="GET"&&req.is&&!req.is("application/json"))throw fail("Envie JSON.",415);await f(req,res)}catch(e){if(e.status)return res.status(e.status).json({error:e.message});if(e.code==="23505")return res.status(409).json({error:"Já existe uma partida em andamento."});next(e)}};
 const admin=(m,p,f)=>app[m](p,requireAuth,requireAdmin,wrap(f)),customer=(m,p,f)=>app[m](p,requireAuth,requireCustomer,wrap(f)),uid=r=>r.session.user.id;
 customer("get","/api/mines/me",async(r,s)=>{const [conf,rows,balance]=await Promise.all([config(pool),pool.query("SELECT * FROM mines_rounds WHERE user_id=$1 ORDER BY (status='active') DESC,created_at DESC LIMIT 30",[uid(r)]),wallet.balance(pool,uid(r))]);const active=rows.rows.find(x=>x.status==="active");s.set("Cache-Control","no-store").json({config:conf,balance,round:publicRound(active),history:rows.rows.filter(x=>x.status!=="active").map(publicRound)})});
 admin("get","/api/mines/config",async(r,s)=>{const [conf,h]=await Promise.all([config(pool),pool.query("SELECT r.id,r.status,r.stake_cents,r.payout_cents,r.created_at,u.name,r.mines,cardinality(r.revealed) AS revealed_count FROM mines_rounds r JOIN users u ON u.id=r.user_id WHERE r.status<>'active' ORDER BY r.created_at DESC LIMIT 200")]);s.json({config:conf,history:h.rows})});
 admin("put","/api/mines/config",async(r,s)=>{const v=parseConfig(r.body);const q=await pool.query("UPDATE mines_config SET active=$1,mines=$2,max_reveals=$3,return_bps=$4,min_cents=$5,max_cents=$6,revision=revision+1 WHERE id=1 RETURNING *",[v.active,v.mines,v.max_reveals,v.return_bps,v.min_cents,v.max_cents]);s.json({config:q.rows[0]})});
 customer("post","/api/mines/start",async(r,s)=>{
  const request=uuid(r.body?.request_id),stake=cents(r.body?.stake);
  const result=await tx(pool,async c=>{
   await c.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[uid(r)]);
   const old=(await c.query("SELECT * FROM mines_rounds WHERE user_id=$1 AND request_id=$2",[uid(r),request])).rows[0];if(old){if(old.stake_cents!==stake)throw fail("Identificador já utilizado.",409);return {round:publicRound(old),balance:await wallet.balance(c,uid(r))}}
   const ongoing=(await c.query("SELECT id FROM mines_rounds WHERE user_id=$1 AND status='active'",[uid(r)])).rows[0];if(ongoing)throw fail("Conclua a partida atual.",409);
   const conf=await config(c,true);if(!conf.active)throw fail("Jogo desativado.",409);if(Number(r.body.revision)!==conf.revision)throw fail("As regras mudaram. Atualize o jogo.",409);
   if(stake<conf.min_cents||stake>conf.max_cents)throw fail("Valor fora dos limites.");
   const id=crypto.randomUUID(),available=await wallet.lockWallet(c,uid(r));if(available<stake)throw fail("Saldo disponível insuficiente.",409);
   if(available-stake+payout(stake,conf.mines,conf.max_reveals,conf.return_bps)>1000000000)throw fail("Valor excede o limite da carteira de teste.",409);
   const balance=await wallet.change(c,uid(r),-stake,"mines","Partida Mines #"+id.slice(0,8));
   const row=(await c.query("INSERT INTO mines_rounds(id,user_id,request_id,stake_cents,mines,max_reveals,return_bps,config_revision,mine_cells) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *",[id,uid(r),request,stake,conf.mines,conf.max_reveals,conf.return_bps,conf.revision,mineLayout(conf.mines)])).rows[0];return {round:publicRound(row),balance}
  });s.status(201).json(result)
 });
 async function finish(c,r,userId,fields){
  let balance=await wallet.balance(c,userId);
  if(fields.status==="cashed"&&fields.payout>0)balance=await wallet.change(c,userId,fields.payout,"mines","Resgate Mines #"+String(r.id).slice(0,8));
  const next=(await c.query("UPDATE mines_rounds SET revealed=$1,status=$2,payout_cents=$3,finished_at=NOW() WHERE id=$4 RETURNING *",[fields.revealed,fields.status,fields.payout,r.id])).rows[0];return {round:publicRound(next),balance}
 }
 const locked=async(c,uid,id)=>{await c.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[uid]);const r=(await c.query("SELECT * FROM mines_rounds WHERE id=$1 AND user_id=$2 FOR UPDATE",[id,uid])).rows[0];if(!r)throw fail("Partida não encontrada.",404);return r};
 customer("post","/api/mines/:id/reveal",async(r,s)=>{const id=uuid(r.params.id),cell=int(r.body.cell,0,24);s.json(await tx(pool,async c=>{const row=await locked(c,uid(r),id);if(row.status!=="active"||row.revealed.includes(cell))return {round:publicRound(row),balance:await wallet.balance(c,uid(r))};const revealed=[...row.revealed,cell];if(row.mine_cells.includes(cell))return finish(c,row,uid(r),{revealed,status:"lost",payout:0});if(revealed.length===row.max_reveals)return finish(c,row,uid(r),{revealed,status:"cashed",payout:payout(row.stake_cents,row.mines,revealed.length,row.return_bps)});const next=(await c.query("UPDATE mines_rounds SET revealed=$1 WHERE id=$2 RETURNING *",[revealed,id])).rows[0];return {round:publicRound(next),balance:await wallet.balance(c,uid(r))}}))});
 customer("post","/api/mines/:id/cashout",async(r,s)=>{const id=uuid(r.params.id);s.json(await tx(pool,async c=>{const row=await locked(c,uid(r),id);if(row.status!=="active")return {round:publicRound(row),balance:await wallet.balance(c,uid(r))};if(!row.revealed.length)throw fail("Revele pelo menos uma casa segura.");return finish(c,row,uid(r),{revealed:row.revealed,status:"cashed",payout:payout(row.stake_cents,row.mines,row.revealed.length,row.return_bps)})}))});
}
module.exports={init,install,parseConfig,probability,payout,mineLayout,publicRound};
