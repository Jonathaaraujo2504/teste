'use strict';
// Amounts in integer BRL cents. This report never authorizes or changes a payment.
const PERIODS=['day','week','month','all'];
const TYPES=['all','cash','sale','internal','commission'];
const EVENTS=`
WITH bounds AS (
 SELECT CASE WHEN $1::text='all' THEN NULL
 WHEN $1='week' THEN (date_trunc('day',now() AT TIME ZONE 'America/Sao_Paulo')-interval '6 days') AT TIME ZONE 'America/Sao_Paulo'
 ELSE date_trunc($1,now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo' END AS start_at
), events AS (
 SELECT 'deposit:'||l.id AS ref,l.user_id,l.created_at,'cash' AS scope,
 CASE WHEN l.delta_cents>0 THEN 'deposit' ELSE 'deposit_refund' END AS category,
 CASE WHEN p.provider='gladepay' THEN 'USDT' ELSE 'Pix' END AS method,
 l.delta_cents AS amount_cents,0::bigint AS fee_cents,
 CASE WHEN l.delta_cents>0 THEN 'Depósito confirmado' ELSE 'Estorno de depósito' END AS label
 FROM pix_deposit_ledger l JOIN pix_operations p ON p.id=l.operation_id
 UNION ALL SELECT 'withdraw:'||p.id,p.user_id,p.confirmed_at,'cash','withdraw',
 CASE WHEN p.provider='gladepay' THEN 'USDT' ELSE 'Pix' END,
 -(p.amount_cents-p.fee_cents)::bigint,p.fee_cents,'Saque confirmado'
 FROM pix_operations p WHERE p.kind='withdraw' AND p.confirmed_at IS NOT NULL
 UNION ALL SELECT 'withdraw-refund:'||p.id,p.user_id,p.updated_at,'cash','withdraw_refund','USDT',
 (p.amount_cents-p.fee_cents)::bigint,-p.fee_cents,'Estorno de saque'
 FROM pix_operations p WHERE p.kind='withdraw' AND p.confirmed_at IS NOT NULL AND p.provider='gladepay' AND p.state='failed' AND p.provider_status='REFUNDED'
 UNION ALL SELECT 'sale:'||o.id,o.user_id,o.paid_at,'sale','sale','Carteira',o.total_cents::bigint,0,'Compra: '||o.product_name
 FROM retail_orders o WHERE o.status='paid' AND o.paid_at IS NOT NULL
 UNION ALL SELECT 'unified:'||id,user_id,created_at,'internal',category,'Disponível',delta_cents,0,reason FROM unified_wallet_entries
 UNION ALL SELECT 'promo:'||id,user_id,created_at,'internal',category,'Disponível',delta_cents,0,reason FROM promo_entries
 UNION ALL SELECT 'purchase:'||id,user_id,created_at,'internal',category,'Depósito',delta_cents,0,reason FROM purchase_wallet_entries
 UNION ALL SELECT 'cash-ledger:'||id,user_id,created_at,'internal',category,'Conciliado',delta_cents,0,reason FROM pix_cash_ledger
 UNION ALL SELECT 'claim:'||id,user_id,created_at,'internal','reward','Disponível',amount_cents,0,'Resgate de produto #'||order_id FROM retail_claim_audit
 UNION ALL SELECT 'commission:'||id,beneficiary_id,created_at,'commission',kind,'Simulação',commission_cents,0,'Comissão simulada'
 FROM team_referral_simulations
), selected AS (
 SELECT e.*,u.name FROM events e JOIN users u ON u.id=e.user_id
 WHERE e.created_at IS NOT NULL AND ((SELECT start_at FROM bounds) IS NULL OR e.created_at >= (SELECT start_at FROM bounds))
)
`;
const SUMMARY=EVENTS+`SELECT scope,category,method,COUNT(*)::int AS count,
 COALESCE(SUM(amount_cents) FILTER(WHERE amount_cents>0),0) AS in_cents,
 COALESCE(SUM(-amount_cents) FILTER(WHERE amount_cents<0),0) AS out_cents,
 COALESCE(SUM(fee_cents),0) AS fee_cents FROM selected GROUP BY scope,category,method ORDER BY scope,category,method`;
