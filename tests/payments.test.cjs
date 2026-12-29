const assert=require("node:assert/strict"),payments=require("../payments"),wallet=require("../demo-wallet");
const routes={},app=Object.fromEntries(["get","post"].map(k=>[k,(p,...f)=>routes[k+p]=f]));
const auth=()=>{},customer=()=>{},admin=()=>{};
payments.install({app,requireAuth:auth,requireCustomer:customer});
wallet.install({app,pool:{connect(){throw Error("No database writes allowed")}},requireAuth:auth,requireCustomer:customer,requireAdmin:admin});
assert.deepEqual(payments.readiness(),{provider:null,deposit_enabled:false,withdraw_enabled:false,status:"unconfigured",usdt:{provider:"gladepay",status:"unconfigured",deposit_enabled:false,withdraw_enabled:false,networks:["TRC20","BEP20","ERC20","TON"],reference_rate:null}});
for(const p of ["/api/payments/deposits","/api/payments/withdrawals","/api/payments/usdt/deposits","/api/payments/usdt/withdrawals","/api/demo-wallet","/api/admin/demo-wallet/:id"]){
 const f=routes["post"+p];assert.equal(f[0],auth);assert.equal(f[1],p.includes("/admin/")?admin:customer);
 let code,body;f.at(-1)({body:{amount:"100",kind:"deposit"}},{status(v){code=v;return this},json(v){body=v;return this}});
 assert.ok([503,409].includes(code));assert.ok(body.error);assert.equal(body.qr_image,undefined);assert.equal(body.copy_paste,undefined);assert.equal(body.address,undefined);assert.equal(body.txid,undefined);
}
console.log("Pix: pagamentos indisponíveis por padrão, API legada bloqueada, sem código fictício nem alteração de saldo.");

const fs=require("node:fs"),vm=require("node:vm");
const ui=fs.readFileSync("public/demo-wallet-ui.js","utf8");
const ctx=vm.createContext({});vm.runInContext(ui,ctx);
const methods=vm.runInContext("paymentMethodOptions()",ctx);
for(const method of ["pix","usdt"])assert.match(methods,new RegExp('data-payment-method="'+method+'"'));
for(const kind of ["deposit","withdraw"]){
 const html=vm.runInContext('usdtPaymentMarkup('+JSON.stringify(kind)+')',ctx);
 for(const id of ["usdtAmount","usdtNetwork"])assert.match(html,new RegExp('id="'+id+'"[^>]*disabled'));
 assert.match(html,/<button type="submit" class="payment-submit" disabled>/);
 assert.match(html,/Valor de referência \(BRL\)|Valor do saque \(BRL\)/);
 assert.match(html,/cotação da GladePay/);
 assert.doesNotMatch(html,/data:image|0x[a-f0-9]{40}|T[1-9A-HJ-NP-Za-km-z]{33}/);
 if(kind==="deposit"){assert.match(html,/id="usdtAddress" readonly disabled/);assert.match(html,/id="copyUsdt" disabled/);assert.match(html,/Saldo de depósito/)}
 else {assert.match(html,/id="usdtDestination"[^>]*disabled/);assert.match(html,/Análise administrativa/);assert.match(html,/Saldo disponível/)}
}
assert.match(ui,/if\(walletMethod==="usdt"\)/);
assert.match(ui,/\/payments\/usdt\//);
assert.match(ui,/\/payments\/withdrawals/);
assert.match(ui,/\/payments\/deposits/);
console.log("PASS: Pix preserved, USDT deposit/withdraw UI separated, disabled and protected routes, no fake address or quote.");
