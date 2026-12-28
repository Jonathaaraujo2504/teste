'use strict';
// Shared internal wallet for new rounds; historical credits remain isolated.
const crypto=require('node:crypto'),R=require('./public/crash-rules'),wallet=require('./demo-wallet');
const uuid=x=>{if(typeof x!=='string'||!/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(x))throw R.fail('Identificador inválido.');return x};
async function tx(pool,fn){const c=await pool.connect();try{await c.query('BEGIN');const v=await fn(c);await c.query('COMMIT');return v}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
async function init(pool){await pool.query(`
 CREATE TABLE IF NOT EXISTS crash_config(id integer PRIMARY KEY CHECK(id=1),config jsonb NOT NULL);
 CREATE TABLE IF NOT EXISTS crash_wallets(user_id integer PRIMARY KEY REFERENCES users(id),balance bigint NOT NULL DEFAULT 1000 CHECK(balance>=0));
 CREATE TABLE IF NOT EXISTS crash_rounds(id uuid PRIMARY KEY,user_id integer NOT NULL REFERENCES users(id),request_id uuid NOT NULL,config jsonb NOT NULL,stake integer NOT NULL CHECK(stake>0),auto_target integer NOT NULL,last integer NOT NULL,started_ms bigint NOT NULL,finished_ms bigint,status text NOT NULL CHECK(status IN ('active','cashed','lost')),multiplier integer NOT NULL DEFAULT 0,reward integer NOT NULL DEFAULT 0,UNIQUE(user_id,request_id));
 ALTER TABLE crash_rounds ADD COLUMN IF NOT EXISTS unit text NOT NULL DEFAULT 'points' CHECK(unit IN ('points','wallet_cents'));
 CREATE UNIQUE INDEX IF NOT EXISTS crash_active_user ON crash_rounds(user_id) WHERE status='active';
 `);await pool.query('INSERT INTO crash_config(id,config) VALUES(1,$1::jsonb) ON CONFLICT DO NOTHING',[JSON.stringify(R.defaults())]);await pool.query(`UPDATE crash_config SET config=config || jsonb_build_object('unit','wallet_cents','min',(config->>'min')::int*100,'max',(config->>'max')::int*100,'revision',(config->>'revision')::int+1) WHERE id=1 AND COALESCE(config->>'unit','points')<>'wallet_cents'`)}
const cfg=async(c,lock='')=>(await c.query('SELECT config FROM crash_config WHERE id=1'+lock)).rows[0].config;
async function legacyLock(c,user){await c.query('INSERT INTO crash_wallets(user_id) VALUES($1) ON CONFLICT DO NOTHING',[user]);return Number((await c.query('SELECT balance FROM crash_wallets WHERE user_id=$1 FOR UPDATE',[user])).rows[0].balance)}
async function legacyUpdate(c,user,balance){await c.query('UPDATE crash_wallets SET balance=$2 WHERE user_id=$1',[user,balance]);return balance}
async function finish(c,user,r,balance,now,manual=false){
 if(!r||!R.settle(r,now,manual))return balance;
 await c.query("UPDATE crash_rounds SET status=$2,multiplier=$3,reward=$4,finished_ms=$5 WHERE id=$1 AND status='active'",[r.id,r.status,r.multiplier,r.reward,r.finished_ms]);
 if(r.reward>0){
  if(r.unit==='wallet_cents')return wallet.change(c,user,r.reward,'crash','Resgate Crash #'+r.id.slice(0,8));
  await legacyUpdate(c,user,await legacyLock(c,user)+r.reward);
 }
 return balance;
}

function install({app,pool,requireAuth,requireAdmin,requireCustomer}){
 const wrap=f=>async(r,s,n)=>{try{s.set?.('Cache-Control','no-store');if(r.method!=='GET'&&r.is&&!r.is('application/json'))throw R.fail('Envie JSON.',415);await f(r,s)}catch(e){if(e.status)return s.status(e.status).json({error:e.message});if(e.code==='23505')return s.status(409).json({error:'Partida já iniciada.'});n(e)}};
 const cust=(m,p,f)=>app[m](p,requireAuth,requireCustomer,wrap(f)),admin=(m,p,f)=>app[m](p,requireAuth,requireAdmin,wrap(f)),uid=r=>r.session.user.id;
 cust('get','/api/crash/me',async(r,s)=>{const u=uid(r);const d=await tx(pool,async c=>{let balance=await wallet.lockWallet(c,u);const config=await cfg(c),rows=(await c.query("SELECT * FROM crash_rounds WHERE user_id=$1 ORDER BY (status='active') DESC,started_ms DESC LIMIT 50 FOR UPDATE",[u])).rows,now=Date.now();const active=rows.find(x=>x.status==='active');if(active)balance=await finish(c,u,active,balance,now);return {balance,config,round:R.view(rows.find(x=>x.status==='active'),now),history:rows.filter(x=>x.status!=='active').map(x=>R.view(x,now))}});s.json(d)});
 cust('post','/api/crash/start',async(r,s)=>{const u=uid(r),request=uuid(r.body?.request_id);const d=await tx(pool,async c=>{let balance=await wallet.lockWallet(c,u);const old=(await c.query('SELECT * FROM crash_rounds WHERE user_id=$1 AND request_id=$2',[u,request])).rows[0];if(old){if(old.unit!=='wallet_cents'||old.stake!==Number(r.body.stake)||old.auto_target!==Number(r.body.auto_target))throw R.fail('Identificador reutilizado.',409);balance=await finish(c,u,old,balance,Date.now());return {balance,round:R.view(old,Date.now())}}
 const active=(await c.query("SELECT * FROM crash_rounds WHERE user_id=$1 AND status='active' FOR UPDATE",[u])).rows[0];if(active){balance=await finish(c,u,active,balance,Date.now());if(active.status==='active')throw R.fail('Conclua a partida atual.',409)}
 const x=await cfg(c,' FOR SHARE');if(!x.active||Number(r.body.revision)!==x.revision)throw R.fail('Jogo desativado ou regras alteradas. Atualize.',409);
 const stake=R.int(r.body.stake,x.min,x.max),auto=R.int(r.body.auto_target,0,x.cap);if(auto>0&&auto<101)throw R.fail('Resgate automático mínimo de 1,01×.');if(stake>balance)throw R.fail('Saldo disponível insuficiente.',409);
 const id=crypto.randomUUID(),last=R.draw(x,crypto.randomInt(1000000)),now=Date.now();
 const row=(await c.query("INSERT INTO crash_rounds(id,user_id,request_id,config,stake,auto_target,last,started_ms,status,unit) VALUES($1,$2,$3,$4::jsonb,$5,$6,$7,$8,'active','wallet_cents') RETURNING *",[id,u,request,JSON.stringify(x),stake,auto,last,now])).rows[0];balance=await wallet.change(c,u,-stake,'crash','Partida Crash #'+id.slice(0,8));return {balance,round:R.view(row,Date.now())}});s.status(201).json(d)});
 for(const action of ['sync','cashout'])cust('post','/api/crash/:id/'+action,async(r,s)=>{const u=uid(r),id=uuid(r.params.id);const d=await tx(pool,async c=>{let balance=await wallet.lockWallet(c,u);const row=(await c.query('SELECT * FROM crash_rounds WHERE id=$1 AND user_id=$2 FOR UPDATE',[id,u])).rows[0];if(!row)throw R.fail('Partida não encontrada.',404);balance=await finish(c,u,row,balance,Date.now(),action==='cashout');return {balance,round:R.view(row,Date.now())}});s.json(d)});
 admin('get','/api/crash/config',async(r,s)=>{const [config,h]=await Promise.all([cfg(pool),pool.query("SELECT r.*,u.name FROM crash_rounds r JOIN users u ON u.id=r.user_id WHERE r.status<>'active' ORDER BY r.started_ms DESC LIMIT 200")]);s.json({config,history:h.rows.map(r=>({...R.view(r,Date.now()),name:r.name}))})});
 admin('put','/api/crash/config',async(r,s)=>{const x=R.parseConfig(r.body);const config=await tx(pool,async c=>{const old=await cfg(c,' FOR UPDATE');x.revision=old.revision+1;await c.query('UPDATE crash_config SET config=$1::jsonb WHERE id=1',[JSON.stringify(x)]);return x});s.json({config})});
}
module.exports={init,install};
