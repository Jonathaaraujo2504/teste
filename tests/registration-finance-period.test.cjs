const assert=require('node:assert/strict');
const S=require('../registration-security');
const F=require('../game-finance');
(async()=>{
 const routes={};const pool={query:async()=>({rows:[{attempts:1}]})};
 const app={get:(p,h)=>routes[p]=h,post:(p,h)=>routes[p]=h};
 for(const k of ['TURNSTILE_SITE_KEY','TURNSTILE_SECRET_KEY','RESEND_API_KEY','REGISTRATION_EMAIL_FROM'])delete process.env[k];
 S.install(app,pool,x=>x);let result;
 const req={session:{},ip:'192.0.2.1',body:{}};
 await routes['/api/register/security'](req,{set(){},json(x){result=x}});
 assert.equal(result.mode,'unavailable');assert.equal(result.emailRequired,false);
 await assert.rejects(S.verify(req,pool,'test@example.invalid'),/CAPTCHA indisponível/);
 process.env.TURNSTILE_SITE_KEY='0x-real-test-fixture';process.env.TURNSTILE_SECRET_KEY='0x-real-secret-fixture';
 const originalFetch=global.fetch;
 global.fetch=async()=>({ok:true,json:async()=>({success:true,action:'register'})});
 req.body.turnstile_token='fixture';
 await S.verify(req,pool,'test@example.invalid');
 global.fetch=async()=>({ok:true,json:async()=>({success:false})});
 await assert.rejects(S.verify(req,pool,'test@example.invalid'),/Verificação inválida/);
 global.fetch=originalFetch;
 for(const p of ['day','week','month','all']){
  let args;const routeApp={get:(url,...handlers)=>routes[url]=handlers.at(-1)};
  F.install({app:routeApp,pool:{query:async(...a)=>{args=a;return {rows:[]}}},requireAuth(){},requireAdmin(){},asyncRoute:x=>x});
  await routes['/api/admin/games/finance']({query:{period:p}},{set(){},json(x){result=x}});
  assert.deepEqual(args[1],[p]);assert.equal(result.period,p);
 }
 assert.match(F.SQL,/America\/Sao_Paulo/);assert.match(F.SQL,/to_timestamp\(started_ms/);
 console.log('PASS cadastro: CAPTCHA validado e bloqueio sem configuração, filtro financeiro por período e parâmetros SQL');
})().catch(e=>{console.error(e);process.exit(1)});
