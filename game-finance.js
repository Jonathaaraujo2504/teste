'use strict';
// Ledger-derived report. Monetary denominations in cents are internal credits, not confirmed Pix.
const SQL=`
WITH bounds AS (SELECT CASE WHEN $1::text='all' THEN NULL ELSE date_trunc($1::text, CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo' END AS start_at),
entries AS (
 SELECT user_id,category,delta_cents FROM unified_wallet_entries WHERE category IN ('game','mines','crash','arcade') AND ((SELECT start_at FROM bounds) IS NULL OR created_at >= (SELECT start_at FROM bounds))
 UNION ALL
 SELECT user_id,category,delta_cents FROM promo_entries WHERE category IN ('game','mines','crash','arcade') AND ((SELECT start_at FROM bounds) IS NULL OR created_at >= (SELECT start_at FROM bounds))
), ledger AS (
 SELECT user_id,category,COALESCE(SUM(-delta_cents) FILTER(WHERE delta_cents<0),0) AS in_cents,
 COALESCE(SUM(delta_cents) FILTER(WHERE delta_cents>0),0) AS out_cents FROM entries GROUP BY user_id,category
), rounds AS (
 SELECT user_id,'game' AS category,COUNT(*) AS rounds,0::bigint AS legacy_rounds FROM loyalty_plays WHERE ((SELECT start_at FROM bounds) IS NULL OR created_at >= (SELECT start_at FROM bounds)) GROUP BY user_id
 UNION ALL SELECT user_id,'mines',COUNT(*),0::bigint FROM mines_rounds WHERE ((SELECT start_at FROM bounds) IS NULL OR created_at >= (SELECT start_at FROM bounds)) GROUP BY user_id
 UNION ALL SELECT user_id,'crash',COUNT(*) FILTER(WHERE unit='wallet_cents'),COUNT(*) FILTER(WHERE unit='points') FROM crash_rounds WHERE ((SELECT start_at FROM bounds) IS NULL OR to_timestamp(started_ms/1000.0) >= (SELECT start_at FROM bounds)) GROUP BY user_id
 UNION ALL SELECT user_id,'arcade',COUNT(*) FILTER(WHERE unit='demo_cents'),COUNT(*) FILTER(WHERE unit='points') FROM arcade_rounds WHERE ((SELECT start_at FROM bounds) IS NULL OR created_at >= (SELECT start_at FROM bounds)) GROUP BY user_id
)
SELECT u.id,u.name,COALESCE(l.category,r.category) AS game,
 COALESCE(l.in_cents,0) AS in_cents,COALESCE(l.out_cents,0) AS out_cents,
 COALESCE(r.rounds,0) AS rounds,COALESCE(r.legacy_rounds,0) AS legacy_rounds
FROM ledger l FULL JOIN rounds r ON l.user_id=r.user_id AND l.category=r.category
JOIN users u ON u.id=COALESCE(l.user_id,r.user_id)
ORDER BY u.name,u.id,game
`;
function summarize(rows){
 const games={},players={};const total={in_cents:0,out_cents:0,rounds:0,legacy_rounds:0};
 for(const r of rows){
  const g=games[r.game]??=( {game:r.game,in_cents:0,out_cents:0,rounds:0,legacy_rounds:0} );
  const p=players[r.id]??=( {id:r.id,name:r.name,in_cents:0,out_cents:0,rounds:0,legacy_rounds:0,games:[]} );
  p.games.push({game:r.game,in_cents:Number(r.in_cents),out_cents:Number(r.out_cents),rounds:Number(r.rounds),legacy_rounds:Number(r.legacy_rounds)});
  for(const key of ['in_cents','out_cents','rounds','legacy_rounds'])for(const dst of [total,g,p])dst[key]+=Number(r[key])||0;
 }
 return {total,games:Object.values(games),players:Object.values(players)};
}
function install({app,pool,requireAuth,requireAdmin,asyncRoute}){
 app.get('/api/admin/games/finance',requireAuth,requireAdmin,asyncRoute(async(req,res)=>{res.set('Cache-Control','no-store');const period=req.query.period||'all';if(!['day','week','month','all'].includes(period))return res.status(400).json({error:'Período inválido.'});res.json({...summarize((await pool.query(SQL,[period])).rows),period,timezone:'America/Sao_Paulo'})}));
}
module.exports={install,summarize,SQL};
