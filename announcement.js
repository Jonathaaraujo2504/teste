const DEFAULTS={enabled:true,title:"Bem-vindo à Brand Capital!",message:"Conheça nossa loja, acompanhe seus produtos e aproveite os recursos da sua conta.",image:null};
const MAX_IMAGE_BYTES=600000;
const bad=message=>Object.assign(new Error(message),{status:400});
function imageData(value){
 if(value===null)return null;
 if(typeof value!=="string"||value.length>800040)throw bad("Imagem muito grande. Limite de 600 KB.");
 const m=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
 if(!m)throw bad("Use uma imagem JPG, PNG ou WEBP.");
 const bytes=Buffer.from(m[2],"base64");
 if(bytes.length>MAX_IMAGE_BYTES||bytes.length<12||bytes.toString("base64")!==m[2])throw bad("Imagem inválida.");
 const kind=m[1],sig=kind==="jpeg"?bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217:kind==="png"?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP";
 if(!sig)throw bad("Formato de imagem inválido.");
 return value;
}
function validate(body){
 if(typeof body?.enabled!=="boolean")throw bad("Escolha o estado do aviso.");
 if(typeof body.title!=="string"||!body.title.trim()||body.title.trim().length>80)throw bad("Informe um título com até 80 caracteres.");
 if(typeof body.message!=="string"||body.message.trim().length>500)throw bad("A mensagem deve ter até 500 caracteres.");
 return {enabled:body.enabled,title:body.title.trim(),message:body.message.trim(),image:imageData(body.image)};
}
async function init(pool){
 await pool.query(`CREATE TABLE IF NOT EXISTS homepage_announcement (
  id INTEGER PRIMARY KEY CHECK(id=1),enabled BOOLEAN NOT NULL DEFAULT TRUE,
  title TEXT NOT NULL,message TEXT NOT NULL,image TEXT,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
 );`);
 await pool.query("INSERT INTO homepage_announcement(id,enabled,title,message) VALUES(1,$1,$2,$3) ON CONFLICT(id) DO NOTHING",[DEFAULTS.enabled,DEFAULTS.title,DEFAULTS.message]);
 // Only rename text containing the legacy brand token; custom images stay unchanged.
 await pool.query("UPDATE homepage_announcement SET title=replace(replace(title,'TESTE','Brand Capital'),'Just Invest','Brand Capital'),message=replace(replace(message,'TESTE','Brand Capital'),'Just Invest','Brand Capital') WHERE id=1 AND (title LIKE '%TESTE%' OR message LIKE '%TESTE%' OR title LIKE '%Just Invest%' OR message LIKE '%Just Invest%')");
}
async function read(db){
 const r=await db.query("SELECT enabled,title,message,image FROM homepage_announcement WHERE id=1");
 return r.rows[0]||DEFAULTS;
}
function install({app,pool,requireAuth,requireAdmin,requireCustomer,asyncRoute}){
 app.get("/api/announcement",requireAuth,requireCustomer,asyncRoute(async(req,res)=>{
  const d=await read(pool);res.json(d.enabled?d:{enabled:false});
 }));
 app.get("/api/admin/announcement",requireAuth,requireAdmin,asyncRoute(async(req,res)=>res.json(await read(pool))));
 app.put("/api/admin/announcement",requireAuth,requireAdmin,asyncRoute(async(req,res)=>{
  let d;try{d=validate(req.body)}catch(e){if(e.status===400)return res.status(400).json({error:e.message});throw e}
  const r=await pool.query("UPDATE homepage_announcement SET enabled=$1,title=$2,message=$3,image=$4,updated_at=NOW() WHERE id=1 RETURNING enabled,title,message,image",[d.enabled,d.title,d.message,d.image]);res.json(r.rows[0]);
 }));
}
module.exports={init,read,install,validate,imageData,DEFAULTS};
