const assert=require("node:assert/strict"),p=require("../promo"),fs=require("node:fs");
const result=rows=>({rows,rowCount:rows.length});
function database(tables){
 let completed=false,released=0,queries=[];
 const c={release(){released++},async query(sql,args=[]){
  queries.push({sql,args});
  if(sql.startsWith("SELECT name FROM store_credit_migrations"))return result(completed?[{name:"legacy-coupons-v1"}]:[]);
  if(sql.startsWith("SELECT to_regclass"))return result([tables]);
  if(sql.startsWith("INSERT INTO store_credit_migrations"))completed=true;
  return result([]);
 }};
 return {pool:{connect:async()=>c},queries,released:()=>released};
}
(async()=>{
 // Older database: promo_coupons has no valid_until. Migration must not
 // reference that identifier as a column of the old table.
 const old=database({coupons:true,previous:true,historical:true});
 await p.init(old.pool);
 const migration=old.queries.find(x=>x.sql.includes("INSERT INTO store_credit_coupons(code"));
 assert.ok(migration);
 assert.match(migration.sql,/to_jsonb\(c\)->>'valid_until'/);
 assert.doesNotMatch(migration.sql,/c\.valid_until\b/);
 assert.match(migration.sql,/c\.active IS TRUE AND NULLIF\(to_jsonb\(c\)->>'valid_until',''\) IS NOT NULL/);
 const usage=old.queries.filter(x=>x.sql.includes("INSERT INTO store_credit_redemptions"));
 assert.equal(usage.length,2);
 assert.match(usage[0].sql,/FROM promo_redemptions d/);assert.match(usage[1].sql,/FROM promo_coupon_redemptions d/);
 assert.deepEqual(usage.map(x=>x.args[0]),["previous","historical"]);
 for(const query of usage)assert.match(query.sql,/ON CONFLICT\(coupon_id,user_id\) DO NOTHING/);
 assert.ok(old.queries.every(x=>!/(UPDATE|DELETE FROM|DROP TABLE)\s+(promo_coupons|promo_wallets|promo_redemptions|promo_coupon_redemptions)\b/i.test(x.sql)));
 assert.equal(old.queries[0].sql,"BEGIN");assert.equal(old.queries.at(-1).sql,"COMMIT");assert.equal(old.released(),1);
 old.queries.length=0;await p.init(old.pool);
 assert.ok(!old.queries.some(x=>x.sql.includes("INSERT INTO store_credit_coupons(code")));
 assert.equal(old.released(),2);
 const fresh=database({coupons:false,previous:false,historical:false});await p.init(fresh.pool);
 assert.ok(!fresh.queries.some(x=>x.sql.includes("FROM promo_coupons c")));
 assert.ok(fresh.queries.some(x=>x.sql.includes("CREATE TABLE IF NOT EXISTS store_credit_coupons")));
 const source=fs.readFileSync("promo.js","utf8").split("function install(")[1];
 assert.doesNotMatch(source,/\bFROM promo_coupons\b/);
 assert.match(source,/FROM store_credit_coupons WHERE code=\$1 AND active AND valid_until>=/);
 assert.doesNotMatch(source,/FROM retail_coupons c/);
 console.log("PASS: missing legacy expiry compatibility, idempotent additive migration, prior uses copied without wallet credits, fresh database");
})().catch(err=>{console.error(err);process.exitCode=1});
