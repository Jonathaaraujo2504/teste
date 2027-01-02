const assert=require("node:assert/strict"),vip=require("../vip");
const rows=Array.from({length:7},(_,i)=>({level:i+1,enabled:true,own_cents:(i+1)*10000,referrals:i+1,ref_spend_cents:10000,checkin_cents:(i+1)*100,weekly_cents:i>=4?1000:0,monthly_cents:i>=5?2000:0,early_access:true}));
assert.equal(vip.validateLevels(rows).length,7);
assert.throws(()=>vip.validateLevels(rows.map((r,i)=>i===1?{...r,own_cents:0}:r)));
assert.throws(()=>vip.validateLevels(rows.map((r,i)=>i===0?{...r,weekly_cents:1}:r)));
const fake={query:async(sql)=>({rows:sql.startsWith("SELECT COALESCE")?[{total:50000}]:sql.startsWith("SELECT u.id")?Array.from({length:5},(_,i)=>({id:i+5,total:10000})):rows})};
(async()=>{const p=await vip.progress(fake,1);assert.equal(p.level,5);assert.equal(p.levels[6].qualified,5);assert.equal((await vip.effectiveCheckin(fake,1,100)).reward_cents,500);assert.equal((await vip.effectiveCheckin(fake,1,700)).reward_cents,500);assert.equal(vip.isEarlyAllowed({vip_early_level:6,vip_public_at:"2099-01-01"},p),false);assert.equal(vip.isEarlyAllowed({vip_early_level:5,vip_public_at:"2099-01-01"},p),true);assert.equal(vip.isEarlyAllowed({vip_early_level:7,vip_public_at:"2020-01-01"},p),true);console.log("PASS VIP requirements, exact per-level check-in, bonus tiers and early access")})().catch(e=>{console.error(e);process.exit(1)});
