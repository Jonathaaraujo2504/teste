const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const m={exports:{}};
vm.runInNewContext(fs.readFileSync(require.resolve("../store"),"utf8"),{module:m,require:n=>n==="bcryptjs"?{}:require(n),console,Buffer});
const store=m.exports,base={name:"Produto",price:"120.50",stock:"4",category_id:"1",duration_days:"30",user_limit:"1",active:true};
assert.equal(store.productInput(base).price,"120.50");assert.equal(store.productInput({...base,game_points:"3"}).points,3);assert.throws(()=>store.productInput({...base,game_points:-1}));
assert.equal(store.productInput({...base,price:"1,29"}).price,"1.29");
for(const v of ["0","-1","1.999","NaN","1e5",""])assert.throws(()=>store.productInput({...base,price:v}));
const routes=new Map(),app={};for(const method of ["get","post","put"])app[method]=(p,...h)=>routes.set(method+":"+p,h);
const calls=[],pool={async query(sql,args){calls.push([sql,args]);return {rowCount:1,rows:[{id:1,price:args?.[2]}]}}};
const auth=()=>{},admin=()=>{},customer=()=>{};store.install({app,pool,requireAuth:auth,requireAdmin:admin,requireCustomer:customer});
assert.equal(routes.get("post:/api/products")[1],admin);assert.equal(routes.get("put:/api/products/:id")[1],admin);
assert(!routes.has("post:/api/orders"));assert(!routes.has("post:/api/customers/:id/credits"));assert(!routes.has("get:/api/wallet"));
(async()=>{
 const handler=routes.get("post:/api/products").at(-1);let result;
 await handler({body:base},{status(){return this},json(v){result=v}},e=>{throw e});
 assert.equal(result.price,"120.50");assert.match(calls[0][0],/INSERT INTO products\(name,description,price,/);
 assert.equal(calls[0][1][2],"120.50");console.log("PASS: real prices, validation, admin-only setup; points per product; no automatic payment operations");
})().catch(e=>{console.error(e);process.exitCode=1});
