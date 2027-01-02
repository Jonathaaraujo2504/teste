const assert=require("node:assert/strict"),team=require("../team-referrals");
assert.deepEqual(team.parseRates({rates:[5,"3.25","1"]}),[500,325,100]);
for(const rates of [[5,3],[-1,3,1],[101,3,1],[5,NaN,1],[5,3,1.123]])assert.throws(()=>team.parseRates({rates}));
assert.equal(team.amount(12000,500),600);
assert.equal(team.amount(12000,300),360);
assert.equal(team.amount(12000,100),120);
const ledger=new Map(),rows=rows=>({rows,rowCount:rows.length});
let rates=[500,300,100];
const db={async query(sql,args=[]){
 if(sql.startsWith("SELECT COALESCE(SUM(wallet_paid_cents)"))return rows([{total:0}]);
 if(sql.startsWith("SELECT u.id,COALESCE"))return rows([]);
 if(sql.startsWith("SELECT * FROM vip_levels"))return rows([]);
 if(sql.startsWith("WITH RECURSIVE parents")){assert.match(sql,/a.level<3/);assert.match(sql,/NOT p.id=ANY/);return rows([{id:9,level:1},{id:8,level:2},{id:7,level:3}])}
 if(sql.startsWith("SELECT rates"))return rows([{rates}]);
 if(sql.startsWith("INSERT INTO team_referral_simulations")){assert.match(sql,/ON CONFLICT/);const key=[args[0],args[3],args[4],args[5]].join(":");if(!ledger.has(key))ledger.set(key,args);return rows([])}
 throw Error("Unexpected SQL "+sql);
}};
(async()=>{
 const event={memberId:10,orderId:1,kind:"purchase",base:12000};
 await team.record(db,event);await team.record(db,event);assert.equal(ledger.size,3);assert.deepEqual([...ledger.values()].map(x=>x[8]),[600,360,120]);
 await team.record(db,{...event,kind:"claim",day:1,base:350});assert.deepEqual([...ledger.values()].slice(3).map(x=>x[8]),[18,11,4]);
 rates=[200,100,0];await team.record(db,{...event,kind:"claim",day:2,base:350});assert.deepEqual([...ledger.values()].slice(6).map(x=>x[8]),[7,4,0]);assert.equal([...ledger.values()][0][8],600);
 const routes={},app={get:(p,...h)=>routes[p]=h,put:(p,...h)=>routes["PUT "+p]=h};
 const a=()=>{},b=()=>{},c=()=>{};team.install({app,pool:db,requireAuth:a,requireAdmin:b,requireCustomer:c});
 assert.equal(routes["/api/team-referrals"][1],c);assert.equal(routes["PUT /api/admin/team-referrals"][1],b);
 console.log("PASS: team levels, rates, purchase/claim rounding, idempotency, future-only settings and role guards; no wallet credits");
})().catch(e=>{console.error(e);process.exitCode=1});
