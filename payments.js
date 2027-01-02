const crypto=require("node:crypto");
const wallet=require("./demo-wallet");
const glade=require("./gladepay");
const rules=require("./payment-rules");
const usdtRate=require("./usdt-rate");
const BASE="https://api.masterfypagamentos.com/v1";
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const unavailable=(req,res)=>res.status(503).json({error:"Pix indisponível. Aguarde a ativação do serviço de pagamentos."});
function config(env=process.env){
 let origin=null;try{const u=new URL(env.MASTERFY_PUBLIC_URL);if(u.protocol==="https:"&&u.pathname==="/"&&!u.search&&!u.hash&&!u.username&&!u.password)origin=u.origin}catch{}
 return {origin,token:env.MASTERFY_API_TOKEN,withdrawToken:env.MASTERFY_WITHDRAW_TOKEN,secret:env.MASTERFY_WEBHOOK_TOKEN,
  deposits:env.MASTERFY_ENABLE_DEPOSITS==="true"&&!!(origin&&env.MASTERFY_API_TOKEN&&env.MASTERFY_WEBHOOK_TOKEN?.length>=32),
  withdrawals:env.MASTERFY_ENABLE_WITHDRAWALS==="true"&&env.MASTERFY_GROSS_WITHDRAWALS==="true"&&!!(origin&&env.MASTERFY_WITHDRAW_TOKEN&&env.MASTERFY_WEBHOOK_TOKEN?.length>=32)};
}
function readiness(c=config()){return {provider:c.deposits||c.withdrawals?"masterfy":null,deposit_enabled:c.deposits,withdraw_enabled:c.withdrawals,status:c.deposits||c.withdrawals?"configured":"unconfigured",usdt:glade.readiness()}}
async function init(pool){await pool.query(`
 CREATE TABLE IF NOT EXISTS pix_operations(
 id UUID PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),kind TEXT NOT NULL CHECK(kind IN ('deposit','withdraw')),request_id UUID NOT NULL,
 amount_cents INTEGER NOT NULL CHECK(amount_cents>=100),state TEXT NOT NULL,provider_id TEXT UNIQUE,provider_status TEXT,copy_paste TEXT,pix_key TEXT,pix_type TEXT,
 approved_by INTEGER REFERENCES users(id),created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),confirmed_at TIMESTAMPTZ,
 UNIQUE(user_id,kind,request_id));
 ALTER TABLE pix_operations ADD COLUMN IF NOT EXISTS internal_hold_cents INTEGER NOT NULL DEFAULT 0 CHECK(internal_hold_cents>=0 AND internal_hold_cents<=amount_cents);
 ALTER TABLE pix_operations ADD COLUMN IF NOT EXISTS provider TEXT NOT NULL DEFAULT 'masterfy';
 ALTER TABLE pix_operations ADD COLUMN IF NOT EXISTS crypto_network TEXT;
 ALTER TABLE pix_operations ADD COLUMN IF NOT EXISTS crypto_address TEXT;
 ALTER TABLE pix_operations ADD COLUMN IF NOT EXISTS crypto_quote_units TEXT;
 ALTER TABLE pix_operations ADD COLUMN IF NOT EXISTS crypto_received_units TEXT;
 ALTER TABLE pix_operations ADD COLUMN IF NOT EXISTS crypto_tx_id TEXT;
 ALTER TABLE pix_operations ADD COLUMN IF NOT EXISTS credited_cents INTEGER;
 ALTER TABLE pix_operations ADD COLUMN IF NOT EXISTS fee_cents INTEGER NOT NULL DEFAULT 0 CHECK(fee_cents>=0 AND fee_cents<amount_cents);
 ALTER TABLE pix_operations ADD COLUMN IF NOT EXISTS crypto_rate_micros INTEGER;
 ALTER TABLE pix_operations ADD COLUMN IF NOT EXISTS crypto_rate_source TEXT;
 ALTER TABLE pix_operations ADD COLUMN IF NOT EXISTS crypto_min_units TEXT;
 ALTER TABLE pix_operations ADD COLUMN IF NOT EXISTS under_minimum BOOLEAN NOT NULL DEFAULT FALSE;
 CREATE INDEX IF NOT EXISTS pix_operations_user ON pix_operations(user_id,created_at DESC);
 CREATE INDEX IF NOT EXISTS pix_operations_state ON pix_operations(state,updated_at);
 CREATE TABLE IF NOT EXISTS pix_cash_ledger(
 id BIGSERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),delta_cents BIGINT NOT NULL CHECK(delta_cents<>0),
 category TEXT NOT NULL CHECK(category IN ('reconciled','hold','release')),reference TEXT NOT NULL UNIQUE,actor_id INTEGER REFERENCES users(id),
 reason TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE INDEX IF NOT EXISTS pix_cash_ledger_user ON pix_cash_ledger(user_id);
 CREATE TABLE IF NOT EXISTS pix_deposit_ledger(
 id BIGSERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),operation_id UUID NOT NULL REFERENCES pix_operations(id),
 delta_cents BIGINT NOT NULL CHECK(delta_cents<>0),category TEXT NOT NULL CHECK(category IN ('deposit','reversal')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),UNIQUE(operation_id,category));
 CREATE INDEX IF NOT EXISTS pix_deposit_ledger_user ON pix_deposit_ledger(user_id);
 `)}
