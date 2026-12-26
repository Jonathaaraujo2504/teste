const assert=require("node:assert/strict"),payments=require("../payments"),wallet=require("../demo-wallet");
const routes={},app=Object.fromEntries(["get","post"].map(k=>[k,(p,...f)=>routes[k+p]=f]));
const auth=()=>{},customer=()=>{},admin=()=>{};
payments.install({app,requireAuth:auth,requireCustomer:customer});
wallet.install({app,pool:{connect(){throw Error("No database writes allowed")}},requireAuth:auth,requireCustomer:customer,requireAdmin:admin});
assert.deepEqual(payments.readiness(),{provider:null,deposit_enabled:false,withdraw_enabled:false,status:"unconfigured"});
for(const p of ["/api/payments/deposits","/api/payments/withdrawals","/api/demo-wallet","/api/admin/demo-wallet/:id"]){
 const f=routes["post"+p];assert.equal(f[0],auth);assert.equal(f[1],p.includes("/admin/")?admin:customer);
 let code,body;f.at(-1)({body:{amount:"100",kind:"deposit"}},{status(v){code=v;return this},json(v){body=v;return this}});
 assert.ok([503,409].includes(code));assert.ok(body.error);assert.equal(body.qr_image,undefined);assert.equal(body.copy_paste,undefined);
}
console.log("Pix: pagamentos indisponíveis por padrão, API legada bloqueada, sem código fictício nem alteração de saldo.");
