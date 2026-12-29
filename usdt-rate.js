"use strict";
const rules=require("./payment-rules");
const ENDPOINT="https://api.mercadobitcoin.net/api/v4/tickers?symbols=USDT-BRL";
let cached=null,ongoing=null,failedAt=0;
function parseTicker(list,now=Date.now()){
 const p=Array.isArray(list)&&list.find(x=>x.pair==="USDT-BRL");if(!p)throw Error("Par USDT-BRL ausente");
 const micros=rules.rateMicros(p.last);let date=Number(p.date);if(date>1e16)date/=1e6;else if(date>1e14)date/=1e3;else if(date<1e11)date*=1e3;
 if(!micros||!Number.isFinite(date)||date<now-900000||date>now+60000)throw Error("Cotação inválida ou desatualizada");
 return {micros,source:"Mercado Bitcoin",at:new Date(now).toISOString()};
}
async function market(){
 if(cached&&Date.now()-Date.parse(cached.at)<60000)return cached;
 if(ongoing)return ongoing;
 if(Date.now()-failedAt<15000)return null;
 ongoing=(async()=>{try{const r=await fetch(ENDPOINT,{headers:{Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(4500)});if(!r.ok)throw Error("Ticker indisponível");cached=parseTicker(await r.json());return cached}catch{failedAt=Date.now();return null}finally{ongoing=null}})();return ongoing;
}
async function quote(fallback){
 const live=await market();if(live)return live;
 const micros=rules.rateMicros(fallback);return micros?{micros,source:"Cotação manual configurada",at:null}:null;
}
module.exports={quote,parseTicker};