function cents(v){const s=String(v??"");if(!/^\d{1,5}(\.\d{1,2})?$/.test(s))throw fail("Valor inválido.");const [whole,frac=""]=s.split(".");const n=Number(whole)*100+Number(frac.padEnd(2,"0"));if(n<100||n>9999900)throw fail("Valor entre R$ 1,00 e R$ 99.999,00.");return n}
function uuid(v){if(typeof v!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v))throw fail("Identificador inválido.");return v}
function documentId(v){const d=String(v??"").replace(/[.\/-]/g,"");if(!/^\d{11}$|^\d{14}$/.test(d)||/^(\d)\1+$/.test(d))throw fail("CPF/CNPJ inválido.");
 if(d.length===11){for(let length=9;length<=10;length++){let sum=0;for(let i=0;i<length;i++)sum+=Number(d[i])*(length+1-i);if((sum*10%11)%10!==Number(d[length]))throw fail("CPF inválido.")}}
 else {for(let length=12;length<=13;length++){let sum=0,w=2;for(let i=length-1;i>=0;i--){sum+=Number(d[i])*w;if(++w===10)w=2}const r=sum%11;if((r<2?0:11-r)!==Number(d[length]))throw fail("CNPJ inválido.")}}
 return d;
}
function pixKey(type,key){const map={cpf:"CPF",cnpj:"CNPJ",email:"EMAIL",phone:"PHONE",random:"EVP"};const t=map[type];let k=String(key??"").trim();if(!t||!k||k.length>150)throw fail("Chave Pix inválida.");if(t==="CPF"||t==="CNPJ"){k=documentId(k);if(k.length!==(t==="CPF"?11:14))throw fail("Tipo de chave incompatível.")}
 if(t==="EMAIL"&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(k))throw fail("E-mail inválido.");
 if(t==="PHONE"&&!/^\+[1-9]\d{7,14}$/.test(k))throw fail("Telefone deve incluir + e código do país.");
 if(t==="EVP")uuid(k);return {pixKey:k,pixKeyType:t}}
