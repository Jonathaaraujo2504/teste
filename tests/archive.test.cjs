const assert=require("node:assert/strict");const archive=require("../archive");
let exists=true,storedBalance="1529",calls=[];
const db={release(){},async query(sql,args=[]){
 calls.push({sql,args});
 assert(/^(SELECT|BEGIN|COMMIT|ROLLBACK)\b/i.test(sql),"historical access must never write");
 if(/^(BEGIN|COMMIT|ROLLBACK)/.test(sql))return {rows:[]};
 if(sql.includes("to_regclass"))return {rows:[{wallets:exists,entries:exists,checkin:exists,coupons:exists,redemptions:exists,withdrawals:exists,orders:true,items:true,commissions:exists}]};
 if(sql.startsWith("SELECT balance_cents")){assert.equal(args[0],42);return {rows:[{balance_cents:storedBalance}]};}
 if(sql.includes("FROM promo_coupons c ORDER BY"))return {rows:[{code:"OLD",uses:"2"}]};
 if(sql.startsWith("SELECT u.id"))return {rows:[{id:42,legacy_balance_cents:exists?storedBalance:null}]};
 if(sql.includes("FROM users WHERE id="))return {rowCount:1,rows:[{id:42,name:"Test"}]};
 assert.equal(args[0],42,"every customer detail query is scoped to the user ID");
 return {rows:[]};
}};
const pool={connect:async()=>db,query:db.query.bind(db)};
(async()=>{
 let d=await archive.customerArchive(pool,42);assert.equal(d.legacy_balance_cents,"1529");
 assert(calls.some(c=>c.sql.includes("READ ONLY")));
 storedBalance="0";d=await archive.customerArchive(pool,42);assert.equal(d.legacy_balance_cents,"0");
 exists=false;calls=[];d=await archive.customerArchive(pool,42);assert.equal(d.legacy_balance_cents,null);
 assert(!calls.some(c=>c.sql.startsWith("SELECT balance_cents")));
 assert.equal((await archive.balanceOverview(pool)).customers[0].legacy_balance_cents,null);
 const routes=[];const auth=()=>{},customer=()=>{},admin=()=>{};archive.install({app:{get:(...x)=>routes.push(x)},pool,requireAuth:auth,requireAdmin:admin,requireCustomer:customer});
 assert.equal(routes.length,4);assert.equal(routes[0][2],customer);assert.equal(routes[1][2],admin);assert.equal(routes[2][2],admin);assert.equal(routes[3][2],admin);
 exists=true;const coupons=await archive.adminSection(pool,"coupons");assert.equal(coupons.rows[0].uses,"2");assert.equal(await archive.adminSection(pool,"constructor"),null);
 exists=false;assert.equal((await archive.adminSection(pool,"withdrawals")).available,false);
 console.log("PASS: archive queries are read-only, scoped, distinguish zero from missing tables, protected by role (mock DB)");
})().catch(err=>{console.error(err);process.exitCode=1});
