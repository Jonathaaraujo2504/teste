const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const m={exports:{}};
vm.runInNewContext(fs.readFileSync(require.resolve("../store"),"utf8"),{module:m,require:n=>n==="bcryptjs"?{hash:async p=>"hash:"+p,compare:async(p,h)=>h==="hash:"+p}:require(n),console,Buffer});
const store=m.exports;
assert.equal(store.productInput({name:"Example",credit_price:"30",stock:"4",category_id:"1",duration_days:"30",user_limit:"1",active:true}).duration,30);
assert.throws(()=>store.productInput({name:"bad",credit_price:"-1"}));
const state={wallet:new Map([[2,100],[3,0]]),orders:[],entries:[],product:{id:5,name:"Acesso",stock:8,credit_price:30,duration_days:30,user_limit:1,shop_category_id:1,active_limit:1,category_name:"Serviços",category_active:true}};
const rows=r=>({rows:r,rowCount:r.length});
async function query(q,p=[]){
 const v=state;
 if(["BEGIN","COMMIT","ROLLBACK"].includes(q))return rows([]);
 if(q.startsWith("INSERT INTO shop_credit_wallets")){if(!v.wallet.has(p[0]))v.wallet.set(p[0],0);return rows([])}
 if(q.startsWith("SELECT balance FROM shop_credit_wallets"))return rows([{balance:v.wallet.get(p[0])}]);
 if(q.startsWith("SELECT * FROM shop_orders WHERE user_id="))return rows(v.orders.filter(o=>o.user_id===p[0]&&o.request_id===p[1]));
 if(q.startsWith("SELECT p.*,c.name category_name"))return rows(p[0]===v.product.id?[v.product]:[]);
 if(q.startsWith("SELECT COUNT(*) FILTER")){const list=v.orders.filter(o=>o.user_id===p[0]&&!o.ended);return rows([{product_count:list.filter(o=>o.product_id===p[1]).length,category_count:list.filter(o=>o.category_id===p[2]).length}])}
 if(q.startsWith("INSERT INTO shop_orders")){const o={id:v.orders.length+1,user_id:p[0],product_id:p[1],category_id:p[3],credit_price:p[5],request_id:p[7],duration_days:p[6]};v.orders.push(o);return rows([o])}
 if(q.startsWith("UPDATE shop_credit_wallets")){const b=v.wallet.get(p[0])+p[1];if(b<0)return rows([]);v.wallet.set(p[0],b);return rows([{balance:b}])}
 if(q.startsWith("INSERT INTO shop_credit_entries")){v.entries.push(p);return rows([])}
 if(q.startsWith("UPDATE products SET stock=stock-1")){v.product.stock--;return rows([])}
 throw Error(q)
}
const app={},routes=new Map();for(const method of ["get","post","put"])app[method]=(p,...h)=>routes.set(method+":"+p,h);
const auth=(q,r,n)=>q.session.user?n():r.status(401).json({});
const admin=(q,r,n)=>q.session.user.role==="admin"?n():r.status(403).json({});
const customer=(q,r,n)=>q.session.user.role==="customer"?n():r.status(403).json({});
store.install({app,pool:{query,connect:async()=>({query,release(){}})},requireAuth:auth,requireAdmin:admin,requireCustomer:customer,adminEmail:"admin@example.com"});
const call=(method,path,user,body={},params={})=>new Promise((resolve,reject)=>{let code=200,i=0;const req={session:{user},body,params};const res={status(c){code=c;return this},json(b){resolve({code,body:b})}};const list=routes.get(method+":"+path);const next=e=>{if(e)return reject(e);Promise.resolve(list[i++](req,res,next)).catch(reject)};next()});
(async()=>{
 const customer={id:2,role:"customer"},other={id:3,role:"customer"},administrator={id:1,role:"admin"};
 const body={product_id:5,request_id:"12345678-1234-1234-1234-123456789012"};
 assert.equal((await call("post","/api/orders",customer,body)).code,201); 
 assert.equal(state.wallet.get(2),70);assert.equal(state.product.stock,7);assert.equal(state.entries.length,1);
 assert.equal((await call("post","/api/orders",customer,body)).code,201);assert.equal(state.entries.length,1);
 const body2={...body,request_id:"12345678-1234-1234-1234-123456789013"};
 assert.equal((await call("post","/api/orders",customer,body2)).code,409);assert.equal(state.wallet.get(2),70);
 assert.equal((await call("post","/api/orders",other,body)).code,409);
 state.orders[0].ended=true;assert.equal((await call("post","/api/orders",customer,body2)).code,201);assert.equal(state.wallet.get(2),40);
 assert.equal((await call("post","/api/categories",customer,{})).code,403);
 assert.equal((await call("post","/api/orders",administrator,body)).code,403);
 assert(![...routes.keys()].some(k=>/withdrawal|commission|payout|redeem/.test(k)));
 console.log("PASS: debit, stock, idempotency, active limit, insufficient credit, expiration, role isolation, no payout routes (mock DB)");
})().catch(e=>{console.error(e);process.exitCode=1});
