const assert=require("node:assert/strict"),{install}=require("../rivalry");
const handlers={},app={};for(const m of ["get","post","put"])app[m]=(p,...h)=>handlers[m+p]=h;
const cfg={season:1,names:{nokia:"Nokia",samsung:"Samsung",apple:"Apple"},threshold_cents:10000};
const users=new Map([[1,"samsung"],[2,"apple"],[3,"nokia"],[4,"nokia"]]);
const ledger=[{season:1,user_id:1,team:"samsung"},{season:1,user_id:2,team:"apple"}];
let awards=[],writes=0;
function firstEntries(season){return ledger.filter(m=>m.season===season&&!ledger.some(x=>x.user_id===m.user_id&&x.season<m.season))}
const pool={async connect(){return {...pool,release(){}}},async query(sql,v=[]){
 if(["BEGIN","COMMIT","ROLLBACK"].includes(sql))return{rows:[]};
 if(sql.startsWith("SELECT * FROM rivalry_config"))return{rows:[{...cfg}]};
 if(sql.startsWith("SELECT loyalty_team"))return {rows:[{loyalty_team:users.get(v[0])}]};
 if(sql.includes("SUM(wallet_paid_cents)"))return{rows:[{total:10000}]};
 if(sql.startsWith("SELECT m.team")){
  assert.match(sql,/NOT EXISTS.*prior\.user_id=m\.user_id.*prior\.season<m\.season/);
  const rows=firstEntries(v[0]);if(sql.includes("COUNT(*)"))return{rows:["samsung","apple"].map(team=>({team,count:rows.filter(m=>m.team===team).length}))};
  const found=rows.filter(m=>m.user_id===v[1]);return{rows:found,rowCount:found.length};
 }
 if(sql.startsWith("SELECT a.season"))return{rows:awards.filter(a=>a.user_id===v[0])};
 if(sql.startsWith("UPDATE rivalry_config SET season")){cfg.season++;return{rows:[]}}
 if(sql.startsWith("UPDATE users SET loyalty_team")){users.set(v[1],v[0]);writes++;return{rows:[]}}
 if(sql.startsWith("INSERT INTO rivalry_members")){ledger.push({season:v[0],user_id:v[1],team:v[2]});writes++;return{rows:[]}}
 if(sql.startsWith("INSERT INTO rivalry_awards"))return{rows:[]};
 if(sql.startsWith("INSERT INTO rivalry_award_members")){
  assert.match(sql,/FROM users WHERE role='customer' AND loyalty_team=\$2/);
  const recipients=[...users].filter(([,t])=>t===v[1]);awards.push(...recipients.map(([user_id,team])=>({user_id,team,season:v[0],label:"Winner"})));return{rowCount:recipients.length};
 }
 throw Error("Unexpected SQL: "+sql);
}};
install({app,pool,requireAuth:()=>{},requireAdmin:()=>{},requireCustomer:()=>{}});
async function call(method,path,id,body={}){let value,status=200;await handlers[method+path].at(-1)({session:{user:{id}},body},{json(x){value=x;return this},status(x){status=x;return this}},e=>{throw e});return{status,value}}
(async()=>{
 const me=id=>call("get","/api/rivalry/me",id);
 assert.deepEqual((await me(1)).value.score.counts,{samsung:1,apple:1});
 assert.equal((await call("post","/api/admin/rivalry/reset",99,{confirm:true,season:1})).status,200);
 // A legacy erroneous second enrollment is excluded even if the old client previously inserted it.
 ledger.push({season:2,user_id:1,team:"samsung"});
 const old=await me(1);assert.equal(old.value.enrolled,true);assert.equal(old.value.new_this_season,false);assert.deepEqual(old.value.score.counts,{samsung:0,apple:0});
 await call("post","/api/rivalry/join",1);await call("post","/api/rivalry/join",2);assert.equal(writes,0);assert.deepEqual((await me(2)).value.score.counts,{samsung:0,apple:0});
 assert.equal((await call("post","/api/rivalry/choose",1,{team:"apple"})).status,409);
 assert.equal((await me(3)).value.score,undefined);
 const fresh=await call("post","/api/rivalry/choose",3,{team:"samsung"});assert.equal(fresh.status,200);assert.equal(fresh.value.new_this_season,true);assert.deepEqual(fresh.value.score.counts,{samsung:1,apple:0});
 await call("post","/api/rivalry/join",3);assert.deepEqual((await me(1)).value.score.counts,{samsung:1,apple:0});
 const award=await call("post","/api/admin/rivalry/award",99,{season:2,team:"samsung",label:"Winner"});assert.equal(award.value.recipients,2);assert.equal((await me(1)).value.badges.length,1);assert.equal((await me(3)).value.badges.length,1);assert.equal((await me(2)).value.badges.length,0);
 await call("post","/api/admin/rivalry/reset",99,{confirm:true,season:2});assert.deepEqual((await me(3)).value.score.counts,{samsung:0,apple:0});assert.equal(users.get(3),"samsung");assert.equal((await me(3)).value.badges.length,1);
 console.log("PASS rivalry seasons: legacy members excluded from score, first entry counted, no re-enrollment, permanent teams, awards include veteran and new members");
})().catch(e=>{console.error(e);process.exit(1)});
