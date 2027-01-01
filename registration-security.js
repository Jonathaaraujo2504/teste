'use strict';
const crypto=require('crypto');
const sms=require('./sms-security');
const hash=x=>crypto.createHash('sha256').update(String(x)).digest('hex');
const error=(message,status=400)=>Object.assign(new Error(message),{status,registrationSafe:true});
const emailOf=v=>String(v||'').trim().toLowerCase();
const validEmail=v=>v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const config=()=>({turnstile:!!(process.env.TURNSTILE_SITE_KEY&&process.env.TURNSTILE_SECRET_KEY&&!/^[123]x0{10,}/.test(process.env.TURNSTILE_SITE_KEY)&&!/^[123]x0{10,}/.test(process.env.TURNSTILE_SECRET_KEY)),email:!!(process.env.RESEND_API_KEY&&process.env.REGISTRATION_EMAIL_FROM)});
async function init(pool){await pool.query('CREATE TABLE IF NOT EXISTS registration_throttle(bucket text PRIMARY KEY, attempts integer NOT NULL, reset_at timestamptz NOT NULL)')}
async function limit(pool,key,max,seconds){
 const r=await pool.query("INSERT INTO registration_throttle(bucket,attempts,reset_at) VALUES($1,1,NOW()+($2::integer*interval '1 second')) ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN registration_throttle.reset_at<=NOW() THEN 1 ELSE registration_throttle.attempts+1 END,reset_at=CASE WHEN registration_throttle.reset_at<=NOW() THEN EXCLUDED.reset_at ELSE registration_throttle.reset_at END RETURNING attempts",[hash(key),seconds]);
 if(r.rows[0].attempts>max)throw error('Muitas tentativas. Aguarde e tente novamente.',429)
}
async function robot(req){
 if(config().turnstile){
  const token=String(req.body.turnstile_token||req.body['cf-turnstile-response']||'');
  if(!token||token.length>2048)throw error('Complete a verificação de segurança.');
  const res=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:process.env.TURNSTILE_SECRET_KEY,response:token,remoteip:req.ip}),signal:AbortSignal.timeout(10000)});
  const d=await res.json();if(!res.ok||!d.success||d.action!=='register')throw error('Verificação inválida. Tente novamente.');return
 }
 throw error('CAPTCHA indisponível. Entre em contato com o suporte.',503)
}
async function verify(req,pool,email){
 if(!config().turnstile)throw error('CAPTCHA indisponível. Entre em contato com o suporte.',503);
 await limit(pool,'signup:'+req.ip,20,3600);
 if(sms.config().required)return sms.verifyRegistration(req,pool,email,limit);
 if(!config().email){await robot(req);return}
 const c=req.session.registrationEmail;
 if(!c||c.email!==email||c.expires<Date.now()||c.attempts>=5)throw error('Solicite um novo código de e-mail.');
 c.attempts++;
 if(!/^\d{6}$/.test(String(req.body.email_code||''))||hash(c.salt+req.body.email_code)!==c.digest)throw error('Código de e-mail incorreto.');
 delete req.session.registrationEmail
}
function install(app,pool,asyncRoute){
 app.get('/api/register/security',asyncRoute(async(req,res)=>{
  res.set('Cache-Control','no-store');const c=config();
  res.json({mode:c.turnstile?'turnstile':'unavailable',siteKey:c.turnstile?process.env.TURNSTILE_SITE_KEY:null,emailRequired:c.email&&!sms.config().required,smsRequired:sms.config().required,smsReady:sms.config().ready})
 }));
 app.post('/api/register/sms-code',asyncRoute(async(req,res)=>{await sms.registrationCode(req,pool,limit,robot);res.json({ok:true})}));
 app.post('/api/register/email-code',asyncRoute(async(req,res)=>{
  if(!config().email)throw error('Verificação por e-mail não configurada.',503);
  const email=emailOf(req.body.email);if(!validEmail(email))throw error('Informe um e-mail válido.');
  if(req.session.registrationEmail?.sentAt>Date.now()-60000)throw error('Aguarde 60 segundos antes de reenviar.',429);
  await limit(pool,'otp-ip:'+req.ip,10,3600);await limit(pool,'otp-email:'+email,3,900);await robot(req);
  const code=String(crypto.randomInt(100000,1000000)),salt=crypto.randomBytes(24).toString('hex');
  const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:process.env.REGISTRATION_EMAIL_FROM,to:[email],subject:'Código de cadastro — Brand Capital',text:'Seu código de verificação é '+code+'. Ele expira em 10 minutos. Se você não solicitou, ignore.'}),signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw error('Não foi possível enviar o código. Tente mais tarde.',502);
  req.session.registrationEmail={email,salt,digest:hash(salt+code),sentAt:Date.now(),expires:Date.now()+600000,attempts:0};res.json({ok:true})
 }))
}
module.exports={init,install,verify,config,limit,robot};
