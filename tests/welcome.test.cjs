const assert=require("node:assert/strict");
const welcome=require("../welcome");
const rows=rows=>({rows,rowCount:rows.length});
let cfg={enabled:true,amount_cents:1000};
const grants=new Map(),balances=new Map(),moves=[];
async function query(sql,args=[]){
 if(sql.startsWith("SELECT enabled"))return rows([cfg]);
 if(sql.startsWith("UPDATE welcome_bonus_config")){cfg={enabled:args[0],amount_cents:args[1]};return rows([cfg])}
 if(sql.startsWith("INSERT INTO welcome_bonus_grants")){if(grants.has(args[0]))return rows([]);grants.set(args[0],args[1]);return rows([{user_id:args[0]}])}
 if(sql.startsWith("SELECT id FROM users"))return rows([{id:args[0]}]);
 if(sql.includes("AS balance,")&&sql.includes("unified_wallet_entries"))return rows([{balance:balances.get(args[0])||0,purchase_balance:0}]);
 if(sql.startsWith("INSERT INTO unified_wallet_entries")){balances.set(args[0],(balances.get(args[0])||0)+args[1]);moves.push(args);return rows([])}
 throw Error("Unexpected query: "+sql);
}
(async()=>{
 const db={query};
 assert.equal(welcome.parseAmount("3,50"),350);assert.equal(welcome.parseAmount("0"),0);
 for(const x of [-1,"5.001","1e2",null,true,"10000000.01"])assert.throws(()=>welcome.parseAmount(x));
 assert.equal(await welcome.grant(db,2),1000);
 assert.equal(await welcome.grant(db,2),0);
 assert.equal(balances.get(2),1000);
 assert.deepEqual(moves[0],[2,1000,"welcome_bonus","Bônus de cadastro",null]);
 await welcome.update(db,{enabled:true,amount:"5"});
 assert.equal(await welcome.grant(db,3),500);
 assert.equal(balances.get(2),1000);
 await welcome.update(db,{enabled:true,amount:"3"});
 assert.equal(await welcome.grant(db,4),300);
 await welcome.update(db,{enabled:false,amount:"10"});
 assert.equal(await welcome.grant(db,5),0);
 await welcome.update(db,{enabled:true,amount:"10"});
 assert.equal(await welcome.grant(db,5),0);
 await welcome.update(db,{enabled:true,amount:"0"});
 assert.equal(await welcome.grant(db,6),0);
 assert.equal(moves.length,3);
 const routes={},app=Object.fromEntries(["get","put"].map(k=>[k,(p,...f)=>routes[k+p]=f]));
 const auth=()=>{},admin=()=>{},wrap=f=>f;
 welcome.install(app,db,auth,admin,wrap);
 for(const k of Object.keys(routes))assert.deepEqual(routes[k].slice(0,2),[auth,admin]);
 const src=require("node:fs").readFileSync(require("node:path").join(__dirname,"../server.js"),"utf8");
 const registration=src.slice(src.indexOf('app.post("/api/register"'),src.indexOf('app.post("/api/login"'));
 assert.match(registration,/BEGIN[\s\S]*INSERT INTO users[\s\S]*welcome\.grant\(client,newUser\.id\)[\s\S]*COMMIT[\s\S]*ROLLBACK/);
 assert.equal((src.match(/welcome\.grant\(/g)||[]).length,1);
 console.log("Bônus de cadastro: configuração, carteira, controle de duplicidade e transação OK");
})().catch(e=>{console.error(e);process.exit(1)});
