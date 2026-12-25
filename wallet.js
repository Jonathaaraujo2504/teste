"use strict";
const crypto=require("crypto");
const LIMIT=10000000; // R$ 100.000 per operation; integer centavos only.
const MIN_WITHDRAW=100;
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
function cents(value,{zero=false}={}){
  if(typeof value!=="string"&&typeof value!=="number")throw fail("Informe um valor válido.");
  const text=String(value).trim().replace(",",".");
  if(!/^\d{1,6}(\.\d{1,2})?$/.test(text))throw fail("Informe um valor com até duas casas decimais.");
  const [whole,fraction=""]=text.split(".");
  const n=Number(whole)*100+Number(fraction.padEnd(2,"0"));
  if(!Number.isSafeInteger(n)||n>(LIMIT)||n<(zero?0:1))throw fail("Valor fora do limite permitido.");
  return n;
}
const isId=v=>/^\d{1,10}$/.test(String(v))&&Number(v)>0&&Number(v)<=2147483647;
const isoDate=(date,zone)=>{
  const p=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(date);
  const x=Object.fromEntries(p.map(p=>[p.type,p.value]));
  return {date:x.year+"-"+x.month+"-"+x.day, time:x.hour+":"+x.minute};
};
const previousDay=date=>{const d=new Date(date+"T00:00:00Z");d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10)};
const scheduleState=(cfg,last,now=new Date())=>{
  const local=isoDate(now,cfg.timezone);
  const duplicate=last?.claim_date===local.date;
  const previous=last?.claim_date===previousDay(local.date);
  const day=duplicate?Math.min(last.cycle_day,cfg.days.length):previous?(last.cycle_day>=cfg.days.length?1:last.cycle_day+1):1;
  const reward=cfg.days[day-1];
  const inWindow=local.time>=reward.open&&local.time<=reward.close;
  return {date:local.date,time:local.time,day,claimedToday:!!duplicate,available:cfg.enabled&&!duplicate&&inWindow,reward_cents:reward.cents,open:reward.open,close:reward.close,completed:duplicate?day:day-1};
};
function parseConfig(body){
  if(typeof body?.enabled!=="boolean"||typeof body.timezone!=="string"||body.timezone.length>80||!Array.isArray(body.days)||body.days.length<1||body.days.length>30)throw fail("Configure entre 1 e 30 dias.");
  try{isoDate(new Date(),body.timezone)}catch{throw fail("Fuso horário inválido. Use America/Sao_Paulo, por exemplo.")}
  const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
  const days=body.days.map(d=>{
    if(!time.test(d?.open)||!time.test(d?.close)||d.open>d.close)throw fail("Horário inválido: a abertura deve ser anterior ao fechamento.");
    return {cents:cents(d.amount,{zero:true}),open:d.open,close:d.close};
  });
  return {enabled:body.enabled,timezone:body.timezone,days};
}
function parseCoupon(body){
  const code=String(body?.code||"").trim().toUpperCase();
  if(!/^[A-Z0-9_-]{3,40}$/.test(code))throw fail("Código: 3 a 40 letras, números, hífen ou underline.");
  if(!["fixed","random"].includes(body.mode)||typeof body.active!=="boolean")throw fail("Configure o tipo de cupom.");
  const min=cents(body.min),max=body.mode==="fixed"?min:cents(body.max);
  if(max<min)throw fail("O valor máximo não pode ser menor que o mínimo.");
  const uses=Number(body.max_uses);
  if(!Number.isSafeInteger(uses)||uses<1||uses>1000000)throw fail("Limite de usos: de 1 a 1.000.000.");
  return {code,mode:body.mode,min,max,uses,active:body.active};
}
function parsePix(body){
  const type=body?.type;let key=String(body?.key||"").trim();
  if(type==="cpf"||type==="cnpj"){
    if(!/^[\d.\/-]+$/.test(key))throw fail("Chave Pix inválida.");
    key=key.replace(/\D/g,"");if(key.length!==(type==="cpf"?11:14))throw fail("Confira o número da chave Pix.");
  }else if(type==="phone"){
    key=key.replace(/[ ()-]/g,"");if(!/^\+55\d{10,11}$/.test(key))throw fail("Informe o telefone com +55 e DDD.");
  }else if(type==="email"){
    if(key.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(key))throw fail("Informe um e-mail válido.");
  }else if(type==="random"){
    if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key))throw fail("Informe uma chave aleatória Pix válida.");
  }else throw fail("Selecione o tipo de chave Pix.");
  return {type,key};
}
const maskKey=key=>key?key.slice(0,3)+"••••"+key.slice(-3):null;
const feeFor=amount=>Math.round(amount/10);
async function init(pool){
  await pool.query(`
    CREATE TABLE IF NOT EXISTS promo_wallets (
      user_id INTEGER PRIMARY KEY REFERENCES users(id), balance_cents BIGINT NOT NULL DEFAULT 0 CHECK(balance_cents BETWEEN 0 AND 9000000000000)
    );
    CREATE TABLE IF NOT EXISTS promo_wallet_entries (
      id BIGSERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id), category TEXT NOT NULL,
      reference_id BIGINT NOT NULL,delta_cents BIGINT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(category,reference_id)
    );
    CREATE INDEX IF NOT EXISTS promo_wallet_entries_user_idx ON promo_wallet_entries(user_id,id DESC);
    CREATE TABLE IF NOT EXISTS promo_checkin_config (
      id INTEGER PRIMARY KEY CHECK(id=1), settings JSONB NOT NULL
    );
    INSERT INTO promo_checkin_config(id,settings) VALUES(1,'{"enabled":false,"timezone":"America/Sao_Paulo","days":[{"cents":100,"open":"00:00","close":"23:59"},{"cents":50,"open":"00:00","close":"23:59"},{"cents":100,"open":"00:00","close":"23:59"},{"cents":100,"open":"00:00","close":"23:59"},{"cents":100,"open":"00:00","close":"23:59"},{"cents":100,"open":"00:00","close":"23:59"},{"cents":100,"open":"00:00","close":"23:59"}]}'::jsonb) ON CONFLICT(id) DO NOTHING;
    CREATE TABLE IF NOT EXISTS promo_checkin_claims (
      id BIGSERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),claim_date DATE NOT NULL,cycle_day INTEGER NOT NULL,
      amount_cents INTEGER NOT NULL CHECK(amount_cents>=0),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(user_id,claim_date)
    );
    CREATE TABLE IF NOT EXISTS promo_coupons (
      id SERIAL PRIMARY KEY,code TEXT UNIQUE NOT NULL,mode TEXT NOT NULL CHECK(mode IN ('fixed','random')),
      min_cents INTEGER NOT NULL CHECK(min_cents>0),max_cents INTEGER NOT NULL CHECK(max_cents>=min_cents),
      max_uses INTEGER NOT NULL CHECK(max_uses>0),active BOOLEAN NOT NULL DEFAULT TRUE,created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS promo_coupon_redemptions (
      id BIGSERIAL PRIMARY KEY,coupon_id INTEGER NOT NULL REFERENCES promo_coupons(id),user_id INTEGER NOT NULL REFERENCES users(id),
      amount_cents INTEGER NOT NULL CHECK(amount_cents>0),created_at TIMESTAMPTZ DEFAULT NOW(),UNIQUE(coupon_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS promo_pix_keys (
      user_id INTEGER PRIMARY KEY REFERENCES users(id),key_type TEXT NOT NULL,pix_key TEXT NOT NULL,updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS promo_withdrawals (
      id BIGSERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),request_id UUID NOT NULL,
      amount_cents INTEGER NOT NULL CHECK(amount_cents>0),fee_cents INTEGER NOT NULL CHECK(fee_cents>=0),net_cents INTEGER NOT NULL CHECK(net_cents>0),
      key_type TEXT NOT NULL,pix_key TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','cancelled')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),due_at TIMESTAMPTZ NOT NULL DEFAULT NOW()+INTERVAL '24 hours',
      resolved_at TIMESTAMPTZ,resolved_by INTEGER REFERENCES users(id),resolution_note TEXT,
      UNIQUE(user_id,request_id),CHECK(amount_cents=fee_cents+net_cents)
    );
    CREATE INDEX IF NOT EXISTS promo_withdrawals_status_idx ON promo_withdrawals(status,created_at);
  `);
}
async function tx(pool,fn){
  const c=await pool.connect();try{await c.query("BEGIN");const v=await fn(c);await c.query("COMMIT");return v;}
  catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
}
async function lockWallet(c,uid){
  await c.query("INSERT INTO promo_wallets(user_id) VALUES($1) ON CONFLICT DO NOTHING",[uid]);
  const r=await c.query("SELECT balance_cents FROM promo_wallets WHERE user_id=$1 FOR UPDATE",[uid]);
  return Number(r.rows[0].balance_cents);
}
async function changeWallet(c,uid,delta,category,ref){
  const r=await c.query("UPDATE promo_wallets SET balance_cents=balance_cents+$2 WHERE user_id=$1 AND balance_cents+$2>=0 RETURNING balance_cents",[uid,delta]);
  if(!r.rowCount)throw fail("Saldo insuficiente.");
  await c.query("INSERT INTO promo_wallet_entries(user_id,category,reference_id,delta_cents) VALUES($1,$2,$3,$4)",[uid,category,ref,delta]);
  return Number(r.rows[0].balance_cents);
}
async function getConfig(c,lock=false){
  const r=await c.query("SELECT settings FROM promo_checkin_config WHERE id=1"+(lock?" FOR SHARE":""));
  return r.rows[0].settings;
}
async function getLastClaim(c,uid){
  const r=await c.query("SELECT claim_date::text AS claim_date,cycle_day FROM promo_checkin_claims WHERE user_id=$1 ORDER BY claim_date DESC LIMIT 1",[uid]);return r.rows[0];
}
function install({app,pool,requireAuth,requireAdmin,requireCustomer}){
  const wrap=fn=>async(req,res,next)=>{try{await fn(req,res)}catch(e){if(e.status)return res.status(e.status).json({error:e.message});if(e.code==="23505")return res.status(409).json({error:"Registro já existente."});next(e)}};
  const uid=req=>req.session.user.id;
  const customer=(method,path,fn)=>app[method](path,requireAuth,requireCustomer,wrap(fn));
  const admin=(method,path,fn)=>app[method](path,requireAuth,requireAdmin,wrap(fn));
  customer("get","/api/wallet",async(req,res)=>{
    const [b,e,p,w]=await Promise.all([
      pool.query("SELECT balance_cents FROM promo_wallets WHERE user_id=$1",[uid(req)]),
      pool.query("SELECT id,category,delta_cents,created_at FROM promo_wallet_entries WHERE user_id=$1 ORDER BY id DESC LIMIT 50",[uid(req)]),
      pool.query("SELECT key_type,pix_key FROM promo_pix_keys WHERE user_id=$1",[uid(req)]),
      pool.query("SELECT id,amount_cents,fee_cents,net_cents,status,created_at,due_at,resolved_at FROM promo_withdrawals WHERE user_id=$1 ORDER BY id DESC LIMIT 50",[uid(req)])
    ]);
    const key=p.rows[0];res.json({balance_cents:Number(b.rows[0]?.balance_cents||0),entries:e.rows,pix:key?{type:key.key_type,masked:maskKey(key.pix_key)}:null,withdrawals:w.rows,fee_percent:10,min_withdraw_cents:MIN_WITHDRAW});
  });
  customer("get","/api/checkin",async(req,res)=>{
    const cfg=await getConfig(pool),last=await getLastClaim(pool,uid(req));
    const total=await pool.query("SELECT COALESCE(SUM(amount_cents),0) total FROM promo_checkin_claims WHERE user_id=$1",[uid(req)]);
    res.json({...cfg,...scheduleState(cfg,last),total_cents:Number(total.rows[0].total)});
  });
  customer("post","/api/checkin/claim",async(req,res)=>{
    const result=await tx(pool,async c=>{
      await lockWallet(c,uid(req));
      const cfg=await getConfig(c,true),state=scheduleState(cfg,await getLastClaim(c,uid(req)));
      if(!state.available)throw fail(state.claimedToday?"Você já coletou a recompensa de hoje.":"Check-in indisponível neste horário.",409);
      const r=await c.query("INSERT INTO promo_checkin_claims(user_id,claim_date,cycle_day,amount_cents) VALUES($1,$2,$3,$4) RETURNING id",[uid(req),state.date,state.day,state.reward_cents]);
      const balance=await changeWallet(c,uid(req),state.reward_cents,"checkin",r.rows[0].id);
      return {amount_cents:state.reward_cents,balance_cents:balance};
    });res.json(result);
  });
  admin("get","/api/admin/checkin",async(req,res)=>res.json(await getConfig(pool)));
  admin("put","/api/admin/checkin",async(req,res)=>{
    const settings=parseConfig(req.body);await pool.query("UPDATE promo_checkin_config SET settings=$1::jsonb WHERE id=1",[JSON.stringify(settings)]);res.json(settings);
  });
  customer("post","/api/coupons/redeem",async(req,res)=>{
    const code=String(req.body?.code||"").trim().toUpperCase();if(!/^[A-Z0-9_-]{3,40}$/.test(code))throw fail("Informe um código válido.");
    const r=await tx(pool,async c=>{
      await lockWallet(c,uid(req));
      const q=await c.query("SELECT * FROM promo_coupons WHERE code=$1 FOR UPDATE",[code]),coupon=q.rows[0];
      if(!coupon||!coupon.active)throw fail("Cupom inválido ou desativado.",404);
      const used=await c.query("SELECT COUNT(*) AS used,COUNT(*) FILTER(WHERE user_id=$2) AS mine FROM promo_coupon_redemptions WHERE coupon_id=$1",[coupon.id,uid(req)]);
      if(Number(used.rows[0].mine))throw fail("Você já resgatou este cupom.",409);
      if(Number(used.rows[0].used)>=coupon.max_uses)throw fail("Limite de resgates atingido.",409);
      const amount=coupon.mode==="fixed"?coupon.min_cents:crypto.randomInt(coupon.min_cents,coupon.max_cents+1);
      const ins=await c.query("INSERT INTO promo_coupon_redemptions(coupon_id,user_id,amount_cents) VALUES($1,$2,$3) RETURNING id",[coupon.id,uid(req),amount]);
      const balance=await changeWallet(c,uid(req),amount,"coupon",ins.rows[0].id);
      return {amount_cents:amount,balance_cents:balance};
    });res.json(r);
  });
  admin("get","/api/admin/coupons",async(req,res)=>{
    const r=await pool.query("SELECT c.*,(SELECT COUNT(*) FROM promo_coupon_redemptions r WHERE r.coupon_id=c.id)::int AS used FROM promo_coupons c ORDER BY c.id DESC");res.json(r.rows);
  });
  admin("post","/api/admin/coupons",async(req,res)=>{
    const a=parseCoupon(req.body);const r=await pool.query("INSERT INTO promo_coupons(code,mode,min_cents,max_cents,max_uses,active) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",[a.code,a.mode,a.min,a.max,a.uses,a.active]);res.status(201).json(r.rows[0]);
  });
  admin("put","/api/admin/coupons/:id",async(req,res)=>{
    if(!isId(req.params.id))throw fail("Cupom inválido.");const a=parseCoupon(req.body);
    const r=await tx(pool,async c=>{
      const q=await c.query("SELECT id FROM promo_coupons WHERE id=$1 FOR UPDATE",[req.params.id]);if(!q.rowCount)throw fail("Cupom não encontrado.",404);
      const n=await c.query("SELECT COUNT(*) AS used FROM promo_coupon_redemptions WHERE coupon_id=$1",[req.params.id]);if(a.uses<Number(n.rows[0].used))throw fail("O limite não pode ser menor que os resgates já feitos.");
      return (await c.query("UPDATE promo_coupons SET code=$1,mode=$2,min_cents=$3,max_cents=$4,max_uses=$5,active=$6 WHERE id=$7 RETURNING *",[a.code,a.mode,a.min,a.max,a.uses,a.active,req.params.id])).rows[0];
    });res.json(r);
  });
  customer("put","/api/wallet/pix",async(req,res)=>{
    const a=parsePix(req.body);
    await pool.query("INSERT INTO promo_pix_keys(user_id,key_type,pix_key) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET key_type=EXCLUDED.key_type,pix_key=EXCLUDED.pix_key,updated_at=NOW()",[uid(req),a.type,a.key]);
    res.json({type:a.type,masked:maskKey(a.key)});
  });
  customer("post","/api/wallet/withdrawals",async(req,res)=>{
    const amount=cents(req.body?.amount),requestId=String(req.body?.request_id||"");
    if(amount<MIN_WITHDRAW)throw fail("Saque mínimo de R$ 1,00.");
    if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId))throw fail("Solicitação inválida.");
    const fee=feeFor(amount);
    const r=await tx(pool,async c=>{
      const balance=await lockWallet(c,uid(req));
      const prev=await c.query("SELECT id,amount_cents,fee_cents,net_cents,status,created_at,due_at FROM promo_withdrawals WHERE user_id=$1 AND request_id=$2",[uid(req),requestId]);
      if(prev.rowCount)return prev.rows[0];
      if(balance<amount)throw fail("Saldo disponível insuficiente.");
      const p=await c.query("SELECT key_type,pix_key FROM promo_pix_keys WHERE user_id=$1",[uid(req)]);if(!p.rowCount)throw fail("Cadastre sua chave Pix antes de solicitar.");
      const k=p.rows[0];
      const w=await c.query("INSERT INTO promo_withdrawals(user_id,request_id,amount_cents,fee_cents,net_cents,key_type,pix_key) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,amount_cents,fee_cents,net_cents,status,created_at,due_at",[uid(req),requestId,amount,fee,amount-fee,k.key_type,k.pix_key]);
      await changeWallet(c,uid(req),-amount,"withdrawal",w.rows[0].id);
      return w.rows[0];
    });res.status(201).json(r);
  });
  admin("get","/api/admin/withdrawals",async(req,res)=>{
    const r=await pool.query(`SELECT w.id,w.amount_cents,w.fee_cents,w.net_cents,w.status,w.created_at,w.due_at,w.resolved_at,w.resolution_note,
      w.key_type,CASE WHEN w.status='pending' THEN w.pix_key ELSE NULL END AS pix_key,u.name,u.email
      FROM promo_withdrawals w JOIN users u ON u.id=w.user_id ORDER BY (w.status='pending') DESC,w.created_at DESC`);
    res.json(r.rows);
  });
  admin("patch","/api/admin/withdrawals/:id",async(req,res)=>{
    const id=String(req.params.id),action=req.body?.status,note=String(req.body?.note||"").trim();
    if(!/^\d{1,15}$/.test(id)||!["paid","cancelled"].includes(action))throw fail("Operação inválida.");
    if(note.length>300||(action==="paid"&&!note))throw fail("Informe a referência do Pix realizado (até 300 caracteres).");
    const result=await tx(pool,async c=>{
      const pre=await c.query("SELECT user_id FROM promo_withdrawals WHERE id=$1",[id]);if(!pre.rowCount)throw fail("Saque não encontrado.",404);
      const customerId=pre.rows[0].user_id;
      await lockWallet(c,customerId);
      const q=await c.query("SELECT * FROM promo_withdrawals WHERE id=$1 FOR UPDATE",[id]);const w=q.rows[0];
      if(w.status!=="pending")throw fail("Este saque já foi processado.",409);
      if(action==="cancelled")await changeWallet(c,customerId,Number(w.amount_cents),"refund",w.id);
      const r=await c.query("UPDATE promo_withdrawals SET status=$1,resolved_at=NOW(),resolved_by=$2,resolution_note=$3 WHERE id=$4 RETURNING id,status,resolved_at",[action,uid(req),note,id]);
      return r.rows[0];
    });res.json(result);
  });
}
module.exports={init,install,cents,feeFor,parseConfig,parseCoupon,parsePix,scheduleState};