const EXTRACT=EVENTS+`, filtered AS (
 SELECT * FROM selected WHERE ($2='all' OR scope=$2) AND
 ($3='' OR strpos(lower(name||' '||user_id::text||' '||ref||' '||label||' '||method),lower($3))>0)
) SELECT *,COUNT(*) OVER() AS total_count FROM filtered ORDER BY created_at DESC,ref DESC LIMIT 25 OFFSET $4`;
const BALANCES=`
WITH movements AS (
 SELECT user_id,balance_cents AS available,0::bigint AS purchase,0::bigint AS cash FROM promo_wallets
 UNION ALL SELECT user_id,delta_cents,0,0 FROM unified_wallet_entries
 UNION ALL SELECT user_id,credited_days::bigint*daily_cents,0,0 FROM purchased_cycles
 UNION ALL SELECT user_id,CASE WHEN kind='deposit' AND status='approved' AND deposit_target='available' THEN cents WHEN kind='withdraw' AND status IN ('pending','approved') THEN -cents ELSE 0 END,
 CASE WHEN kind='deposit' AND status='approved' AND deposit_target='purchase' THEN cents ELSE 0 END,0 FROM demo_wallet_requests
 UNION ALL SELECT user_id,0,delta_cents,0 FROM purchase_wallet_entries
 UNION ALL SELECT user_id,0,delta_cents,0 FROM pix_deposit_ledger
 UNION ALL SELECT user_id,0,0,delta_cents FROM pix_cash_ledger
), balances AS (SELECT user_id,SUM(available) AS available,SUM(purchase) AS purchase,SUM(cash) AS cash FROM movements GROUP BY user_id)
SELECT COALESCE(SUM(GREATEST(0,b.available)+GREATEST(0,b.cash)),0) AS available_cents,
 COALESCE(SUM(b.purchase),0) AS purchase_cents,COUNT(*)::int AS customers,
 (SELECT COALESCE(SUM(amount_cents),0) FROM pix_operations WHERE kind='withdraw' AND state IN ('pending_admin','submitting','processing','review')) AS held_cents,
 (SELECT COUNT(*) FROM pix_operations WHERE kind='withdraw' AND state IN ('pending_admin','submitting','processing','review')) AS held_count,
 (SELECT COALESCE(SUM(amount_cents),0) FROM pix_operations WHERE kind='deposit' AND state IN ('pending','submitting','processing','review') AND confirmed_at IS NULL) AS pending_deposit_cents,
 (SELECT COUNT(*) FROM pix_operations WHERE kind='deposit' AND state='review' AND under_minimum AND credited_cents IS NULL) AS review_deposits,
 (SELECT COALESCE(SUM(credited_days::bigint*daily_cents),0) FROM purchased_cycles) AS lifetime_claim_cents,
 (SELECT COUNT(*) FROM retail_orders WHERE status='pending_payment') AS pending_orders,
 (SELECT COUNT(*) FROM retail_orders WHERE status='cancelled') AS cancelled_orders
 FROM users u LEFT JOIN balances b ON b.user_id=u.id WHERE u.role='customer'`;
function install({app,pool,requireAuth,requireAdmin,asyncRoute}){
 app.get('/api/admin/finance',requireAuth,requireAdmin,asyncRoute(async(req,res)=>{
  const period=req.query.period||'all',type=req.query.type||'all',q=String(req.query.q||'').trim().slice(0,100),page=Number(req.query.page||1);
  if(!PERIODS.includes(period)||!TYPES.includes(type)||!Number.isInteger(page)||page<1||page>100000)return res.status(400).json({error:'Filtro inválido.'});
  const db=await pool.connect();try{
   await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
   const summary=(await db.query(SUMMARY,[period])).rows;
   const rows=(await db.query(EXTRACT,[period,type,q,(page-1)*25])).rows;
   const count=rows.length?Number(rows[0].total_count):0;
   const balances=(await db.query(BALANCES)).rows[0];
   await db.query('COMMIT');
   res.set('Cache-Control','no-store').json({period,summary,rows,balances,count,page,timezone:'America/Sao_Paulo'});
  }catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}
 }));
}
module.exports={install,EVENTS,SUMMARY,EXTRACT,BALANCES};