async function tx(pool,fn){const c=await pool.connect();try{await c.query("BEGIN");const r=await fn(c);await c.query("COMMIT");return r}catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}}
async function lock(c,user){await c.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[user])}
const vipRate=async(db,id)=>require("./vip").withdrawalRate(db,id);
async function quotedFee(db,id,amount,expected){
 const bps=await vipRate(db,id);
 if(expected!==undefined&&Number(expected)!==bps)throw fail("A taxa VIP mudou. Atualize a carteira antes de continuar.",409);
 return rules.fee(amount,bps);
}
async function cash(c,user){return Number((await c.query("SELECT COALESCE(SUM(delta_cents),0) AS balance FROM pix_cash_ledger WHERE user_id=$1",[user])).rows[0].balance)}
// Called only inside the user-locked transaction. Preserve the source of each hold,
// including previously reconciled balances; legacy requests default to cash-only.
function splitHold(w,amount){const available=wallet.availableFromSnapshot(w);if(!Number.isSafeInteger(amount)||amount<=0||available<amount)throw fail("Saldo disponível insuficiente.",409);const cashPart=Math.min(amount,Math.max(0,Number(w.cash_balance)||0));return {cashPart,internalPart:amount-cashPart}}
async function releaseHold(db,x,reason,actor=null){const internal=Number(x.internal_hold_cents||0),cashPart=Number(x.amount_cents)-internal;if(cashPart>0)await db.query("INSERT INTO pix_cash_ledger(user_id,delta_cents,category,reference,actor_id,reason) VALUES($1,$2,'release',$3,$4,$5) ON CONFLICT(reference) DO NOTHING",[x.user_id,cashPart,"release:"+x.id,actor,reason]);if(internal>0)await db.query("INSERT INTO unified_wallet_entries(user_id,delta_cents,category,reason,actor_id) VALUES($1,$2,'pix_release',$3,$4)",[x.user_id,internal,reason+" · "+x.id,actor]);}
async function get(c,id){return (await c.query("SELECT * FROM pix_operations WHERE id=$1",[id])).rows[0]}
async function find(c,kind,id){return (await c.query("SELECT * FROM pix_operations WHERE provider='masterfy' AND kind=$1 AND (provider_id=$2 OR id::text=$3)",[kind,id.providerId,id.ref])).rows[0]}
async function request(c,kind,method,id,body){
 const key=kind==="deposit"?c.token:c.withdrawToken;if(!key)throw fail("Credencial Masterfy ausente.",503);
 const resource=kind==="deposit"?"payment":"transfer";const r=await fetch(BASE+"/"+resource+(id?"/"+encodeURIComponent(id):""),{method,redirect:"error",headers:{Authorization:"Bearer "+key,Accept:"application/json","Content-Type":"application/json"},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(10000)});
 if(!r.ok){const e=fail("Masterfy não concluiu a operação (HTTP "+r.status+").",502);e.gatewayStatus=r.status;throw e}
 return r.json();
}
function validate(row,p){
 if(!p||typeof p.id!=="string"||!p.id||p.id.length>200||p.externalRef!==row.id||p.method!=="PIX"||p.currency!=="BRL"||p.amount!==(row.kind==="withdraw"?rules.net(row):row.amount_cents)||(row.provider_id&&row.provider_id!==p.id))throw fail("Divergência na confirmação Masterfy. Revisão necessária.",409);
 if(row.kind==="withdraw"&&(p.data?.pixKey!==row.pix_key||p.data?.pixKeyType!==row.pix_type))throw fail("Chave de destino divergente. Revisão necessária.",409);
}
async function apply(pool,row,p){validate(row,p);return tx(pool,async c=>{
 await lock(c,row.user_id);const x=(await c.query("SELECT * FROM pix_operations WHERE id=$1 FOR UPDATE",[row.id])).rows[0];validate(x,p);
 if(x.kind==="withdraw"&&!["submitting","review","processing","confirmed","failed"].includes(x.state))throw fail("Saque não autorizado.",409);
 let state=x.state,confirmed=x.confirmed_at;
 if(x.kind==="deposit"){
  if(p.status==="PAID"&&!["reversed","confirmed"].includes(state)){
   await c.query("INSERT INTO pix_deposit_ledger(user_id,operation_id,delta_cents,category) VALUES($1,$2,$3,'deposit') ON CONFLICT(operation_id,category) DO NOTHING",[x.user_id,x.id,x.amount_cents]);
   state="confirmed";confirmed=new Date();
  }else if(["REFUNDED","MED","CHARGEDBACK"].includes(p.status)){
   if(state==="confirmed")await c.query("INSERT INTO pix_deposit_ledger(user_id,operation_id,delta_cents,category) VALUES($1,$2,$3,'reversal') ON CONFLICT(operation_id,category) DO NOTHING",[x.user_id,x.id,-x.amount_cents]);
   state="reversed";
  }else if(!["confirmed","reversed"].includes(state)){state=p.status==="REFUSED"?"failed":["PENDING","PROCESSING"].includes(p.status)?"pending":"review"}
 }else if(!["confirmed","failed"].includes(state)){
  if(p.status==="COMPLETED"){state="confirmed";confirmed=new Date()}
  else if(["REFUSED","FAILED"].includes(p.status)){await releaseHold(c,x,"Saque recusado pela Masterfy");state="failed"}
  else state=["IN_QUEUE","IN_ANALYSIS","APPROVED","PROCESSING"].includes(p.status)?"processing":"review";
 }
 return (await c.query("UPDATE pix_operations SET state=$2,provider_id=$3,provider_status=$4,copy_paste=COALESCE(copy_paste,$5),confirmed_at=$6,updated_at=now() WHERE id=$1 RETURNING *",[x.id,state,p.id,p.status,typeof p.data?.copypaste==="string"&&x.kind==="deposit"?p.data.copypaste:null,confirmed])).rows[0];
})}
async function refresh(pool,c,row,providerId=row.provider_id){if(!providerId)return row;if(row.provider==="gladepay")return glade.refresh(pool,glade.config(),row,providerId,{tx,lock,releaseHold});return apply(pool,row,await request(c,row.kind,"GET",providerId))}
async function output(x,qr=false){const out={id:x.id,kind:x.kind,method:x.provider==="gladepay"?"USDT":"PIX",cents:x.credited_cents??x.amount_cents,gross_cents:x.amount_cents,fee_cents:x.kind==="withdraw"?Number(x.fee_cents||0):0,net_cents:x.kind==="withdraw"?rules.net(x):null,reference_rate:x.crypto_rate_micros?Number(x.crypto_rate_micros)/1e6:null,under_minimum:!!x.under_minimum,network:x.crypto_network,quote_units:x.crypto_quote_units,actual_units:x.crypto_received_units,crypto_tx_id:x.crypto_tx_id,status:x.state,provider_status:x.provider_status,created_at:x.created_at,confirmed_at:x.confirmed_at};if(qr&&x.provider==="gladepay"&&x.kind==="deposit"&&x.crypto_address&&x.state==="pending"){out.address=x.crypto_address;out.qr_image=await require("qrcode").toDataURL(x.crypto_address,{errorCorrectionLevel:"M",width:280,margin:4})}if(qr&&x.kind==="deposit"&&x.copy_paste&&x.state==="pending"){out.copy_paste=x.copy_paste;out.qr_image=await require("qrcode").toDataURL(x.copy_paste,{errorCorrectionLevel:"M",width:280,margin:4})}return out}
function startReconciliation(pool,c=config()){
 if(!c.token&&!c.withdrawToken&&!glade.config().key)return;let running=false;
 const timer=setInterval(async()=>{if(running)return;running=true;try{
 const rows=(await pool.query("SELECT * FROM pix_operations WHERE provider_id IS NOT NULL AND (state IN ('submitting','pending','processing','review') OR (provider='gladepay' AND state='confirmed' AND updated_at<now()-interval '1 day')) AND updated_at<now()-interval '2 minutes' ORDER BY updated_at LIMIT 15")).rows;
 for(const row of rows){if(row.provider==='gladepay'?!glade.config().key:!(row.kind==='deposit'?c.token:c.withdrawToken))continue;try{await refresh(pool,c,row)}catch{await pool.query("UPDATE pix_operations SET updated_at=now() WHERE id=$1",[row.id])}}
 }catch(e){console.error("Conciliação Pix:",e.code||e.name)}finally{running=false}},60000);timer.unref();return timer;
}
function notifyUrl(c,kind){return c.origin+"/api/payments/webhook/"+kind+"/"+encodeURIComponent(c.secret)}
function install({app,pool,requireAuth,requireAdmin,requireCustomer,requireOwner=requireAdmin}){
 const c=config(),ready=readiness(c),uid=r=>r.session.user.id;
 const wrap=fn=>async(r,s)=>{try{await fn(r,s)}catch(e){if(!e.status)console.error("Pix:",e.code||e.name);s.status(e.status||500).json({error:e.status?e.message:"Erro no serviço de pagamentos. Consulte o histórico antes de repetir."})}};
 const customer=(m,p,f)=>app[m](p,requireAuth,requireCustomer,wrap(f));
 const admin=(m,p,f)=>app[m](p,requireAuth,requireAdmin,wrap(f));
 app.get("/api/payments/status",requireAuth,requireCustomer,wrap(async(r,s)=>{
  const q=ready.usdt.deposit_enabled||ready.usdt.withdraw_enabled?await usdtRate.quote(glade.config().rate):null;
  s.set("Cache-Control","no-store").json({...ready,limits:{pix_deposit_cents:rules.PIX_DEPOSIT_MIN,pix_withdraw_cents:rules.PIX_WITHDRAW_MIN,usdt_min:20,withdraw_fee_percent:pool?(await vipRate(pool,uid(r)))/100:rules.FEE_PERCENT},usdt:{...ready.usdt,reference_rate:q?q.micros/1e6:null,reference_source:q?.source||null,reference_at:q?.at||null,min_brl_cents:q?rules.minBrl(q.micros):null}})
 }));
 app.get("/api/payments/confirmed-events",requireAuth,requireCustomer,(!pool? (r,s)=>s.set("Cache-Control","no-store").json({mode:"disabled",events:[]}):wrap(async(r,s)=>s.json({mode:"verified",events:(await pool.query("SELECT id,kind,'BRL' AS currency,CASE WHEN provider='gladepay' THEN 'USDT' ELSE 'PIX' END AS method,CASE WHEN kind='withdraw' THEN amount_cents-fee_cents ELSE COALESCE(credited_cents,amount_cents) END AS amount_minor,'confirmed' AS status,confirmed_at FROM pix_operations WHERE user_id=$1 AND state='confirmed' ORDER BY confirmed_at DESC LIMIT 50",[uid(r)])).rows}))));
 if(!ready.deposit_enabled)app.post("/api/payments/deposits",requireAuth,requireCustomer,unavailable);
 else customer("post","/api/payments/deposits",async(r,s)=>{
  const amount=cents(r.body.amount),rid=uuid(r.body.request_id),taxId=documentId(r.body.tax_id),user=r.session.user;
  const row=await tx(pool,async db=>{await lock(db,user.id);const old=(await db.query("SELECT * FROM pix_operations WHERE user_id=$1 AND kind='deposit' AND request_id=$2",[user.id,rid])).rows[0];if(old){if(old.provider!=="masterfy"||old.amount_cents!==amount)throw fail("Solicitação já usada.",409);return {x:old,created:false}}
   rules.pixMinimum("deposit",amount);
   const pending=await db.query("SELECT count(*)::int AS n FROM pix_operations WHERE user_id=$1 AND kind='deposit' AND state IN ('submitting','pending','review') AND created_at>now()-interval '1 hour'",[user.id]);if(pending.rows[0].n>=5)throw fail("Muitas cobranças recentes. Aguarde ou consulte o histórico.",429);
   return {x:(await db.query("INSERT INTO pix_operations(id,user_id,kind,request_id,amount_cents,state) VALUES($1,$2,'deposit',$3,$4,'submitting') RETURNING *",[crypto.randomUUID(),user.id,rid,amount])).rows[0],created:true}});
  if(!row.created)return s.json(await output(row.x,true));
  let p;try{p=await request(c,"deposit","POST",null,{amount,currency:"BRL",method:"PIX",description:"Depósito para compras",externalRef:row.x.id,notificationUrl:notifyUrl(c,"deposit"),payer:{name:user.name,taxId,email:user.email},items:[{quantity:1,name:"Crédito para compras",price:amount,type:"DIGITAL"}]});validate(row.x,p);const x=await refresh(pool,c,row.x,p.id);s.status(201).json(await output(x,true))}
  catch(e){await pool.query("UPDATE pix_operations SET state=$2,provider_id=COALESCE(provider_id,$3),updated_at=now() WHERE id=$1 AND state='submitting'",[row.x.id,[400,401,403,412,422].includes(e.gatewayStatus)?"failed":"review",p?.externalRef===row.x.id&&typeof p.id==="string"?p.id:null]);throw e}
 });
 if(!ready.withdraw_enabled)app.post("/api/payments/withdrawals",requireAuth,requireCustomer,unavailable);
 else customer("post","/api/payments/withdrawals",async(r,s)=>{
  const amount=cents(r.body.amount),rid=uuid(r.body.request_id),pix=pixKey(r.body.pix_type,r.body.pix),id=uid(r);
  const x=await tx(pool,async db=>{await lock(db,id);const old=(await db.query("SELECT * FROM pix_operations WHERE user_id=$1 AND kind='withdraw' AND request_id=$2",[id,rid])).rows[0];if(old){if(old.provider!=="masterfy"||old.amount_cents!==amount||old.pix_key!==pix.pixKey||old.pix_type!==pix.pixKeyType)throw fail("Solicitação já usada.",409);return old}
   rules.pixMinimum("withdraw",amount);
   const {cashPart,internalPart}=splitHold(await wallet.snapshot(db,id),amount);
   const op=(await db.query("INSERT INTO pix_operations(id,user_id,kind,request_id,amount_cents,state,pix_key,pix_type,internal_hold_cents,fee_cents) VALUES($1,$2,'withdraw',$3,$4,'pending_admin',$5,$6,$7,$8) RETURNING *",[crypto.randomUUID(),id,rid,amount,pix.pixKey,pix.pixKeyType,internalPart,await quotedFee(db,id,amount,r.body.expected_fee_bps)])).rows[0];
   if(cashPart>0)await db.query("INSERT INTO pix_cash_ledger(user_id,delta_cents,category,reference,reason) VALUES($1,$2,'hold',$3,'Reserva de saque Pix')",[id,-cashPart,"hold:"+op.id]);if(internalPart>0)await wallet.change(db,id,-internalPart,"pix_hold","Reserva de saque Pix · "+op.id);return op});
  s.status(201).json(await output(x));
 });
 if(!pool){app.post("/api/payments/usdt/deposits",requireAuth,requireCustomer,unavailable);app.post("/api/payments/usdt/withdrawals",requireAuth,requireCustomer,unavailable);return}
 customer("get","/api/payments/history",async(r,s)=>s.json({operations:await Promise.all((await pool.query("SELECT * FROM pix_operations WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100",[uid(r)])).rows.map(x=>output(x))),available_cents:await wallet.available(pool,uid(r))}));
 customer("get","/api/payments/operations/:id",async(r,s)=>{let x=await get(pool,uuid(r.params.id));if(!x||x.user_id!==uid(r))throw fail("Solicitação não encontrada.",404);if(x.provider_id&&!["confirmed","failed","reversed"].includes(x.state))x=await refresh(pool,c,x).catch(()=>x);s.json(await output(x,true))});
 admin("get","/api/admin/payments",async(r,s)=>s.json({readiness:ready,operations:(await pool.query("SELECT p.id,p.user_id,u.name,u.email,p.kind,p.amount_cents,p.internal_hold_cents,p.state,p.provider_id,p.provider_status,p.pix_key,p.pix_type,p.created_at,p.confirmed_at,p.approved_by,p.provider,p.crypto_network,p.crypto_address,p.crypto_quote_units,p.crypto_received_units,p.crypto_tx_id,p.credited_cents,p.fee_cents,p.crypto_rate_micros,p.crypto_rate_source,p.crypto_min_units,p.under_minimum FROM pix_operations p JOIN users u ON u.id=p.user_id ORDER BY (p.state='pending_admin') DESC,p.created_at DESC LIMIT 300")).rows}));
 admin("post","/api/admin/payments/:id/decision",async(r,s)=>{
  const id=uuid(r.params.id),decision=r.body.decision;if(!["approve","deny"].includes(decision))throw fail("Decisão inválida.");
  if(decision==="approve"&&r.body.verified!==true)throw fail("Confirme titularidade, lastro e taxas; saque deve estar ativado.",409);
  const row=await tx(pool,async db=>{const before=await get(db,id);if(!before||before.kind!=="withdraw")throw fail("Saque não encontrado.",404);await lock(db,before.user_id);const x=(await db.query("SELECT * FROM pix_operations WHERE id=$1 FOR UPDATE",[id])).rows[0];if(x.state!=="pending_admin")throw fail("Solicitação já analisada.",409);if(decision==="approve"&&!(x.provider==="gladepay"?ready.usdt.withdraw_enabled:ready.withdraw_enabled))throw fail("Gateway de saque desativado.",409);
   if(decision==="deny")await releaseHold(db,x,"Saque negado pela administração",uid(r));
   return (await db.query("UPDATE pix_operations SET state=$2,approved_by=$3,updated_at=now() WHERE id=$1 RETURNING *",[id,decision==="deny"?"denied":"submitting",uid(r)])).rows[0]});
  if(decision==="deny")return s.json(await output(row));
  if(row.provider==="gladepay"){try{return s.json(await output(await glade.submit(pool,glade.config(),row)))}catch(e){await pool.query("UPDATE pix_operations SET state='review',updated_at=now() WHERE id=$1 AND state='submitting'",[id]);throw fail("Envio USDT exige conciliação. Valor continua retido; não envie novamente.",502)}}
  let p;try{p=await request(c,"withdraw","POST",null,{amount:rules.net(row),method:"PIX",externalRef:row.id,notificationUrl:notifyUrl(c,"withdraw"),pix:{pixKey:row.pix_key,pixKeyType:row.pix_type}});validate(row,p);s.json(await output(await refresh(pool,c,row,p.id)))}
  catch(e){if(!p&&e.gatewayStatus===422){await tx(pool,async db=>{await lock(db,row.user_id);const x=(await db.query("SELECT * FROM pix_operations WHERE id=$1 FOR UPDATE",[id])).rows[0];if(x.state!=="submitting")return;await releaseHold(db,x,"Transferência recusada sem débito (HTTP 422)");await db.query("UPDATE pix_operations SET state='failed',provider_status='HTTP_422',updated_at=now() WHERE id=$1",[id])});throw fail("Transferência recusada pela Masterfy, valor liberado.",409)}await pool.query("UPDATE pix_operations SET state='review',provider_id=COALESCE(provider_id,$2),updated_at=now() WHERE id=$1 AND state='submitting'",[id,p?.externalRef===row.id&&typeof p.id==="string"?p.id:null]);throw fail("Envio exige conciliação. Valor continua retido; não envie novamente.",502)}
 });
 admin("post","/api/admin/payments/:id/reconcile",async(r,s)=>{const x=await get(pool,uuid(r.params.id));if(!x)throw fail("Solicitação não encontrada.",404);const providerId=x.provider_id||String(r.body.provider_id||"");if(!providerId||providerId.length>200)throw fail("Informe o identificador do gateway conferido no painel.");if(x.provider==="gladepay"&&["submitting","processing","pending","review"].includes(x.state))await glade.request(glade.config(),"/reconciliar","POST",{txId:providerId});s.json(await output(await refresh(pool,c,x,providerId)))});
 admin("post","/api/admin/payments/:id/deposit-exception",async(r,s)=>{
  const x=await get(pool,uuid(r.params.id));if(!x||x.kind!=="deposit"||x.provider!=="gladepay"||!x.under_minimum||x.credited_cents||x.provider_status!=="SETTLED"||x.state!=="review"||!x.provider_id||r.body.verified!==true)throw fail("Exceção de depósito não autorizada.",409);
  s.json(await output(await glade.refresh(pool,glade.config(),x,x.provider_id,{tx,lock,releaseHold},uid(r))));
 });
 // Dynamic notification URLs have no Masterfy signature. The secret URL reduces abuse;
 // the POST body NEVER authorizes a credit: a server-authenticated GET is mandatory.
 app.post("/api/payments/webhook/:kind/:secret",wrap(async(r,s)=>{
  const a=Buffer.from(String(r.params.secret)),b=Buffer.from(c.secret||"");if(b.length<32||a.length!==b.length||!crypto.timingSafeEqual(a,b))throw fail("Webhook não autorizado.",401);
  const kind=r.params.kind;if(!["deposit","withdraw"].includes(kind))throw fail("Evento inválido.");
  const providerId=r.body?.id,ref=r.body?.externalRef;if(typeof providerId!=="string"||providerId.length>200||typeof ref!=="string"||ref.length>100)throw fail("Evento inválido.");
  const row=await find(pool,kind,{providerId,ref});if(!row)return s.json({ignored:true});
  await refresh(pool,c,row,providerId);s.json({ok:true});
 }));
 for(const kind of ["deposit","withdraw"])customer("post","/api/payments/usdt/"+(kind==="deposit"?"deposits":"withdrawals"),async(r,s)=>{
  const gc=glade.config();if(!(kind==="deposit"?gc.deposit:gc.withdraw))throw fail("Serviço USDT aguardando ativação.",503);
  const amount=cents(r.body.amount),rid=uuid(r.body.request_id),net=glade.network(r.body.network),dest=kind==="withdraw"?glade.address(net,r.body.address):null,id=uid(r);
  const q=await usdtRate.quote(gc.rate);
  const {x,created}=await tx(pool,async db=>{
   await lock(db,id);const old=(await db.query("SELECT * FROM pix_operations WHERE user_id=$1 AND kind=$2 AND request_id=$3",[id,kind,rid])).rows[0];
   if(old){if(old.provider!=="gladepay"||old.amount_cents!==amount||old.crypto_network!==net||(kind==="withdraw"&&old.crypto_address!==dest))throw fail("Solicitação já usada.",409);return {x:old,created:false}}
   if(!q)throw fail("Cotação USDT indisponível. Tente novamente.",503);rules.cryptoMinimum(amount,q.micros);
   let cashPart=0,internalPart=0;
   if(kind==="withdraw")({cashPart,internalPart}=splitHold(await wallet.snapshot(db,id),amount));
   else {const n=(await db.query("SELECT count(*)::int AS n FROM pix_operations WHERE user_id=$1 AND kind='deposit' AND state IN ('submitting','pending','review') AND created_at>now()-interval '1 hour'",[id])).rows[0].n;if(n>=5)throw fail("Muitas cobranças recentes.",429)}
   const op=(await db.query("INSERT INTO pix_operations(id,user_id,kind,request_id,amount_cents,state,provider,crypto_network,crypto_address,pix_key,pix_type,internal_hold_cents,fee_cents,crypto_rate_micros,crypto_rate_source,crypto_min_units) VALUES($1,$2,$3,$4,$5,$6,'gladepay',$7,$8,$8,$7,$9,$10,$11,$12,$13) RETURNING *",[crypto.randomUUID(),id,kind,rid,amount,kind==="deposit"?"submitting":"pending_admin",net,dest,internalPart,kind==="withdraw"?await quotedFee(db,id,amount,r.body.expected_fee_bps):0,q.micros,q.source,rules.USDT_MIN_UNITS.toString()])).rows[0];
   if(cashPart>0)await db.query("INSERT INTO pix_cash_ledger(user_id,delta_cents,category,reference,reason) VALUES($1,$2,'hold',$3,'Reserva de saque USDT')",[id,-cashPart,"hold:"+op.id]);if(internalPart>0)await wallet.change(db,id,-internalPart,"pix_hold","Reserva de saque USDT · "+op.id);
   return {x:op,created:true};
  });
  if(kind==="withdraw"||!created)return s.status(created?201:200).json(await output(x,true));
  try{s.status(201).json(await output(await glade.submit(pool,gc,x),true))}catch(e){await pool.query("UPDATE pix_operations SET state='review',updated_at=now() WHERE id=$1 AND state='submitting'",[x.id]);throw e}
 });
}
module.exports={install,init,readiness,config,cents,pixKey,documentId,validate,apply,cash,refresh,startReconciliation,splitHold,releaseHold};
