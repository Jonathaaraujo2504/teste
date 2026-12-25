const assert=require("node:assert/strict"),p=require("../promo");
assert.deepEqual(p.couponInput({code:"teste",min:"1,00",max:"2.00",max_uses:"3",valid_until:"2027-01-30",active:true}),["TESTE",100,200,3,"2027-01-30",true]);
assert.throws(()=>p.couponInput({code:"TESTE",min:2,max:1,max_uses:1,valid_until:"2027-01-30"}));
assert.throws(()=>p.cents("-1"));assert.throws(()=>p.cents("1.234"));
const rows=a=>({rows:a,rowCount:a.length});let balance=0,entries=[],used=false;
async function query(sql,args=[]){
 if(/^(BEGIN|COMMIT|ROLLBACK)$/.test(sql))return rows([]);
 if(sql.startsWith("INSERT INTO promo_wallets"))return rows([]);
 if(sql.startsWith("SELECT balance_cents"))return rows([{balance_cents:balance}]);
 if(sql.startsWith("UPDATE promo_wallets")){balance=args[1];return rows([])}
 if(sql.startsWith("INSERT INTO promo_entries")){entries.push(args);return rows([])}
 if(sql.startsWith("SELECT c.discount_cents"))return rows(args[0]==="LOJA"?[{discount_cents:500}]:[]);
 if(sql.startsWith("SELECT * FROM promo_coupons"))return rows(args[0]!=="TESTE"?[]:[{id:1,min_cents:100,max_cents:200,max_uses:2,active:true}]);
 if(sql.startsWith("SELECT COUNT(*) AS n,COUNT(*)"))return rows([{n:used?1:0,personal:used?1:0}]);
 if(sql.startsWith("INSERT INTO promo_redemptions")){used=true;return rows([])}
 if(sql.startsWith("SELECT id FROM users"))return rows([{id:2}]);
 if(sql.startsWith("SELECT delta_cents"))return rows(entries);
 throw Error(sql)
}
const routes={},app=Object.fromEntries(["get","post","put"].map(m=>[m,(path,...f)=>routes[m+path]=f]));const admin=()=>{},customer=()=>{},auth=()=>{};
p.install({app,pool:{query,connect:async()=>({query,release(){}})},requireAdmin:admin,requireCustomer:customer,requireAuth:auth});
assert.equal(routes["post/api/promo/redeem"][1],customer);assert.equal(routes["post/api/promo/customers/:id"][1],admin);
const call=(key,body,params={})=>new Promise((resolve,reject)=>{let code=200;const r={body,params,session:{user:{id:2}}};routes[key].at(-1)(r,{status(n){code=n;return this},json(b){resolve({code,b})}},reject)});
(async()=>{
 const discount=await call("post/api/promo/redeem",{code:"loja"});assert.equal(discount.b.discount_cents,500);assert.equal(balance,0);
 assert.equal((await call("post/api/promo/redeem",{code:"invalido"})).code,400);
 const wallet={query};assert.equal(await p.change(wallet,2,100,"adjustment","teste"),100);assert.equal(await p.change(wallet,2,-50,"purchase","teste"),50);await assert.rejects(p.change(wallet,2,-100,"purchase","teste"));assert.equal(balance,50);
 let r=await call("post/api/promo/redeem",{code:"teste"});assert.equal(r.code,200);assert.ok(r.b.amount_cents>=100&&r.b.amount_cents<=200);const after=balance;
 r=await call("post/api/promo/redeem",{code:"teste"});assert.equal(r.code,409);assert.equal(balance,after);
 r=await call("post/api/promo/customers/:id",{action:"credit",amount:"2.00",reason:"Ajuste autorizado"},{id:2});assert.equal(r.code,200);assert.equal(balance,after+200);
 console.log("PASS: promotional credit ledger, admin guard, random coupon bounds, duplicate redemption and insufficient balance");
})().catch(e=>{console.error(e);process.exitCode=1});
