// Per-administrator read cursors. Counts are derived from persisted business records,
// not browser storage or a volatile in-memory timer.
const pages=['customers','orders','demoDeposits','adminWithdrawals','adminCheckin','adminCoupons','referral','commissions','teamConfig'];
async function init(pool){await pool.query(`CREATE TABLE IF NOT EXISTS admin_nav_seen(admin_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,page text NOT NULL,seen_at timestamptz NOT NULL,PRIMARY KEY(admin_id,page));
 ALTER TABLE pix_operations ADD COLUMN IF NOT EXISTS state_changed_at timestamptz;
 UPDATE pix_operations SET state_changed_at=COALESCE(confirmed_at,created_at) WHERE state_changed_at IS NULL;
 ALTER TABLE pix_operations ALTER COLUMN state_changed_at SET DEFAULT now();
 ALTER TABLE pix_operations ALTER COLUMN state_changed_at SET NOT NULL;
 CREATE OR REPLACE FUNCTION pix_notice_state_change() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.state_changed_at=now(); RETURN NEW; END; $$;
 DROP TRIGGER IF EXISTS pix_notice_state_change_trigger ON pix_operations;
 CREATE TRIGGER pix_notice_state_change_trigger BEFORE UPDATE ON pix_operations FOR EACH ROW WHEN (OLD.state IS DISTINCT FROM NEW.state) EXECUTE FUNCTION pix_notice_state_change();
 CREATE INDEX IF NOT EXISTS pix_notice_changed ON pix_operations(state_changed_at);
 `)}
const countsSql=`WITH moment AS (SELECT now() AS as_of), events AS (
 SELECT 'customers' AS page, created_at AS event_at FROM users WHERE role='customer'
 UNION ALL SELECT 'orders', GREATEST(created_at,paid_at) FROM retail_orders
 UNION ALL SELECT CASE WHEN kind='deposit' THEN 'demoDeposits' ELSE 'adminWithdrawals' END,GREATEST(created_at,confirmed_at,state_changed_at) FROM pix_operations
 UNION ALL SELECT 'adminCheckin',created_at FROM retail_checkins
 UNION ALL SELECT 'adminCoupons',created_at FROM store_credit_redemptions WHERE source='current'
 UNION ALL SELECT 'referral',created_at FROM users WHERE role='customer' AND referred_by IS NOT NULL
 UNION ALL SELECT 'commissions',created_at FROM commissions
 UNION ALL SELECT 'teamConfig',created_at FROM team_referral_simulations
), totals AS (
 SELECT e.page,COUNT(*)::int AS count FROM events e CROSS JOIN moment m LEFT JOIN admin_nav_seen s ON s.admin_id=$1 AND s.page=e.page
 WHERE e.event_at>COALESCE(s.seen_at,m.as_of-interval '24 hours') AND e.event_at<=m.as_of GROUP BY e.page
) SELECT m.as_of,COALESCE((SELECT jsonb_object_agg(page,count) FROM totals),'{}'::jsonb) AS counts FROM moment m`;
function install({app,pool,requireAuth,requireAdmin,asyncRoute}){
 app.get('/api/admin/notifications',requireAuth,requireAdmin,asyncRoute(async(r,s)=>{const data=(await pool.query(countsSql,[r.session.user.id])).rows[0];s.set('Cache-Control','no-store').json({as_of:data.as_of,counts:Object.fromEntries(pages.map(k=>[k,Number(data.counts[k]||0)]))})}));
 app.post('/api/admin/notifications/seen',requireAuth,requireAdmin,asyncRoute(async(r,s)=>{const {page,as_of}=r.body||{};if(!pages.includes(page)||typeof as_of!=='string'||!Number.isFinite(Date.parse(as_of))||Date.parse(as_of)>Date.now()+5000)return s.status(400).json({error:'Notificação inválida.'});await pool.query(`INSERT INTO admin_nav_seen(admin_id,page,seen_at) VALUES($1,$2,LEAST($3::timestamptz,now())) ON CONFLICT(admin_id,page) DO UPDATE SET seen_at=GREATEST(admin_nav_seen.seen_at,EXCLUDED.seen_at)`,[r.session.user.id,page,as_of]);s.json({ok:true})}));
}
module.exports={init,install,pages,countsSql};
