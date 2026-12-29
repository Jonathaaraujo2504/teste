'use strict';
const crypto=require('node:crypto');
const error=(message,status=400)=>Object.assign(new Error(message),{status,registrationSafe:true});
function config(env=process.env){
 const required=env.TWILIO_ENABLE_SMS==='true';
 const account=env.TWILIO_ACCOUNT_SID,token=env.TWILIO_AUTH_TOKEN,service=env.TWILIO_VERIFY_SERVICE_SID;
 return {required,ready:required&&/^AC[a-f0-9]{32}$/i.test(account||'')&&/^VA[a-f0-9]{32}$/i.test(service||'')&&!!token,account,token,service};
}
function phone(v){const n=String(v||'').trim().replace(/[\s()-]/g,'');if(!/^\+[1-9]\d{8,14}$/.test(n))throw error('Informe o telefone com código do país, por exemplo +55 ou +351.');return n}
const email=v=>String(v||'').trim().toLowerCase();
const validEmail=v=>v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
function ensure(){const c=config();if(!c.ready)throw error('Serviço SMS indisponível. Tente mais tarde.',503);return c}
async function request(c,path,body){
 let r;try{r=await fetch('https://verify.twilio.com/v2/Services/'+c.service+'/'+path,{method:'POST',redirect:'error',headers:{Authorization:'Basic '+Buffer.from(c.account+':'+c.token).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(body),signal:AbortSignal.timeout(12000)})}catch{throw error('Serviço SMS temporariamente indisponível.',502)}
 if(!r.ok){if(path==='VerificationCheck'&&[400,404].includes(r.status))throw error('Código inválido ou expirado.');if(r.status===429)throw error('Muitas tentativas. Aguarde.',429);throw error('Não foi possível enviar ou validar o SMS. Verifique a configuração Twilio.',502)}
 return r.json();
}
async function init(pool){await pool.query(`
 ALTER TABLE users ADD COLUMN IF NOT EXISTS sms_verified_phone TEXT;
 CREATE UNIQUE INDEX IF NOT EXISTS users_sms_verified_phone_unique ON users(sms_verified_phone) WHERE sms_verified_phone IS NOT NULL;
 CREATE TABLE IF NOT EXISTS sms_challenges(
 phone TEXT PRIMARY KEY, binding TEXT NOT NULL, sid TEXT, expires_at TIMESTAMPTZ NOT NULL,
 sent_at TIMESTAMPTZ NOT NULL DEFAULT now(), attempts INT NOT NULL DEFAULT 0, consumed BOOLEAN NOT NULL DEFAULT false
 );
 `)}
function binding(req,purpose,subject){return crypto.createHash('sha256').update(JSON.stringify([req.sessionID,purpose,subject])).digest('hex')}
async function begin(req,pool,purpose,subject,n,limit){
 const c=ensure();await limit(pool,'sms-ip:'+req.ip,10,3600);await limit(pool,'sms-number:'+n,4,3600);
 req.session.smsStarted=true;
 const key=binding(req,purpose,subject);
 // A number may have only one active local verification, even across sessions and purposes.
 const q=await pool.query(`INSERT INTO sms_challenges(phone,binding,expires_at) VALUES($1,$2,now()+interval '5 minutes')
 ON CONFLICT(phone) DO UPDATE SET binding=EXCLUDED.binding,sid=NULL,expires_at=EXCLUDED.expires_at,sent_at=now(),attempts=0,consumed=false
 WHERE sms_challenges.expires_at<=now() OR (sms_challenges.consumed AND sms_challenges.sent_at<=now()-interval '60 seconds') OR (sms_challenges.binding=$2 AND sms_challenges.sent_at<=now()-interval '60 seconds' AND NOT sms_challenges.consumed)
 RETURNING phone`,[n,key]);
 if(!q.rowCount)throw error('Já existe um pedido de código. Aguarde antes de solicitar outro.',429);
 try{
  const p=await request(c,'Verifications',{To:n,Channel:'sms'});
  if(p.to!==n||p.status!=='pending'||p.service_sid!==c.service||!/^VE[a-f0-9]{32}$/i.test(p.sid||''))throw error('Resposta SMS inválida.',502);
  await pool.query('UPDATE sms_challenges SET sid=$3 WHERE phone=$1 AND binding=$2 AND NOT consumed',[n,key,p.sid]);
 }catch(e){await pool.query('DELETE FROM sms_challenges WHERE phone=$1 AND binding=$2 AND sid IS NULL',[n,key]);throw e}
}
async function check(req,pool,purpose,subject,n,code,limit){
 const c=ensure();await limit(pool,'sms-check-ip:'+req.ip,30,3600);if(!/^\d{6}$/.test(String(code||'')))throw error('Informe o código de 6 dígitos.');
 const key=binding(req,purpose,subject);
 const q=await pool.query(`UPDATE sms_challenges SET attempts=attempts+1 WHERE phone=$1 AND binding=$2 AND sid IS NOT NULL AND expires_at>now() AND NOT consumed AND attempts<5 RETURNING sid`,[n,key]);
 if(!q.rowCount)throw error('Solicite um novo código SMS.');
 const sid=q.rows[0].sid;
 const p=await request(c,'VerificationCheck',{VerificationSid:sid,Code:String(code)});
 if(p.status!=='approved'||p.to!==n||p.service_sid!==c.service||p.sid!==sid)throw error('Código incorreto ou expirado.');
 const claimed=await pool.query('UPDATE sms_challenges SET consumed=true WHERE phone=$1 AND binding=$2 AND sid=$3 AND NOT consumed AND expires_at>now() RETURNING phone',[n,key,sid]);if(!claimed.rowCount)throw error('Código já utilizado ou expirado.');
}
async function registrationCode(req,pool,limit,robot){
 ensure();const n=phone(req.body.phone),mail=email(req.body.email);if(!validEmail(mail))throw error('Informe um e-mail válido.');
 await robot(req);const existing=await pool.query('SELECT id FROM users WHERE sms_verified_phone=$1 OR LOWER(TRIM(email))=$2',[n,mail]);if(existing.rowCount)throw error('E-mail ou telefone já cadastrado.',409);
 await begin(req,pool,'register',mail,n,limit);
}
async function verifyRegistration(req,pool,mail,limit){const n=phone(req.body.phone);await check(req,pool,'register',mail,n,req.body.sms_code,limit);return n}
const accountSubject=u=>[u.id,Number(u.auth_version),email(u.email)];
async function customer(pool,id){return (await pool.query("SELECT id,email,phone,sms_verified_phone,password_hash,auth_version FROM users WHERE id=$1 AND role='customer' AND blocked=FALSE",[id])).rows[0]}
async function passwordCode(req,pool,limit,bcrypt){
 ensure();const u=await customer(pool,req.session.user?.id);if(!u)throw error('Conta não disponível para verificação.',403);
 await limit(pool,'sms-password:'+u.id,10,3600);
 if(typeof req.body.current!=='string'||!(await bcrypt.compare(req.body.current,u.password_hash)))throw error('Senha atual incorreta.');
 const n=phone(u.sms_verified_phone||u.phone);
 const dup=await pool.query('SELECT id FROM users WHERE sms_verified_phone=$1 AND id<>$2',[n,u.id]);if(dup.rowCount)throw error('Este telefone pertence a outra conta. Entre em contato com o suporte.',409);
 await begin(req,pool,'change',accountSubject(u),n,limit);
}
async function verifyChange(req,pool,limit,bcrypt){
 const u=await customer(pool,req.session.user?.id);if(!u)throw error('Conta não disponível.',403);
 if(typeof req.body.current!=='string'||!(await bcrypt.compare(req.body.current,u.password_hash)))throw error('Senha atual incorreta.');
 const n=phone(u.sms_verified_phone||u.phone);await check(req,pool,'change',accountSubject(u),n,req.body.sms_code,limit);
 return {id:u.id,version:u.auth_version,phone:n,originalPhone:u.phone};
}
async function resetAccount(pool,mail,n){return (await pool.query("SELECT id,email,auth_version,sms_verified_phone FROM users WHERE LOWER(TRIM(email))=$1 AND sms_verified_phone=$2 AND role='customer' AND blocked=FALSE",[mail,n])).rows[0]}
function install(app,pool,asyncRoute,requireAuth,{limit,robot,bcrypt}){
 app.post('/api/password/reset-code',asyncRoute(async(req,res)=>{
  ensure();const mail=email(req.body.email),n=phone(req.body.phone);if(!validEmail(mail))throw error('Informe um e-mail válido.');
  await limit(pool,'reset-ip:'+req.ip,10,3600);await limit(pool,'reset-email:'+mail,4,3600);await robot(req);
  req.session.smsStarted=true;const u=await resetAccount(pool,mail,n);if(u){try{await begin(req,pool,'reset',accountSubject(u),n,limit)}catch(e){if(![429,502,503].includes(e.status))throw e}}
  res.json({ok:true,message:'Se os dados corresponderem a uma conta com telefone verificado, o código será enviado.'});
 }));
 app.post('/api/password/reset',asyncRoute(async(req,res)=>{
  ensure();const mail=email(req.body.email),n=phone(req.body.phone),p=req.body.password;
  if(!validEmail(mail)||typeof p!=='string'||p.length<8||Buffer.byteLength(p)>72)throw error('Informe e-mail e senha válida (8 a 72 bytes).');
  await limit(pool,'reset-check-ip:'+req.ip,15,3600);
  const u=await resetAccount(pool,mail,n);if(!u)throw error('Código inválido ou expirado.');
  await check(req,pool,'reset',accountSubject(u),n,req.body.sms_code,limit);
  const hashed=await bcrypt.hash(p,12);
  const v=await pool.query("UPDATE users SET password_hash=$1,auth_version=auth_version+1 WHERE id=$2 AND auth_version=$3 AND role='customer' AND blocked=FALSE AND sms_verified_phone=$4 RETURNING id",[hashed,u.id,u.auth_version,n]);if(!v.rowCount)throw error('Conta alterada. Solicite outro código.',409);
  req.session.destroy(()=>res.json({ok:true}));
 }));
 app.post('/api/profile/password-code',requireAuth,asyncRoute(async(req,res)=>{await passwordCode(req,pool,limit,bcrypt);res.json({ok:true})}));
}
module.exports={config,phone,init,begin,check,registrationCode,verifyRegistration,verifyChange,install};
