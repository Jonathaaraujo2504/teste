const assert=require('node:assert/strict');
const sms=require('../sms-security');
const reg=require('../registration-security');
const ac='AC'+'a'.repeat(32),va='VA'+'b'.repeat(32),ve='VE'+'c'.repeat(32);
assert.equal(sms.phone('+55 (11) 99999-9999'),'+5511999999999');
assert.equal(sms.phone('+351 912 345 678'),'+351912345678');
assert.throws(()=>sms.phone('1234'));
assert.equal(sms.config({TWILIO_ENABLE_SMS:'true'}).ready,false);
assert.equal(sms.config({TWILIO_ENABLE_SMS:'true',TWILIO_ACCOUNT_SID:ac,TWILIO_VERIFY_SERVICE_SID:va,TWILIO_AUTH_TOKEN:'fake'}).ready,true);
Object.assign(process.env,{TWILIO_ENABLE_SMS:'true',TWILIO_ACCOUNT_SID:ac,TWILIO_VERIFY_SERVICE_SID:va,TWILIO_AUTH_TOKEN:'fake',TURNSTILE_SITE_KEY:'real-test-public',TURNSTILE_SECRET_KEY:'real-test-secret'});
const n='+5511999999999',subject='test@example.com',r={sessionID:'session-a',session:{},ip:'127.0.0.1',body:{phone:n,sms_code:'123456'}};
let row=null,checks=0;
const pool={async query(sql,v){
 if(sql.startsWith('INSERT INTO sms_challenges')){if(row&&!row.consumed)return {rowCount:0};row={phone:v[0],binding:v[1],sid:null,consumed:false,attempts:0};return {rowCount:1}}
 if(sql.startsWith('UPDATE sms_challenges SET sid=')){row.sid=v[2];return {rowCount:1}}
 if(sql.includes('SET attempts=attempts+1')){if(!row||row.binding!==v[1]||row.consumed||row.attempts>=5)return {rowCount:0,rows:[]};row.attempts++;return {rowCount:1,rows:[{sid:row.sid}]}}
 if(sql.includes('SET consumed=true')){if(row.consumed||row.binding!==v[1])return {rowCount:0};row.consumed=true;return {rowCount:1}}
 if(sql.includes('registration_throttle'))return {rows:[{attempts:1}]};
 throw Error('SQL não simulado: '+sql);
}};
global.fetch=async(url,options)=>{
 assert.equal(options.headers.Authorization,'Basic '+Buffer.from(ac+':fake').toString('base64'));
 if(url.endsWith('/Verifications')){assert.equal(options.body.get('To'),n);assert.equal(options.body.get('Channel'),'sms');return {ok:true,json:async()=>({sid:ve,to:n,service_sid:va,status:'pending'})}}
 assert.equal(options.body.get('VerificationSid'),ve);checks++;return {ok:true,json:async()=>({sid:ve,to:n,service_sid:va,status:options.body.get('Code')==='123456'?'approved':'pending'})};
};
const limit=async()=>{};
(async()=>{
 await sms.begin(r,pool,'register',subject,n,limit);assert.equal(r.session.smsStarted,true);
 await assert.rejects(()=>sms.check({...r,sessionID:'session-b'},pool,'register',subject,n,'123456',limit));
 await assert.rejects(()=>sms.check(r,pool,'reset',subject,n,'123456',limit));
 await assert.rejects(()=>sms.check(r,pool,'register',subject,n,'000000',limit));
 assert.equal(await reg.verify(r,pool,subject),n);assert.equal(row.consumed,true);
 await assert.rejects(()=>reg.verify(r,pool,subject));assert.equal(checks,2);
 process.env.TWILIO_AUTH_TOKEN='';await assert.rejects(()=>reg.verify(r,pool,subject),/Serviço SMS indisponível/);
 console.log('PASS SMS: configuração, DDI, vínculo sessão/finalidade, código errado, consumo único e falha fechada');
})().catch(e=>{console.error(e);process.exitCode=1});
