// Payment gateway boundary. No provider is connected yet.
// Keep every money-moving route fail-closed until a real adapter is installed,
// verified webhooks and reconciliation are implemented and balances are reconciled.
const readiness=()=>({provider:null,deposit_enabled:false,withdraw_enabled:false,status:"unconfigured"});
function install({app,requireAuth,requireCustomer}){
 app.get("/api/payments/status",requireAuth,requireCustomer,(req,res)=>res.set("Cache-Control","no-store").json(readiness()));
 const unavailable=(req,res)=>res.status(503).json({error:"Pix indisponível. Aguarde a ativação do serviço de pagamentos."});
 app.post("/api/payments/deposits",requireAuth,requireCustomer,unavailable);
 app.post("/api/payments/withdrawals",requireAuth,requireCustomer,unavailable);
}
module.exports={install,readiness};
