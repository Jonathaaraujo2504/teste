const assert=require("node:assert/strict"),m=require("../mines");
assert.equal(m.probability(3,1),.88);assert.equal(m.payout(500,3,1,9500),539);
for(let n=1;n<=10;n++){const cells=m.mineLayout(n);assert.equal(new Set(cells).size,n);assert.ok(cells.every(x=>x>=0&&x<25))}
assert.throws(()=>m.parseConfig({mines:25,max_reveals:8,return_percent:95,min:"1",max:"100"}));
assert.deepEqual(m.parseConfig({active:true,mines:3,max_reveals:8,return_percent:95,min:"1",max:"100"}),{active:true,mines:3,max_reveals:8,return_bps:9500,min_cents:100,max_cents:10000});
const routes={},app=Object.fromEntries(["get","post","put"].map(k=>[k,(p,...f)=>routes[k+p]=f]));const auth=()=>{},admin=()=>{},customer=()=>{};let balance=10000,rounds=[];
const rows=a=>({rows:a,rowCount:a.length}),conf={active:true,mines:3,max_reveals:8,return_bps:9500,min_cents:100,max_cents:10000,revision:1};
async function query(sql,args=[]){
 if(/^(BEGIN|COMMIT|ROLLBACK)$/.test(sql))return rows([]);
 if(sql.startsWith("SELECT id FROM users"))return rows([{id:args[0]}]);
 if(sql.includes("AS balance,")&&sql.includes("unified_wallet_entries"))return rows([{balance,purchase_balance:99900}]);
 if(sql.startsWith("SELECT active,mines"))return rows([conf]);
 if(sql.startsWith("SELECT * FROM mines_rounds WHERE user_id=$1 AND request_id"))return rows(rounds.filter(r=>r.user_id===args[0]&&r.request_id===args[1]));
 if(sql.startsWith("SELECT id FROM mines_rounds"))return rows(rounds.filter(r=>r.user_id===args[0]&&r.status==="active"));
 if(sql.startsWith("INSERT INTO unified_wallet_entries")){balance+=args[1];return rows([])}
 if(sql.startsWith("INSERT INTO mines_rounds")){const r={id:args[0],user_id:args[1],request_id:args[2],stake_cents:args[3],mines:args[4],max_reveals:args[5],return_bps:args[6],mine_cells:args[8],revealed:[],status:"active",payout_cents:0};rounds.push(r);return rows([r])}
 if(sql.startsWith("SELECT * FROM mines_rounds WHERE id="))return rows(rounds.filter(r=>r.id===args[0]&&r.user_id===args[1]));
 if(sql.startsWith("UPDATE mines_rounds SET revealed=$1,status=")){const r=rounds.find(r=>r.id===args[3]);Object.assign(r,{revealed:args[0],status:args[1],payout_cents:args[2]});return rows([r])}
 if(sql.startsWith("UPDATE mines_rounds SET revealed=")){const r=rounds.find(r=>r.id===args[1]);r.revealed=args[0];return rows([r])}
 throw Error(sql)
}
m.install({app,pool:{query,connect:async()=>({query,release(){}})},requireAuth:auth,requireAdmin:admin,requireCustomer:customer});
assert.equal(routes["put/api/mines/config"][1],admin);assert.equal(routes["post/api/mines/start"][1],customer);
const call=(key,body,params={},uid=2)=>new Promise((resolve,reject)=>{let code=200;routes[key].at(-1)({body,params,session:{user:{id:uid}}},{status(n){code=n;return this},json(b){resolve({code,b})}},reject)});
(async()=>{
 const start={stake:"5.00",revision:1,request_id:"12345678-1234-1234-1234-123456789012"};
 let r=await call("post/api/mines/start",start);assert.equal(r.code,201);assert.equal(balance,9500);assert.equal(r.b.round.mine_cells,undefined);const id=r.b.round.id;
 r=await call("post/api/mines/start",start);assert.equal(r.b.round.id,id);assert.equal(balance,9500);
 r=await call("post/api/mines/:id/cashout",{},{id});assert.equal(r.code,400);
 const safe=Array.from({length:25},(_,i)=>i).find(i=>!rounds[0].mine_cells.includes(i));
 r=await call("post/api/mines/:id/reveal",{cell:safe},{id},3);assert.equal(r.code,404);
 r=await call("post/api/mines/:id/reveal",{cell:safe},{id});assert.equal(r.b.round.safe_count,1);assert.equal(r.b.round.mine_cells,undefined);assert.equal(r.b.round.potential_cents,539);
 r=await call("post/api/mines/:id/reveal",{cell:safe},{id});assert.equal(r.b.round.safe_count,1);
 r=await call("post/api/mines/:id/cashout",{},{id});assert.equal(r.b.round.status,"cashed");assert.equal(balance,10039);assert.equal(r.b.round.mine_cells.length,3);
 r=await call("post/api/mines/:id/cashout",{},{id});assert.equal(balance,10039);
 r=await call("post/api/mines/start",{...start,request_id:"12345678-1234-1234-1234-123456789013"});assert.equal(balance,9539);
 r=await call("post/api/mines/:id/reveal",{cell:rounds[1].mine_cells[0]},{id:r.b.round.id});assert.equal(r.b.round.status,"lost");assert.equal(r.b.round.payout_cents,0);assert.equal(balance,9539);
 console.log("PASS: fixed random mines, hidden board, exact probability, wallet stake, user scope, idempotent reveal and payout, loss, admin guard")
})().catch(e=>{console.error(e);process.exitCode=1});
