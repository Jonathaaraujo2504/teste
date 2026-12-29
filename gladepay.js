"use strict";
const rules=require("./payment-rules");
const BASE="https://app.hubgladepay.com/v1";
const NETWORKS=["TRC20","BEP20","ERC20","TON"];
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
function config(env=process.env){
 const key=env.GLADEPAY_API_KEY;
 const rate=String(env.GLADEPAY_USDT_BRL_RATE||"");
 return {key,deposit:!!key&&env.GLADEPAY_ENABLE_DEPOSITS==="true",withdraw:!!key&&env.GLADEPAY_ENABLE_WITHDRAWALS==="true",rate:/^\d{1,4}(\.\d{1,6})?$/.test(rate)&&Number(rate)>0?Number(rate):null};
}
function readiness(c=config()){return {provider:"gladepay",status:c.deposit||c.withdraw?"configured":"unconfigured",deposit_enabled:c.deposit,withdraw_enabled:c.withdraw,networks:NETWORKS,reference_rate:c.rate}}
function units(v){if(typeof v==="number"&&!Number.isSafeInteger(v))throw fail("Quantidade USDT imprecisa.",409);if(!/^\d{1,24}$/.test(String(v??"")))throw fail("Quantidade USDT inválida.",409);return BigInt(v)}
function credit(actual,quote,requested){const a=units(actual),q=units(quote);if(!q)throw fail("Cotação original ausente.",409);const n=a*BigInt(requested)/q;if(n<1n||n>9999900n)throw fail("Valor convertido fora dos limites: revisão necessária.",409);return Number(n)}
function network(v){if(!NETWORKS.includes(v))throw fail("Rede USDT inválida.");return v}
function address(n,v){network(n);const a=String(v||"").trim();const ok=n==="TRC20"?/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a):["BEP20","ERC20"].includes(n)?/^0x[0-9a-fA-F]{40}$/.test(a):/^(?:-?\d+:[0-9a-fA-F]{64}|[A-Za-z0-9_-]{48})$/.test(a);if(!ok)throw fail("Endereço incompatível com a rede.");return a}
async function request(c,path,method="GET",body){if(!c.key)throw fail("Credencial GladePay ausente.",503);const r=await fetch(BASE+path,{method,redirect:"error",headers:{Authorization:"Bearer "+c.key,Accept:"application/json","Content-Type":"application/json"},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});if(!r.ok)throw fail("GladePay retornou HTTP "+r.status+". Consulte o histórico.",502);return r.json()}
function identity(x,p,id){
 if(!p||p.id!==id||p.reference!==x.id||p.type!==(x.kind==="deposit"?"DEPOSIT":"WITHDRAWAL")||p.cryptoCurrency!=="USDT"||p.cryptoNetwork!==x.crypto_network||(x.provider_id&&x.provider_id!==id)||(x.crypto_address&&p.cryptoAddress!==x.crypto_address))throw fail("Dados GladePay divergentes. Revisão necessária.",409);
 if(x.kind==="withdraw"&&Number(p.amountCents)!==rules.net(x))throw fail("Valor de saque divergente.",409);
}
async function submit(pool,c,x){
 const body={amountCents:x.kind==="withdraw"?rules.net(x):x.amount_cents,currency:"USDT",network:x.crypto_network,reference:x.id};
 if(x.kind==="withdraw")body.address=x.crypto_address;
 const p=await request(c,x.kind==="deposit"?"/deposito-cripto":"/saque-cripto","POST",body);
 if(!p?.ok||typeof p.publicId!=="string"||!p.publicId||p.publicId.length>200)throw fail("Referência GladePay ausente.",502);
 // Persist the provider identifier before validation so ambiguous submissions can be reconciled.
 await pool.query("UPDATE pix_operations SET provider_id=$2,provider_status=$3,updated_at=now() WHERE id=$1 AND provider='gladepay'",[x.id,p.publicId,p.status||null]);
 if(x.kind==="deposit"){
  if(p.currency!=="USDT"||p.network!==x.crypto_network||Number(p.amountCents)!==Number(x.amount_cents))throw fail("Cotação GladePay divergente.",409);
  const a=address(x.crypto_network,p.address),q=units(p.amountUnits);if(q===0n)throw fail("Cotação não retornada.",409);
  await pool.query("UPDATE pix_operations SET crypto_address=$2,crypto_quote_units=$3,state=$4,updated_at=now() WHERE id=$1 AND state='submitting'",[x.id,a,q.toString(),x.crypto_min_units&&q<units(x.crypto_min_units)?"review":"pending"]);
  if(x.crypto_min_units&&q<units(x.crypto_min_units))throw fail("A cotação da GladePay ficou abaixo de 20 USDT. Solicite um novo depósito com valor um pouco maior.",409);
 }else await pool.query("UPDATE pix_operations SET state='processing',updated_at=now() WHERE id=$1 AND state='submitting'",[x.id]);
 return (await pool.query("SELECT * FROM pix_operations WHERE id=$1",[x.id])).rows[0];
}
async function refresh(pool,c,row,id,helpers,exceptionActor=null){
 if(!id)return row;
 const p=await request(c,"/transacoes/"+encodeURIComponent(id));
 identity(row,p,id);
 return helpers.tx(pool,async db=>{
  await helpers.lock(db,row.user_id);
  const x=(await db.query("SELECT * FROM pix_operations WHERE id=$1 FOR UPDATE",[row.id])).rows[0];identity(x,p,id);
  let state=x.state,confirmed=x.confirmed_at,actual=x.crypto_received_units,credited=x.credited_cents,under=!!x.under_minimum,approved=x.approved_by;
  if(x.kind==="deposit"){
   if(p.status==="SETTLED"&&!credited&&state!=="reversed"){
    if(!x.crypto_quote_units||!x.crypto_address)throw fail("Confirmação sem cotação ou endereço original. Revisão necessária.",409);
    actual=units(p.cryptoDeliveryAmount).toString();
    under=!!(x.crypto_min_units&&units(actual)<units(x.crypto_min_units));
    if(under&&!exceptionActor){state="review";}
    else{
    if(exceptionActor&&(!under||!x.under_minimum||x.state!=="review"))throw fail("A operação não é uma exceção elegível.",409);
    credited=credit(actual,x.crypto_quote_units,x.amount_cents);
    await db.query("INSERT INTO pix_deposit_ledger(user_id,operation_id,delta_cents,category) VALUES($1,$2,$3,'deposit') ON CONFLICT(operation_id,category) DO NOTHING",[x.user_id,x.id,credited]);
    state="confirmed";confirmed=new Date();if(exceptionActor)approved=exceptionActor;
    }
   }else if(p.status==="REFUNDED"){if(credited&&state!=="reversed")await db.query("INSERT INTO pix_deposit_ledger(user_id,operation_id,delta_cents,category) VALUES($1,$2,$3,'reversal') ON CONFLICT(operation_id,category) DO NOTHING",[x.user_id,x.id,-credited]);state="reversed"}
   else if(p.status==="PARTIALLY_REFUNDED"&&state!=="reversed")state="review";
   else if(!credited&&state!=="reversed"&&p.status==="EXPIRED")state="failed";
   else if(!credited&&!["reversed","review"].includes(state))state=p.status==="CREATED"?"pending":"review";
  }else if(!["confirmed","failed","denied"].includes(state)){
   if(!["submitting","processing","review"].includes(state))throw fail("Saque não autorizado.",409);
   if(p.status==="COMPLETED"){actual=units(p.cryptoDeliveryAmount).toString();if(!units(actual))throw fail("Quantidade de saque não confirmada.",409);state="confirmed";confirmed=new Date()}
   else if(p.status==="REFUNDED"){await helpers.releaseHold(db,x,"Saque USDT estornado pela GladePay");state="failed"}
   else if(p.status==="FAILED")state="review"; // Failure alone does not establish that funds were returned.
   else state=["REQUESTED","PROCESSING"].includes(p.status)?"processing":"review";
  }else if(state==="confirmed"&&p.status==="REFUNDED"){await helpers.releaseHold(db,x,"Saque USDT estornado pela GladePay");state="failed"}
  return (await db.query("UPDATE pix_operations SET state=$2,provider_id=$3,provider_status=$4,confirmed_at=$5,crypto_received_units=$6,credited_cents=$7,crypto_tx_id=COALESCE(crypto_tx_id,$8),under_minimum=$9,approved_by=$10,updated_at=now() WHERE id=$1 RETURNING *",[x.id,state,id,p.status,confirmed,actual,credited,p.cryptoTxId||null,under,approved])).rows[0];
 });
}
module.exports={config,readiness,units,credit,address,network,request,submit,refresh,identity,NETWORKS};
