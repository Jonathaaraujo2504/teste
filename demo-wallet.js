// Two simulated balances. Historical real-money records remain read-only.
async function init(pool){await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS signup_ip inet; ALTER TABLE users ADD COLUMN IF NOT EXISTS last_ip inet; CREATE TABLE IF NOT EXISTS demo_wallet_requests(id serial PRIMARY KEY,user_id integer NOT NULL REFERENCES users(id),kind text NOT NULL CHECK(kind IN ('deposit','withdraw')), cents integer NOT NULL CHECK(cents>0), pix text, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','denied')), created_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz); CREATE TABLE IF NOT EXISTS unified_wallet_entries(id BIGSERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),delta_cents BIGINT NOT NULL CHECK(delta_cents<>0),category TEXT NOT NULL,reason TEXT NOT NULL,actor_id INTEGER REFERENCES users(id),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()); CREATE INDEX IF NOT EXISTS unified_wallet_entries_user ON unified_wallet_entries(user_id,id DESC);
 ALTER TABLE demo_wallet_requests ADD COLUMN IF NOT EXISTS deposit_target TEXT NOT NULL DEFAULT 'available' CHECK(deposit_target IN ('available','purchase'));
 ALTER TABLE demo_wallet_requests ALTER COLUMN deposit_target SET DEFAULT 'purchase';
 CREATE TABLE IF NOT EXISTS purchase_wallet_entries(id BIGSERIAL PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),delta_cents BIGINT NOT NULL CHECK(delta_cents<>0),category TEXT NOT NULL CHECK(category IN ('purchase','adjustment')),reason TEXT NOT NULL,actor_id INTEGER REFERENCES users(id),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),CHECK((category='purchase' AND delta_cents<0 AND actor_id IS NULL) OR (category='adjustment' AND actor_id IS NOT NULL)));
 CREATE INDEX IF NOT EXISTS purchase_wallet_entries_user ON purchase_wallet_entries(user_id,id DESC);`)}
// Old balances remain exactly where they were. Newly approved deposits fund purchases only.
const balanceSql=`SELECT COALESCE((SELECT balance_cents FROM promo_wallets WHERE user_id=$1),0)
 + COALESCE((SELECT SUM(delta_cents) FROM unified_wallet_entries WHERE user_id=$1),0)
 + COALESCE((SELECT SUM(credited_days::bigint*daily_cents) FROM purchased_cycles WHERE user_id=$1),0)
 + COALESCE((SELECT SUM(CASE WHEN kind='deposit' AND status='approved' AND deposit_target='available' THEN cents WHEN kind='withdraw' AND status IN ('pending','approved') THEN -cents ELSE 0 END) FROM demo_wallet_requests WHERE user_id=$1),0) AS balance,
 COALESCE((SELECT SUM(delta_cents) FROM purchase_wallet_entries WHERE user_id=$1),0)
 + COALESCE((SELECT SUM(cents) FROM demo_wallet_requests WHERE user_id=$1 AND kind='deposit' AND status='approved' AND deposit_target='purchase'),0)  + COALESCE((SELECT SUM(delta_cents) FROM pix_deposit_ledger WHERE user_id=$1),0) AS purchase_balance,
 COALESCE((SELECT SUM(delta_cents) FROM pix_cash_ledger WHERE user_id=$1),0) AS cash_balance, NOW() AS server_time, ((NOW() AT TIME ZONE 'America/Sao_Paulo')::date+1)::timestamp AT TIME ZONE 'America/Sao_Paulo' AS next_midnight`;
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
async function snapshot(db,id){return (await db.query(balanceSql,[id])).rows[0]}
async function balance(db,id){return Number((await snapshot(db,id)).balance)}
// The two payout sources are separate in storage, but presented as one requestable balance.
function availableFromSnapshot(w){return Math.max(0,Number(w.balance)||0)+Math.max(0,Number(w.cash_balance)||0)}
async function available(db,id){return availableFromSnapshot(await snapshot(db,id))}
async function lockWallet(db,id){await db.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[id]);return balance(db,id)}
async function change(db,id,delta,category,reason,actor=null){
 if(!Number.isSafeInteger(delta)||!delta)throw fail("Valor inválido.");
 const after=await lockWallet(db,id)+delta;
 if(!Number.isSafeInteger(after)||after<0||after>1000000000)throw fail("Saldo insuficiente ou limite excedido.",409);
 await db.query("INSERT INTO unified_wallet_entries(user_id,delta_cents,category,reason,actor_id) VALUES($1,$2,$3,$4,$5)",[id,delta,category,reason,actor]);return after;
}
async function lockPurchase(db,id){await db.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[id]);return Number((await snapshot(db,id)).purchase_balance)}
async function changePurchase(db,id,delta,category,reason,actor=null){
 if(!Number.isSafeInteger(delta)||!delta||!((category==="purchase"&&delta<0&&actor===null)||(category==="adjustment"&&Number.isSafeInteger(actor)&&actor>0)))throw fail("Operação inválida.");
 const after=await lockPurchase(db,id)+delta;
 if(!Number.isSafeInteger(after)||after<0||after>1000000000)throw fail("Saldo não sacável insuficiente ou limite excedido.",409);
 await db.query("INSERT INTO purchase_wallet_entries(user_id,delta_cents,category,reason,actor_id) VALUES($1,$2,$3,$4,$5)",[id,delta,category,reason,actor]);return after;
}
async function movements(db,id){return (await db.query("SELECT delta_cents,category,reason,created_at,wallet FROM (SELECT delta_cents,category,reason,created_at,'available' AS wallet FROM promo_entries WHERE user_id=$1 UNION ALL SELECT delta_cents,category,reason,created_at,'available' AS wallet FROM unified_wallet_entries WHERE user_id=$1 UNION ALL SELECT delta_cents,category,reason,created_at,'purchase' AS wallet FROM purchase_wallet_entries WHERE user_id=$1 UNION ALL SELECT delta_cents,category,CASE WHEN category='deposit' THEN 'Depósito confirmado' ELSE 'Reversão de depósito' END,created_at,'purchase' AS wallet FROM pix_deposit_ledger WHERE user_id=$1 UNION ALL SELECT delta_cents,category,reason,created_at,'cash' AS wallet FROM pix_cash_ledger WHERE user_id=$1) m ORDER BY created_at DESC LIMIT 100",[id])).rows}
async function view(db,id){const [w,entries]=await Promise.all([snapshot(db,id),movements(db,id)]);return {balance_cents:Number(w.balance),purchase_balance_cents:Number(w.purchase_balance),entries,mode:"simulation",server_time:w.server_time,next_midnight:w.next_midnight}}
function install({app,pool,requireAuth,requireAdmin,requireCustomer}){
 const wrap=fn=>async(req,res)=>{try{await fn(req,res)}catch(e){console.error(e);res.status(e.status||500).json({error:e.status?e.message:'Erro na carteira de teste.'})}};
 app.get('/api/demo-wallet',requireAuth,requireCustomer,wrap(async(r,s)=>{const id=r.session.user.id;const [w,rewards,entries,ledger]=await Promise.all([snapshot(pool,id),pool.query('SELECT id,product_name,credited_days,daily_cents FROM purchased_cycles WHERE user_id=$1 AND daily_cents>0 AND credited_days>0 ORDER BY id DESC',[id]),pool.query('SELECT * FROM demo_wallet_requests WHERE user_id=$1 ORDER BY id DESC',[id]),movements(pool,id)]);s.set('Cache-Control','no-store').json({mode:"simulation",balance:Number(w.balance),available_cents:availableFromSnapshot(w),purchase_balance:Number(w.purchase_balance),server_time:w.server_time,next_midnight:w.next_midnight,rewards:rewards.rows,entries:entries.rows,ledger})}));
 // The retired simulation API must not create deposits or withdrawals.
 app.post('/api/demo-wallet',requireAuth,requireCustomer,(r,s)=>s.status(503).json({error:"Serviço Pix ainda não disponível."}));
 app.get('/api/admin/demo-wallet',requireAuth,requireAdmin,wrap(async(r,s)=>s.json((await pool.query('SELECT w.*,u.name FROM demo_wallet_requests w JOIN users u ON u.id=w.user_id ORDER BY (w.status=\'pending\') DESC,w.id DESC')).rows)));
 // Preserve historical records. They cannot be approved as real payments.
 app.post('/api/admin/demo-wallet/:id',requireAuth,requireAdmin,(r,s)=>s.status(409).json({error:"Registro anterior, somente consulta. Nenhuma transferência será efetuada."}));

}
module.exports={init,install,balance,lockWallet,lockPurchase,change,changePurchase,view,balanceSql,snapshot,available,availableFromSnapshot};
