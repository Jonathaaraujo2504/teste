const assert=require("node:assert/strict"),g=require("../loyalty"),fs=require("fs");
const b={active:true,cost:"1",prizes:Array.from({length:8},(_,i)=>({type:i===0?"credit":i===1?"points":"none",value:i===0?"1.50":i===1?"8":"0",chance:i===0?"12.50":i===1?"87.50":"0"}))};
const config=g.parseConfig(b);assert.equal(config.prizes[0].value,150);assert.equal(config.prizes[0].weight,1250);
assert.equal(g.choose(config.prizes,0).slot,1);assert.equal(g.choose(config.prizes,1249).slot,1);assert.equal(g.choose(config.prizes,1250).slot,2);assert.equal(g.choose(config.prizes,9999).slot,2);
assert.throws(()=>g.parseConfig({...b,prizes:b.prizes.map(x=>({...x,chance:"1"}))}));assert.throws(()=>g.parseConfig({...b,cost:"0"}));
let points=0,steps=[],paidOrders=new Set(),play=null;
const rows=a=>({rows:a,rowCount:a.length});
async function query(sql,args=[]){
 if(/^(BEGIN|COMMIT|ROLLBACK)$/.test(sql))return rows([]);
 if(sql.startsWith("INSERT INTO loyalty_wallets"))return rows([]);
 if(sql.startsWith("SELECT points FROM loyalty_wallets"))return rows([{points}]);
 if(sql.startsWith("INSERT INTO loyalty_entries")){if(args[3]&&paidOrders.has(args[3]))return rows([]);if(args[3])paidOrders.add(args[3]);steps.push(args);return rows([{id:1}])}
 if(sql.startsWith("UPDATE loyalty_wallets")){points=args[1];return rows([])}
 if(sql.startsWith("SELECT id FROM users"))return rows([{id:2}]);
 if(sql.startsWith("SELECT p.*,c.code FROM loyalty_plays"))return rows(play?[play]:[]);
 if(sql.startsWith("SELECT active,cost,prizes"))return rows([{active:true,cost:1,revision:1,prizes:config.prizes.map((p,i)=>({...p,type:"none",value:0,weight:i===0?10000:0}))}]);
 if(sql.startsWith("INSERT INTO loyalty_plays")){play={id:1,slot:args[2],prize_type:args[3],prize_value:args[4]};return rows([play])}
 throw Error(sql)
}
const routes={},app=Object.fromEntries(["get","post","put"].map(m=>[m,(path,...f)=>routes[m+path]=f]));const admin=()=>{},customer=()=>{},auth=()=>{};
g.install({app,pool:{query,connect:async()=>({query,release(){}})},requireAdmin:admin,requireCustomer:customer,requireAuth:auth});
assert.equal(routes["post/api/game/customers/:id/points"][1],admin);assert.equal(routes["post/api/game/play"][1],customer);assert.equal(routes["put/api/game/config"][1],admin);
const call=(key,body,params={})=>new Promise((resolve,reject)=>{let code=200;routes[key].at(-1)({body,params,session:{user:{id:2}}},{status(n){code=n;return this},json(b){resolve({code,b})}},reject)});
(async()=>{
 await g.award({query},{id:4,user_id:2,game_points:3});assert.equal(points,3);
 await g.award({query},{id:4,user_id:2,game_points:3});assert.equal(points,3);
 const request_id="12345678-1234-1234-1234-123456789012";let r=await call("post/api/game/play",{request_id,revision:1});assert.equal(r.code,200);assert.equal(r.b.points,2);assert.equal(r.b.play.slot,1);
 r=await call("post/api/game/play",{request_id,revision:1});assert.equal(r.b.points,2);
 r=await call("post/api/game/customers/:id/points",{action:"credit",amount:"7",reason:"Ajuste autorizado"},{id:2});assert.equal(r.code,200);assert.equal(points,9);
 r=await call("post/api/game/customers/:id/points",{action:"debit",amount:"10",reason:"Ajuste autorizado"},{id:2});assert.equal(r.code,409);assert.equal(points,9);
 const server=fs.readFileSync("server.js","utf8");assert.match(server,/requireAdmin,requireOwner/);assert.match(server,/auth_version=auth_version\+1/);assert.match(server,/req\.session\.user\.preview&&req\.method/);assert.doesNotMatch(server,/UPDATE users SET role='customer' WHERE role='admin'/);
 console.log("PASS: points awarded once after payment, exact probabilities, repeat request does not charge, admin/customer guards, protected role changes");
})().catch(e=>{console.error(e);process.exitCode=1});
