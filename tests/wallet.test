const assert=require("node:assert/strict"),w=require("../wallet");
const state={wallets:new Map(),entries:[],claims:[],coupons:[],redemptions:[],pix:new Map(),withdrawals:[],config:{enabled:true,timezone:"UTC",days:[{cents:100,open:"00:00",close:"23:59"}]}};
const rows=a=>({rows:a,rowCount:a.length});
async function query(q,p=[]){
 const v=state;
 if(["BEGIN","COMMIT","ROLLBACK"].includes(q)||q.includes("CREATE TABLE"))return rows([]);
 if(q.startsWith("INSERT INTO promo_wallets")){if(!v.wallets.has(p[0]))v.wallets.set(p[0],0);return rows([])}
 if(q.startsWith("SELECT balance_cents FROM promo_wallets"))return rows(v.wallets.has(p[0])?[{balance_cents:v.wallets.get(p[0])}]:[]);
 if(q.startsWith("UPDATE promo_wallets")){const b=v.wallets.get(p[0])+p[1];if(b<0)return rows([]);v.wallets.set(p[0],b);return rows([{balance_cents:b}])}
 if(q.startsWith("INSERT INTO promo_wallet_entries")){v.entries.push(p);return rows([])}
 if(q.startsWith("SELECT settings FROM promo_checkin_config"))return rows([{settings:v.config}]);
 if(q.startsWith("UPDATE promo_checkin_config")){v.config=JSON.parse(p[0]);return rows([])}
 if(q.startsWith("SELECT claim_date::text"))return rows(v.claims.filter(c=>c.user_id===p[0]).slice(-1));
 if(q.startsWith("INSERT INTO promo_checkin_claims")){const x={id:v.claims.length+1,user_id:p[0],claim_date:p[1],cycle_day:p[2],amount_cents:p[3]};v.claims.push(x);return rows([x])}
 if(q.startsWith("INSERT INTO promo_coupons")){const x={id:v.coupons.length+1,code:p[0],mode:p[1],min_cents:p[2],max_cents:p[3],max_uses:p[4],active:p[5]};v.coupons.push(x);return rows([x])}
 if(q.startsWith("SELECT * FROM promo_coupons WHERE code"))return rows(v.coupons.filter(x=>x.code===p[0]));
 if(q.startsWith("SELECT COUNT(*) AS used,COUNT(*) FILTER")){const a=v.redemptions.filter(x=>x.coupon_id===p[0]);return rows([{used:a.length,mine:a.filter(x=>x.user_id===p[1]).length}])}
 if(q.startsWith("INSERT INTO promo_coupon_redemptions")){const x={id:v.redemptions.length+1,coupon_id:p[0],user_id:p[1],amount_cents:p[2]};v.redemptions.push(x);return rows([x])}
 if(q.startsWith("INSERT INTO promo_pix_keys")){v.pix.set(p[0],{key_type:p[1],pix_key:p[2]});return rows([])}
 if(q.startsWith("SELECT key_type,pix_key FROM promo_pix_keys"))return rows(v.pix.has(p[0])?[v.pix.get(p[0])]:[]);
 if(q.startsWith("SELECT id,amount_cents,fee_cents,net_cents,status,created_at,due_at FROM promo_withdrawals WHERE user_id=$1 AND request_id"))return rows(v.withdrawals.filter(x=>x.user_id===p[0]&&x.request_id===p[1]));
 if(q.startsWith("INSERT INTO promo_withdrawals")){const x={id:String(v.withdrawals.length+1),user_id:p[0],request_id:p[1],amount_cents:p[2],fee_cents:p[3],net_cents:p[4],key_type:p[5],pix_key:p[6],status:"pending"};v.withdrawals.push(x);return rows([x])}
 if(q.startsWith("SELECT user_id FROM promo_withdrawals"))return rows(v.withdrawals.filter(x=>x.id===p[0]));
 if(q.startsWith("SELECT * FROM promo_withdrawals"))return rows(v.withdrawals.filter(x=>x.id===p[0]));
 if(q.startsWith("UPDATE promo_withdrawals SET status")){const x=v.withdrawals.find(x=>x.id===p[3]);x.status=p[0];return rows([x])}
 throw Error("Unhandled SQL: "+q)
}
const pool={query,connect:async()=>({query,release(){}})},routes=new Map(),app={};
for(const method of ["get","post","put","patch"])app[method]=(path,...handlers)=>routes.set(method+":"+path,handlers);
const requireAuth=(req,res,next)=>req.session.user?next():res.status(401).json({});
const requireAdmin=(req,res,next)=>req.session.user.role==="admin"?next():res.status(403).json({});
const requireCustomer=(req,res,next)=>req.session.user.role==="customer"?next():res.status(403).json({});
w.install({app,pool,requireAuth,requireAdmin,requireCustomer});
const a={id:1,role:"admin"},c={id:2,role:"customer"},c2={id:3,role:"customer"};
function call(method,path,user,body={},params={}){
 return new Promise((resolve,reject)=>{let code=200,i=0;const req={session:{user},body,params};const res={status(n){code=n;return this},json(body){resolve({code,body})}};const list=routes.get(method+":"+path);const next=e=>{if(e)return reject(e);Promise.resolve(list[i++](req,res,next)).catch(reject)};next()})
}
(async()=>{
 assert.equal((await call("post","/api/checkin/claim",c)).body.amount_cents,100);
 assert.equal((await call("post","/api/checkin/claim",c)).code,409);
 assert.equal((await call("post","/api/admin/coupons",c,{code:"FAKE"})).code,403);
 assert.equal((await call("post","/api/admin/coupons",a,{code:"FIXED",mode:"fixed",min:"1.50",active:true,max_uses:1})).code,201);
 assert.equal((await call("post","/api/coupons/redeem",c,{code:"fixed"})).body.amount_cents,150);
 assert.equal((await call("post","/api/coupons/redeem",c,{code:"fixed"})).code,409);
 assert.equal((await call("post","/api/coupons/redeem",c2,{code:"fixed"})).code,409);
 await call("post","/api/admin/coupons",a,{code:"VARIABLE",mode:"random",min:"1",max:"2",active:true,max_uses:2});
 const v=(await call("post","/api/coupons/redeem",c2,{code:"VARIABLE"})).body.amount_cents;
 assert(v>=100&&v<=200);
 await call("put","/api/wallet/pix",c,{type:"email",key:"example@example.com"});
 const body={amount:"2.00",request_id:"12345678-1234-1234-1234-123456789012"};
 const r=await call("post","/api/wallet/withdrawals",c,body);assert.equal(r.body.fee_cents,20);assert.equal(r.body.net_cents,180);assert.equal(state.wallets.get(2),50);
 assert.equal((await call("post","/api/wallet/withdrawals",c,body)).body.id,r.body.id);assert.equal(state.wallets.get(2),50);
 assert.equal((await call("patch","/api/admin/withdrawals/:id",c,{status:"cancelled"},{id:r.body.id})).code,403);
 assert.equal((await call("patch","/api/admin/withdrawals/:id",a,{status:"cancelled"},{id:r.body.id})).code,200);assert.equal(state.wallets.get(2),250);
 assert.equal((await call("patch","/api/admin/withdrawals/:id",a,{status:"cancelled"},{id:r.body.id})).code,409);assert.equal(state.wallets.get(2),250);
 const r2=await call("post","/api/wallet/withdrawals",c,{...body,request_id:"12345678-1234-1234-1234-123456789013"});
 assert.equal((await call("patch","/api/admin/withdrawals/:id",a,{status:"paid",note:"PIX-TEST"},{id:r2.body.id})).code,200);assert.equal(state.wallets.get(2),50);
 console.log("PASS: check-in duplicate, coupon limit, random credit, role guard, withdrawal fee, idempotency, exact refund, paid resolution (mock DB)");
})().catch(err=>{console.error(err);process.exitCode=1});
