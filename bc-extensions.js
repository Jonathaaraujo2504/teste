const crypto=require('crypto'), bcrypt=require('bcryptjs'), path=require('path'), fs=require('fs');
const teams=['nokia','apple','samsung'], slots=['home','catalog','team'];
const validBanner=(team,slot)=>teams.includes(team)?slots.includes(slot):team==='global'&&['login1','login2','login3'].includes(slot);
const email=v=>String(v||'').trim().toLowerCase();
const password=v=>typeof v==='string'&&v.length>=8&&Buffer.byteLength(v)<=72;
const validId=v=>/^\d{1,10}$/.test(String(v))&&Number(v)>0&&Number(v)<=2147483647;
const err=(message,status=400)=>Object.assign(new Error(message),{registrationSafe:true,status});
const DEMO_DIR=path.join(__dirname,'demo-sandbox');
async function init(pool){
 await pool.query(`
 ALTER TABLE users ADD COLUMN IF NOT EXISTS bc_closed_at timestamptz;
 CREATE TABLE IF NOT EXISTS bc_demo_accounts(id uuid PRIMARY KEY,email text UNIQUE NOT NULL,name text NOT NULL,password_hash text NOT NULL,role text NOT NULL CHECK(role IN ('customer','admin')),team text NOT NULL CHECK(team IN ('nokia','apple','samsung')),balance_cents integer NOT NULL CHECK(balance_cents>=0),created_by integer REFERENCES users(id),created_at timestamptz DEFAULT now(),revoked_at timestamptz);
 CREATE TABLE IF NOT EXISTS bc_banners(team text NOT NULL,slot text NOT NULL,mime text NOT NULL,data bytea NOT NULL,updated_at timestamptz DEFAULT now(),PRIMARY KEY(team,slot));
 CREATE TABLE IF NOT EXISTS bc_customer_audit(id bigserial PRIMARY KEY,actor_id integer REFERENCES users(id),customer_id integer REFERENCES users(id),action text NOT NULL,reason text NOT NULL,created_at timestamptz DEFAULT now());
 CREATE TABLE IF NOT EXISTS bc_notifications(id bigserial PRIMARY KEY,user_id integer NOT NULL REFERENCES users(id),event_key text NOT NULL,title text NOT NULL,body text NOT NULL,created_at timestamptz DEFAULT now(),read_at timestamptz,UNIQUE(user_id,event_key));
 CREATE INDEX IF NOT EXISTS bc_notifications_user ON bc_notifications(user_id,id DESC);
 CREATE TABLE IF NOT EXISTS bc_push_config(id integer PRIMARY KEY CHECK(id=1),public_key text NOT NULL,private_key text NOT NULL);
 CREATE TABLE IF NOT EXISTS bc_push_subscriptions(endpoint text PRIMARY KEY,user_id integer NOT NULL REFERENCES users(id),subscription jsonb NOT NULL,created_at timestamptz DEFAULT now());
 CREATE TABLE IF NOT EXISTS bc_push_deliveries(notification_id bigint REFERENCES bc_notifications(id) ON DELETE CASCADE,endpoint text REFERENCES bc_push_subscriptions(endpoint) ON DELETE CASCADE,status text NOT NULL DEFAULT 'pending',attempts integer DEFAULT 0,next_attempt timestamptz DEFAULT now(),PRIMARY KEY(notification_id,endpoint));
 `);
}
async function demoLogin(pool,req,res,mail,secret){
 if(!mail.endsWith('@demo.invalid'))return false;
 await require('./registration-security').limit(pool,'bc-demo-login:'+req.ip+':'+mail,8,900);
 const a=(await pool.query('SELECT * FROM bc_demo_accounts WHERE email=$1 AND revoked_at IS NULL',[mail])).rows[0];
 if(!a||!password(secret)||!await bcrypt.compare(secret,a.password_hash))throw err('E-mail ou senha incorretos.',401);
 await new Promise((resolve,reject)=>req.session.regenerate(e=>e?reject(e):resolve()));
 req.session.bcDemo={id:a.id};
 await new Promise((resolve,reject)=>req.session.save(e=>e?reject(e):resolve()));
 res.json({demo_url:'/demo/'});return true;
}
function imageType(b){
 if(b.length>12&&b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
 if(b.length>24&&b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))return 'image/png';
 if(b.length>16&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'image/webp';
 return null;
}
let vapid=null,webPush=null;
function pushKey(){return vapid?.publicKey||''}
function pushReady(){return Boolean(vapid&&webPush)}
async function setupPush(pool){
 try{
  const lib=require('web-push'),pub=process.env.BC_VAPID_PUBLIC_KEY,priv=process.env.BC_VAPID_PRIVATE_KEY;
  if(Boolean(pub)!==Boolean(priv))throw Error('Chaves VAPID incompletas');
  let keys;
  if(pub&&priv)keys={publicKey:pub,privateKey:priv};
  else{const candidate=lib.generateVAPIDKeys();await pool.query('INSERT INTO bc_push_config(id,public_key,private_key) VALUES(1,$1,$2) ON CONFLICT(id) DO NOTHING',[candidate.publicKey,candidate.privateKey]);const row=(await pool.query('SELECT public_key,private_key FROM bc_push_config WHERE id=1')).rows[0];keys={publicKey:row.public_key,privateKey:row.private_key}}
  lib.setVapidDetails(process.env.BC_VAPID_SUBJECT||'https://brandcapital.store',keys.publicKey,keys.privateKey);vapid=keys;webPush=lib;console.log('BC Web Push configurado.');
 }catch(e){vapid=null;webPush=null;console.warn('BC Web Push indisponível: configuração ou dependência inválida.')}
}
function validEndpoint(raw){try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','notify.windows.com','wns.windows.com'].some(x=>u.hostname===x||u.hostname.endsWith('.'+x))}catch{return false}}
async function verifyAdmin(pool,req){
 await require('./registration-security').limit(pool,'bc-admin-confirm:'+req.session.user.id,8,600);
 const a=(await pool.query("SELECT password_hash FROM users WHERE id=$1 AND role='admin' AND NOT blocked",[req.session.user.id])).rows[0];
 if(!a||!password(req.body.admin_password)||!await bcrypt.compare(req.body.admin_password,a.password_hash))throw err('Confirme sua senha administrativa.',403);
 const reason=String(req.body.reason||'').trim();if(reason.length<5||reason.length>300)throw err('Informe uma justificativa (5–300 caracteres).');return reason;
}
function install({app,pool,requireAuth,requireAdmin,requireCustomer,asyncRoute,express}){
 const admin=(method,url,fn)=>app[method](url,requireAuth,requireAdmin,asyncRoute(fn));
 const customer=(method,url,fn)=>app[method](url,requireAuth,requireCustomer,asyncRoute(fn));
 admin('get','/api/bc/demo',async(req,res)=>res.json((await pool.query('SELECT id,name,email,role,team,balance_cents,created_at,revoked_at FROM bc_demo_accounts ORDER BY created_at DESC LIMIT 200')).rows));
 admin('post','/api/bc/demo',async(req,res)=>{
  const {name,role,team}=req.body,mail=email(req.body.email),amount=Number(req.body.balance);
  if(typeof name!=='string'||!name.trim()||name.length>80||!/^[-.a-z0-9_]{2,64}@demo\.invalid$/.test(mail)||!password(req.body.password)||!['admin','customer'].includes(role)||!teams.includes(team)||!Number.isFinite(amount)||amount<0||amount>99999)throw err('Confira nome, e-mail @demo.invalid, senha, tipo, time e saldo fictício.');
  const id=crypto.randomUUID();try{await pool.query('INSERT INTO bc_demo_accounts(id,email,name,password_hash,role,team,balance_cents,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,mail,name.trim(),await bcrypt.hash(req.body.password,12),role,team,Math.round(amount*100),req.session.user.id])}catch(e){if(e.code==='23505')throw err('Este login DEMO já existe.',409);throw e}res.status(201).json({id,email:mail});
 });
 admin('delete','/api/bc/demo/:id',async(req,res)=>{if(!/^[a-f0-9-]{36}$/.test(req.params.id))throw err('ID inválido.');await pool.query('UPDATE bc_demo_accounts SET revoked_at=now() WHERE id=$1',[req.params.id]);res.json({ok:true})});
 app.get('/demo/exit',(req,res)=>req.session.destroy(()=>res.redirect('/')));
 const demoGuard=asyncRoute(async(req,res,next)=>{
  if(!req.session.bcDemo)return res.redirect('/');
  const a=(await pool.query('SELECT id,name,role,team,balance_cents FROM bc_demo_accounts WHERE id=$1 AND revoked_at IS NULL',[req.session.bcDemo.id])).rows[0];
  if(!a)return req.session.destroy(()=>res.redirect('/'));
  res.set('Cache-Control','no-store');req.demoAccount=a;next();
 });
 app.get('/demo/',demoGuard,(req,res)=>{
  const cfg=JSON.stringify(req.demoAccount).replace(/</g,'\\u003c');
  res.type('html').send(fs.readFileSync(path.join(DEMO_DIR,'index.html'),'utf8').replace('/*BC_DEMO_CONFIG*/','window.BC_DEMO='+cfg+';'));
 });
 app.use('/demo',demoGuard,express.static(DEMO_DIR,{index:false,redirect:false}));
 app.get('/api/bc/banners',asyncRoute(async(req,res)=>res.json((await pool.query('SELECT team,slot,updated_at FROM bc_banners')).rows)));
 app.get('/api/bc/banner/:team/:slot',asyncRoute(async(req,res)=>{
  const a=(await pool.query('SELECT mime,data FROM bc_banners WHERE team=$1 AND slot=$2',[req.params.team,req.params.slot])).rows[0];
  if(!a)return res.sendStatus(404);res.set('X-Content-Type-Options','nosniff').type(a.mime).send(a.data);
 }));
 admin('put','/api/bc/banner/:team/:slot',async(req,res)=>{
  const {team,slot}=req.params;if(!validBanner(team,slot))throw err('Banner inválido.');
  const source=String(req.body.data||'');if(!/^[A-Za-z0-9+/=]+$/.test(source)||source.length>2700000)throw err('Imagem inválida (máximo 2 MB).');
  const bytes=Buffer.from(source,'base64'),mime=imageType(bytes);if(!mime||bytes.length>2000000)throw err('Envie PNG, JPG ou WebP de até 2 MB.');
  await pool.query('INSERT INTO bc_banners(team,slot,mime,data) VALUES($1,$2,$3,$4) ON CONFLICT(team,slot) DO UPDATE SET mime=excluded.mime,data=excluded.data,updated_at=now()',[team,slot,mime,bytes]);res.json({ok:true});
 });
 admin('delete','/api/bc/banner/:team/:slot',async(req,res)=>{await pool.query('DELETE FROM bc_banners WHERE team=$1 AND slot=$2',[req.params.team,req.params.slot]);res.json({ok:true})});
 admin('put','/api/bc/customer/:id',async(req,res)=>{
  if(!validId(req.params.id))throw err('Cliente inválido.');const id=Number(req.params.id),reason=await verifyAdmin(pool,req),b=req.body,mail=email(b.email),name=String(b.name||'').trim(),surname=String(b.surname||'').trim(),phone=String(b.phone||'').trim();
  if(!name||name.length>80||surname.length>100||phone.length>40||mail.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)||mail.endsWith('@demo.invalid')||(b.password&&!password(b.password)))throw err('Dados inválidos.');
  const c=await pool.connect();try{await c.query('BEGIN');const u=(await c.query("SELECT * FROM users WHERE id=$1 AND role='customer' AND bc_closed_at IS NULL FOR UPDATE",[id])).rows[0];if(!u)throw err('Cliente não encontrado.',404);
   const hash=b.password?await bcrypt.hash(b.password,12):u.password_hash;
   await c.query('UPDATE users SET name=$1,surname=$2,email=$3,phone=$4,password_hash=$5,sms_verified_phone=CASE WHEN phone=$4 THEN sms_verified_phone ELSE NULL END,auth_version=auth_version+1 WHERE id=$6',[name,surname,mail,phone,hash,id]);
   await c.query('DELETE FROM bc_push_subscriptions WHERE user_id=$1',[id]);
   await c.query('INSERT INTO bc_customer_audit(actor_id,customer_id,action,reason) VALUES($1,$2,$3,$4)',[req.session.user.id,id,b.password?'edit_and_password_reset':'edit',reason]);await c.query('COMMIT');res.json({ok:true});
  }catch(e){await c.query('ROLLBACK');if(e.code==='23505')throw err('E-mail ou telefone já cadastrado.',409);throw e}finally{c.release()}
 });
 admin('post','/api/bc/customer/:id/close',async(req,res)=>{
  if(!validId(req.params.id))throw err('Cliente inválido.');const id=Number(req.params.id),reason=await verifyAdmin(pool,req),c=await pool.connect();
  try{await c.query('BEGIN');const u=(await c.query("SELECT id FROM users WHERE id=$1 AND role='customer' AND bc_closed_at IS NULL FOR UPDATE",[id])).rows[0];if(!u)throw err('Cliente não encontrado.',404);
   const snapshot=await require('./demo-wallet').snapshot(c,id),cash=await require('./payments').cash(c,id);
   const pending=(await c.query("SELECT 1 FROM pix_operations WHERE user_id=$1 AND state NOT IN ('confirmed','failed','denied','reversed','cancelled') LIMIT 1",[id])).rowCount;
   const cycles=(await c.query("SELECT 1 FROM purchased_cycles WHERE user_id=$1 AND credited_days<duration_days LIMIT 1",[id])).rowCount;
   if(pending||cycles||cash!==0||Number(snapshot.balance)!==0||Number(snapshot.purchase_balance)!==0)throw err('Há saldo, ciclo ou operação pendente. Resolva antes de encerrar a conta.',409);
   await c.query('UPDATE users SET blocked=true,bc_closed_at=now(),auth_version=auth_version+1 WHERE id=$1',[id]);await c.query('DELETE FROM bc_push_subscriptions WHERE user_id=$1',[id]);await c.query("INSERT INTO bc_customer_audit(actor_id,customer_id,action,reason) VALUES($1,$2,'closed',$3)",[req.session.user.id,id,reason]);await c.query('COMMIT');res.json({ok:true});
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 });
 customer('get','/api/bc/notifications',async(req,res)=>{
  if(req.session.preview)return res.json({items:[],unread:0,push_public_key:''});
  const uid=req.session.user.id;const r=await pool.query('SELECT id,title,body,created_at,read_at FROM bc_notifications WHERE user_id=$1 ORDER BY id DESC LIMIT 100',[uid]);const count=await pool.query('SELECT count(*)::int AS n FROM bc_notifications WHERE user_id=$1 AND read_at IS NULL',[uid]);res.json({items:r.rows,unread:count.rows[0].n,push_public_key:pushReady()?pushKey():''});
 });
 customer('post','/api/bc/notifications/read',async(req,res)=>{await pool.query('UPDATE bc_notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL',[req.session.user.id]);res.json({ok:true})});
 customer('post','/api/bc/push',async(req,res)=>{
  const a=req.body.subscription;if(!pushReady()||!a||!validEndpoint(a.endpoint)||a.endpoint.length>2000||!/^[-_A-Za-z0-9]{80,100}$/.test(a.keys?.p256dh||'')||!/^[-_A-Za-z0-9]{20,30}$/.test(a.keys?.auth||''))throw err('Notificações do aparelho indisponíveis.');
  const subscription={endpoint:a.endpoint,keys:{p256dh:a.keys.p256dh,auth:a.keys.auth}};
  await pool.query('INSERT INTO bc_push_subscriptions(endpoint,user_id,subscription) VALUES($1,$2,$3) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,subscription=excluded.subscription,created_at=CASE WHEN bc_push_subscriptions.user_id=excluded.user_id THEN bc_push_subscriptions.created_at ELSE now() END',[a.endpoint,req.session.user.id,JSON.stringify(subscription)]);res.json({ok:true});
 });
 customer('post','/api/bc/push/status',async(req,res)=>{
  const row=(await pool.query('SELECT 1 FROM bc_push_subscriptions WHERE endpoint=$1 AND user_id=$2',[String(req.body.endpoint||''),req.session.user.id])).rows[0];res.json({active:!!row,configured:pushReady()});
 });
 customer('post','/api/bc/push/test',async(req,res)=>{
  if(!pushReady())throw err('Servidor de notificações indisponível.',503);
  await require('./registration-security').limit(pool,'bc-push-test:'+req.session.user.id,5,300);
  const a=(await pool.query('SELECT subscription FROM bc_push_subscriptions WHERE endpoint=$1 AND user_id=$2',[String(req.body.endpoint||''),req.session.user.id])).rows[0];
  if(!a||!validEndpoint(a.subscription.endpoint))throw err('Ative as notificações neste aparelho primeiro.',409);
  try{await webPush.sendNotification(a.subscription,JSON.stringify({tag:'bc-test-'+Date.now()}),{TTL:60,timeout:8000});res.json({ok:true})}catch(e){if([404,410].includes(e.statusCode))await pool.query('DELETE FROM bc_push_subscriptions WHERE endpoint=$1 AND user_id=$2',[a.subscription.endpoint,req.session.user.id]);throw err('O serviço de notificações recusou o teste. Desative e ative novamente.',503)}
 });
 customer('delete','/api/bc/push',async(req,res)=>{await pool.query('DELETE FROM bc_push_subscriptions WHERE endpoint=$1 AND user_id=$2',[String(req.body.endpoint||''),req.session.user.id]);res.json({ok:true})});
 admin('post','/api/bc/broadcast',async(req,res)=>{
  const title=String(req.body.title||'').trim(),body=String(req.body.body||'').trim(),team=req.body.team;if(!['all',...teams].includes(team)||!title||title.length>100||!body||body.length>1000)throw err('Mensagem inválida.');
  const r=await pool.query("INSERT INTO bc_notifications(user_id,event_key,title,body) SELECT id,$1,$2,$3 FROM users WHERE role='customer' AND NOT blocked AND ($4='all' OR loyalty_team=$4)",['broadcast:'+crypto.randomUUID(),title,body,team]);res.json({count:r.rowCount});
 });
}
async function collect(pool){
 await pool.query(`INSERT INTO bc_notifications(user_id,event_key,title,body)
 SELECT p.user_id,'payment:'||p.id||':'||p.state,CASE WHEN p.kind='withdraw' THEN 'Atualização de saque' ELSE 'Atualização de depósito' END,
 CASE p.state WHEN 'confirmed' THEN 'Operação confirmada pela integração de pagamento.' WHEN 'failed' THEN 'Operação não concluída. Consulte sua carteira.' WHEN 'denied' THEN 'Solicitação negada. Consulte sua carteira.' WHEN 'reversed' THEN 'Operação revertida. Consulte sua carteira.' ELSE 'Sua solicitação está aguardando processamento.' END
 FROM pix_operations p JOIN users u ON u.id=p.user_id WHERE NOT u.blocked AND p.updated_at>=now()-interval '2 days' AND ((p.kind='withdraw' AND p.state IN ('pending_admin','pending','processing','confirmed','failed','denied','review')) OR (p.kind='deposit' AND p.state IN ('confirmed','failed','reversed'))) ON CONFLICT DO NOTHING`);
 await pool.query(`INSERT INTO bc_notifications(user_id,event_key,title,body) SELECT c.user_id,'claim:'||c.id||':'||c.eligible_days,'Resgate disponível','Há um resgate disponível em Meus produtos. Consulte as condições do seu ciclo.' FROM purchased_cycles c JOIN users u ON u.id=c.user_id WHERE NOT u.blocked AND c.eligible_days>c.credited_days AND c.daily_cents>0 ON CONFLICT DO NOTHING`);
 await pool.query(`INSERT INTO bc_notifications(user_id,event_key,title,body) SELECT f.beneficiary_id,'referral:'||f.id,'Atividade de indicado','Uma atividade de compra de um indicado foi registrada. Consulte os detalhes da equipe.' FROM team_referral_simulations f JOIN users u ON u.id=f.beneficiary_id WHERE NOT u.blocked AND f.kind='purchase' AND f.created_at>=now()-interval '2 days' ON CONFLICT DO NOTHING`);
}
async function start(pool){
 let busy=false;await setupPush(pool);const push=webPush;
 async function tick(){if(busy)return;busy=true;try{
  await collect(pool);if(!push)return;
  await pool.query(`INSERT INTO bc_push_deliveries(notification_id,endpoint) SELECT n.id,s.endpoint FROM bc_notifications n JOIN bc_push_subscriptions s ON s.user_id=n.user_id JOIN users u ON u.id=n.user_id WHERE NOT u.blocked AND n.created_at>=s.created_at AND n.created_at>=now()-interval '2 days' ON CONFLICT DO NOTHING`);
  const jobs=(await pool.query(`UPDATE bc_push_deliveries d SET status='sending',attempts=attempts+1,next_attempt=now()+interval '10 minutes' FROM (SELECT p.notification_id,p.endpoint FROM bc_push_deliveries p JOIN bc_notifications n ON n.id=p.notification_id JOIN bc_push_subscriptions s ON s.endpoint=p.endpoint AND s.user_id=n.user_id JOIN users u ON u.id=n.user_id WHERE NOT u.blocked AND p.status IN ('pending','sending') AND p.next_attempt<=now() AND p.attempts<4 ORDER BY p.notification_id LIMIT 40 FOR UPDATE OF p SKIP LOCKED) x WHERE d.notification_id=x.notification_id AND d.endpoint=x.endpoint RETURNING d.notification_id,d.endpoint`)).rows;
  for(const j of jobs){const s=(await pool.query('SELECT s.subscription FROM bc_push_subscriptions s JOIN bc_notifications n ON n.user_id=s.user_id WHERE s.endpoint=$1 AND n.id=$2',[j.endpoint,j.notification_id])).rows[0];if(!s||!validEndpoint(j.endpoint))continue;
   try{await push.sendNotification(s.subscription,JSON.stringify({title:'Brand Capital',body:'Você tem uma nova notificação. Abra o aplicativo para consultar.',tag:'bc-'+j.notification_id}),{TTL:86400,timeout:8000});await pool.query("UPDATE bc_push_deliveries SET status='sent' WHERE notification_id=$1 AND endpoint=$2",[j.notification_id,j.endpoint])}catch(e){if([404,410].includes(e.statusCode))await pool.query('DELETE FROM bc_push_subscriptions WHERE endpoint=$1',[j.endpoint]);else await pool.query("UPDATE bc_push_deliveries SET status='pending' WHERE notification_id=$1 AND endpoint=$2",[j.notification_id,j.endpoint])}
  }
 }catch(e){console.warn('BC notificações: ',e.code||e.name)}finally{busy=false}}
 setInterval(tick,15000).unref();tick();
}
module.exports={init,install,start,demoLogin,imageType,validEndpoint};
