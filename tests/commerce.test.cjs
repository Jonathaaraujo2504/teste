const assert=require("node:assert/strict"),c=require("../commerce");
assert.equal(c.cents("1,29"),129);assert.equal(c.cents("122.00"),12200);assert.throws(()=>c.cents("-1"));assert.throws(()=>c.cents("0.001"));assert.throws(()=>c.checkedDiscount(100,100));
assert.deepEqual(c.couponInput({code:"abc-1",discount:"1.50",max_uses:"2",valid_until:"2027-01-30",active:true}),["ABC-1",150,2,"2027-01-30",true]);
assert.throws(()=>c.couponInput({code:"bad",discount:"0",max_uses:1,valid_until:"2027-01-30"}));
const routes=new Map(),app={};for(const m of ["get","post","put"])app[m]=(path,...h)=>routes.set(m+":"+path,h);
const auth=()=>{},admin=()=>{},customer=()=>{};let rewardBalance=20000,purchaseBalance=20000;let resultOrder=null,stock=4,loyaltyPoints=0,claims=0,previousNote=null,eligible=0,claimed=0,transactionSnapshot=null,failInsert=false;
const rows=r=>({rows:r,rowCount:r.length});
async function query(sql,args=[]){
 if(sql==="BEGIN"){transactionSnapshot={rewardBalance,purchaseBalance,resultOrder,stock,loyaltyPoints};return rows([])}
 if(sql==="COMMIT"){transactionSnapshot=null;return rows([])}
 if(sql==="ROLLBACK"){if(transactionSnapshot){({rewardBalance,purchaseBalance,resultOrder,stock,loyaltyPoints}=transactionSnapshot);transactionSnapshot=null}return rows([])}
 if(sql.startsWith("SELECT id FROM users WHERE")||sql.startsWith("SELECT id,loyalty_team FROM users WHERE"))return rows([{id:2,loyalty_team:"nokia"}]);
 if(sql.startsWith("SELECT * FROM retail_orders WHERE user_id="))return rows(resultOrder&&resultOrder.request_id===args[1]?[resultOrder]:[]);
 if(sql.startsWith("UPDATE retail_orders o SET claimed_days=")){
  assert.match(sql,/o.user_id=\$2/);assert.match(sql,/v.eligible_days>o.claimed_days/);
  if(args[0]!==1||args[1]!==2||eligible<=claimed)return rows([]);
  const days=eligible-claimed;claimed=eligible;return rows([{days,daily_cents:350}]);
 }
 if(sql.startsWith("SELECT p.*"))return rows([{id:3,name:"Produto",price:"122.00",stock,active:true,shop_category_id:null,duration_days:30,user_limit:1,daily_cents:350,game_points:3}]);
 if(sql.startsWith("SELECT COUNT(*) FILTER"))return rows([{products:0,categories:0}]);
 if(sql.startsWith("SELECT * FROM loyalty_coupons"))return rows([]);
 if(sql.startsWith("SELECT * FROM retail_percent_coupons"))return rows(args[0]==="SAVE10"?[{id:9,code:"SAVE10",max_uses:1,discount_bps:1000}]:[]);
 if(sql.startsWith("SELECT COUNT(*) AS uses"))return rows([{uses:resultOrder?.percent_coupon_id?1:0,own:resultOrder?.percent_coupon_id?1:0}]);
 if(sql.startsWith("SELECT * FROM retail_coupons"))return rows([{id:6,max_uses:1,discount_cents:129}]);
 if(sql.startsWith("SELECT COUNT(*) AS n,COUNT(*)"))return rows([{n:resultOrder?1:0,personal:0}]);
 if(sql.includes("INSERT INTO retail_orders")){assert.match(sql,/'paid',NOW\(\)/);
  // PostgreSQL 42P08: both usages of duration parameter must be explicit integers.
  assert.match(sql,/VALUES\(\$1,\$2,\$3,\$4,\$5,\$6::integer,/);
  assert.match(sql,/NOW\(\)\+\(\$6::integer \* INTERVAL '24 hours'\)/);
  if(failInsert)throw Object.assign(new Error("simulated SQL failure"),{code:"42P08"});
  resultOrder={id:1,user_id:args[0],product_id:args[1],price_cents:args[6],total_cents:args[11],wallet_paid_cents:args[11],discount_cents:args[10],vip_coupon_level:args[12],percent_coupon_id:args[13],percent_coupon_code:args[14],status:"paid",request_id:args[7],game_points:args[8],daily_cents:args[9]};return rows([resultOrder])}
 if(sql.startsWith("INSERT INTO loyalty_wallets"))return rows([]);
 if(sql.startsWith("SELECT points FROM loyalty_wallets"))return rows([{points:loyaltyPoints}]);
 if(sql.startsWith("INSERT INTO loyalty_entries"))return rows([{id:1}]);
 if(sql.startsWith("UPDATE loyalty_wallets")){loyaltyPoints=args[1];return rows([])}
 if(sql.startsWith("SELECT * FROM retail_orders WHERE id="))return rows(resultOrder?[resultOrder]:[]);
 if(sql.startsWith("UPDATE products SET stock=stock-1")){stock--;return rows([{id:3}])}
 if(sql.startsWith("UPDATE retail_orders SET status='paid'")){resultOrder.status="paid";return rows([resultOrder])}
 if(sql.includes("AS balance,")&&sql.includes("unified_wallet_entries"))return rows([{balance:rewardBalance,purchase_balance:purchaseBalance}]);
 if(sql.startsWith("INSERT INTO purchase_wallet_entries")){purchaseBalance+=args[1];return rows([])}
 if(sql.startsWith("INSERT INTO unified_wallet_entries")){rewardBalance+=args[1];return rows([])}
 if(sql.startsWith("UPDATE promo_wallets")){rewardBalance=args[1];return rows([])}
 if(sql.startsWith("SELECT id FROM retail_checkin_config"))return rows([{id:1}]);
 if(sql.startsWith("SELECT active,start_date"))return rows([{active:true,reward_cents:50,cycle_day:1,days:7,now_time:"12:00",opens:"00:00",closes:"23:59",today:"2026-12-25"}]);
 if(sql.startsWith("INSERT INTO retail_claim_audit")){assert.equal(args[2],args[3]*350);return rows([])}
 if(sql.startsWith("INSERT INTO retail_checkins"))return rows(claims++?[]:[{id:1}]);
 if(sql.startsWith("SELECT id,total_cents FROM retail_orders"))return rows(resultOrder&&resultOrder.status==="paid"&&resultOrder.wallet_paid_cents===0&&args[1]===2?[resultOrder]:[]);
 if(sql.startsWith("SELECT new_cents FROM retail_payment_corrections"))return rows(previousNote?[previousNote]:[]);
 if(sql.startsWith("INSERT INTO retail_payment_corrections")){previousNote={old_cents:args[2],new_cents:args[3]};return rows([previousNote])}
 throw Error("Unexpected SQL "+sql);
}
c.install({app,pool:{query,connect:async()=>({query,release(){}})},requireAuth:auth,requireAdmin:admin,requireCustomer:customer});
const get=(m,p)=>routes.get(m+":"+p);
assert.equal(get("post","/api/retail/coupons"),undefined);assert.equal(get("post","/api/retail/discount-coupons")[1],admin);assert.equal(get("post","/api/retail/discount-quote")[1],customer);
assert.equal(get("post","/api/retail/orders")[1],customer);
assert.equal(get("post","/api/retail/orders/:id/review"),undefined);assert.equal(get("post","/api/retail/orders/:id/cancel"),undefined);
assert.equal(get("put","/api/retail/checkin")[1],admin);
assert.equal(get("post","/api/retail/customers/:id/payments")[1],admin);
const call=(m,p,body={},params={},actor=2)=>new Promise((resolve,reject)=>{let code=200;const r={body,params,session:{user:{id:actor,role:actor===1?"admin":"customer"}}};const s={status(n){code=n;return this},json(b){resolve({code,body:b})}};Promise.resolve(get(m,p).at(-1)(r,s,reject)).catch(reject)});
(async()=>{
 const body={product_id:3,expected_price_cents:12200,request_id:"12345678-1234-1234-1234-123456789012"};
 let out=await call("post","/api/retail/orders",{...body,coupon:"abc"});assert.equal(out.code,409);assert.equal(stock,4);
 out=await call("post","/api/retail/orders",{...body,expected_price_cents:10000});assert.equal(out.code,409);assert.equal(rewardBalance,20000);
 failInsert=true;
 await assert.rejects(call("post","/api/retail/orders",body),{code:"42P08"});
 assert.equal(stock,4);assert.equal(purchaseBalance,20000);assert.equal(rewardBalance,20000);assert.equal(loyaltyPoints,0);assert.equal(resultOrder,null);
 failInsert=false;
 out=await call("post","/api/retail/orders",body);assert.equal(out.code,201);assert.equal(out.body.daily_cents,350);assert.equal(out.body.total_cents,12200);assert.equal(out.body.wallet_paid_cents,12200);assert.equal(out.body.discount_cents,0);assert.equal(out.body.status,"paid");assert.equal(stock,3);assert.equal(loyaltyPoints,3);assert.equal(purchaseBalance,7800);assert.equal(rewardBalance,20000);
 out=await call("post","/api/retail/orders",body);assert.equal(out.body.id,1);assert.equal(stock,3);assert.equal(loyaltyPoints,3);assert.equal(purchaseBalance,7800);assert.equal(rewardBalance,20000);
 out=await call("post","/api/retail/orders",{...body,product_id:4});assert.equal(out.code,409);
 out=await call("post","/api/retail/orders",{...body,request_id:"12345678-1234-1234-1234-123456789013"});assert.equal(out.code,409);assert.equal(stock,3);assert.equal(purchaseBalance,7800);assert.equal(rewardBalance,20000);
 out=await call("post","/api/retail/checkin/me");assert.equal(out.code,200);out=await call("post","/api/retail/checkin/me");assert.equal(out.code,409);assert.equal(rewardBalance,20050);assert.equal(purchaseBalance,7800);
 assert.equal(get("post","/api/my-products/:id/claim")[1],customer);
 out=await call("post","/api/my-products/:id/claim",{},{id:1});assert.equal(out.code,409);
 eligible=1;
 out=await call("post","/api/my-products/:id/claim",{},{id:1},3);assert.equal(out.code,409);
 out=await call("post","/api/my-products/:id/claim",{},{id:1});assert.equal(out.code,200);assert.equal(out.body.amount_cents,350);assert.equal(claimed,1);
 out=await call("post","/api/my-products/:id/claim",{},{id:1});assert.equal(out.code,409);
 eligible=3;out=await call("post","/api/my-products/:id/claim",{},{id:1});assert.equal(out.body.amount_cents,700);assert.equal(claimed,3);
 assert.equal(purchaseBalance,7800);
 const correction={order_id:1,amount:"120.70",document_ref:"receipt-audit",reason:"Divergência documentada",verified:true};
 out=await call("post","/api/retail/customers/:id/payments",correction,{id:2},1);assert.equal(out.code,404);
 resultOrder=null;purchaseBalance=20000;stock=4;
 out=await call("post","/api/retail/orders",{...body,coupon:"SAVE10",expected_discount_cents:1200});assert.equal(out.code,409);assert.equal(stock,4);assert.equal(purchaseBalance,20000);
 out=await call("post","/api/retail/orders",{...body,coupon:"SAVE10",expected_discount_cents:1220});assert.equal(out.code,201);assert.equal(out.body.total_cents,10980);assert.equal(out.body.discount_cents,1220);assert.equal(purchaseBalance,9020);
 out=await call("post","/api/retail/orders",{...body,coupon:"SAVE10",expected_discount_cents:1220});assert.equal(out.code,201);assert.equal(purchaseBalance,9020);
 out=await call("post","/api/retail/orders",{...body,request_id:"12345678-1234-1234-1234-123456789014",coupon:"SAVE10",expected_discount_cents:1220});assert.equal(out.code,409);assert.equal(purchaseBalance,9020);
 console.log("PASS: direct wallet purchase, no discounts, one charge, insufficient balance, stock and points, old order protection, check-in");

})().catch(e=>{console.error(e);process.exitCode=1});
