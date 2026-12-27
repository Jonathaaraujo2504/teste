"use strict";
const invalid=()=>Object.assign(new Error("Informe um link HTTPS válido do WhatsApp."),{status:400});
function validateLink(value,kind){
 if(typeof value!=="string")throw invalid();
 const s=value.trim();if(!s)return "";
 if(s.length>1000)throw invalid();
 let u;try{u=new URL(s)}catch{throw invalid()}
 if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash)throw invalid();
 if(kind==="support"){
  if(u.hostname==="wa.me"&&/^\/\d{7,15}\/?$/.test(u.pathname)&&[...u.searchParams.keys()].every(k=>k==="text"))return u.href;
  if(u.hostname==="api.whatsapp.com"&&u.pathname==="/send"&&/^\d{7,15}$/.test(u.searchParams.get("phone")||"")&&[...u.searchParams.keys()].every(k=>["phone","text"].includes(k)))return u.href;
 }else if(kind==="group"&&u.hostname==="chat.whatsapp.com"&&/^\/[A-Za-z0-9_-]{10,64}\/?$/.test(u.pathname)&&!u.search)return u.href;
 throw invalid();
}
const keys=["whatsapp_support","whatsapp_group"];
async function installDefaults(pool){
 await pool.query("INSERT INTO site_settings(setting_key,setting_value) VALUES('whatsapp_support',''),('whatsapp_group','') ON CONFLICT DO NOTHING");
}
async function getConfig(pool){
 const rows=(await pool.query("SELECT setting_key,setting_value FROM site_settings WHERE setting_key IN ('whatsapp_support','whatsapp_group')")).rows;
 const d={whatsapp_support:"",whatsapp_group:""};
 for(const row of rows)if(keys.includes(row.setting_key)){try{d[row.setting_key]=validateLink(row.setting_value,row.setting_key==="whatsapp_support"?"support":"group")}catch{}}
 return d;
}
function install({app,pool,requireAuth,requireAdmin}){
 const wrap=f=>async(r,s,n)=>{try{await f(r,s)}catch(e){if(e.status)return s.status(e.status).json({error:e.message});n(e)}};
 app.get("/api/whatsapp",requireAuth,wrap(async(r,s)=>s.json(await getConfig(pool))));
 app.get("/api/admin/whatsapp",requireAuth,requireAdmin,wrap(async(r,s)=>s.json(await getConfig(pool))));
 app.put("/api/admin/whatsapp",requireAuth,requireAdmin,wrap(async(r,s)=>{
  const d={whatsapp_support:validateLink(r.body?.whatsapp_support,"support"),whatsapp_group:validateLink(r.body?.whatsapp_group,"group")};
  await pool.query("INSERT INTO site_settings(setting_key,setting_value) VALUES ('whatsapp_support',$1),('whatsapp_group',$2) ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_at=NOW()",[d.whatsapp_support,d.whatsapp_group]);
  s.json(d);
 }));
}
module.exports={install,installDefaults,validateLink,getConfig};
