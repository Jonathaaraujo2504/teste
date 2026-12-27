// Payment gateway boundary. No provider is connected yet.
// Keep every money-moving route fail-closed until a real adapter is installed,
// verified webhooks and reconciliation are implemented and balances are reconciled.
const readiness=()=>({provider:null,deposit_enabled:false,withdraw_enabled:false,status:"unconfigured",usdt:{provider:null,status:"unconfigured",deposit_enabled:false,withdraw_enabled:false,networks:[]}});
function install({app,requireAuth,requireCustomer}){
 app.get("/api/payments/status",requireAuth,requireCustomer,(req,res)=>res.set("Cache-Control","no-store").json(readiness()));
 // Read-only notification contract. The production feed stays empty until a verified gateway adapter exists.
 app.get("/api/payments/confirmed-events",requireAuth,requireCustomer,(req,res)=>res.set("Cache-Control","no-store").json({mode:"disabled",events:[]}));
 const unavailable=(req,res)=>res.status(503).json({error:"Pix indisponível. Aguarde a ativação do serviço de pagamentos."});
 app.post("/api/payments/deposits",requireAuth,requireCustomer,unavailable);
 app.post("/api/payments/withdrawals",requireAuth,requireCustomer,unavailable);
 // Separate crypto routes: no wallet address, QR, quote, order, hold or credit
 // is generated until an authorized gateway adapter and reconciliation exist.
 const usdtUnavailable=(req,res)=>res.status(503).json({error:"USDT indisponível. Aguarde a ativação do gateway e das redes de transferência."});
 app.post("/api/payments/usdt/deposits",requireAuth,requireCustomer,usdtUnavailable);
 app.post("/api/payments/usdt/withdrawals",requireAuth,requireCustomer,usdtUnavailable);
}
module.exports={install,readiness};
