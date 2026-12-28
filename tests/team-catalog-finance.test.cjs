const assert=require('node:assert/strict'),fs=require('node:fs');
const {PRODUCTS,init}=require('../team-products'),F=require('../game-finance');
assert.equal(PRODUCTS.length,8);
assert.deepEqual(PRODUCTS.map(p=>p[4]*p[5]),[2800,11200,26250,52500,148750,26250,52500,148750]);
assert.deepEqual(PRODUCTS.map(p=>p[4]*100/p[3]),[20,20,7,7,7,7,7,7]);
for(const [key] of PRODUCTS){const buf=fs.readFileSync('assets/team-products/'+key+'.webp');assert.equal(buf.toString('ascii',8,12),'WEBP');assert.ok(buf.length>1000)}
const rows=[
 {id:123456,name:'A',game:'mines',in_cents:'1000',out_cents:'300',rounds:'2',legacy_rounds:'0'},
 {id:123456,name:'A',game:'crash',in_cents:'200',out_cents:'400',rounds:'1',legacy_rounds:'2'},
 {id:789012,name:'B',game:'game',in_cents:'0',out_cents:'150',rounds:'5',legacy_rounds:'0'}
];
const r=F.summarize(rows);assert.deepEqual(r.total,{in_cents:1200,out_cents:850,rounds:8,legacy_rounds:2});assert.equal(r.players.length,2);assert.equal(r.players[0].in_cents,1200);assert.equal(r.players[0].out_cents,700);
assert.match(F.SQL,/unified_wallet_entries/);assert.doesNotMatch(F.SQL,/pix_\w+_ledger/);assert.match(F.SQL,/unit='wallet_cents'/);
const app={get:(p,...h)=>{assert.equal(p,'/api/admin/games/finance');assert.equal(h[1],admin)}},admin=()=>{};
F.install({app,pool:{},requireAuth:()=>{},requireAdmin:admin,asyncRoute:f=>f});
const server=fs.readFileSync('server.js','utf8');assert.match(server,/crypto.randomInt\(100000,1000000\)/);assert.match(server,/ON CONFLICT\(id\) DO NOTHING RETURNING/);assert.match(server,/current\.role==="customer"&&current\.blocked/);assert.match(server,/r\.rows\[0\]\.blocked\)return res.status\(403\)/);
const store=fs.readFileSync('store.js','utf8');assert.match(store,/admin\("put","\/api\/customers\/:id\/access"/);assert.match(store,/auth_version=auth_version\+CASE WHEN blocked<>\$1 THEN 1 ELSE 0 END/);
const crash=fs.readFileSync('crash.js','utf8');assert.match(crash,/wallet\.change\(c,u,-stake,'crash'/);assert.match(crash,/wallet\.change\(c,user,r.reward,'crash'/);assert.match(crash,/if\(r.unit==='wallet_cents'\)/);assert.match(crash,/legacyUpdate\(c,user,await legacyLock/);
(async()=>{let queries=[];let client={query:async(sql,args)=>{queries.push([sql,args]);return {rows:[{id:1}],rowCount:1}},release(){}};await init({connect:async()=>client});let inserts=queries.filter(([q])=>q.startsWith('INSERT INTO products'));assert.equal(inserts.length,8);for(const [sql,args] of inserts){assert.match(sql,/100,false/);assert.match(sql,/ON CONFLICT\(seed_key\) DO NOTHING/);assert.ok(args[8].startsWith('data:image/webp;base64,'))}assert.equal(queries.at(-1)[0],'COMMIT');console.log('PASS: seed catalogue, illustrative images, game finance, six-digit ID, access control, Crash wallet separation')})().catch(e=>{console.error(e);process.exit(1)});
