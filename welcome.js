const wallet = require("./demo-wallet");
const MAX_CENTS = 1000000000;
const invalid = () => Object.assign(new Error("Informe um valor válido em reais (até duas casas decimais)."), {status:400});
function parseAmount(value){
 if(typeof value!=="string" && typeof value!=="number")throw invalid();
 const s=String(value).trim();
 if(!/^\d{1,8}([.,]\d{1,2})?$/.test(s))throw invalid();
 const [whole,fraction=""]=s.replace(",",".").split(".");
 const cents=Number(whole)*100+Number(fraction.padEnd(2,"0"));
 if(cents>MAX_CENTS)throw invalid();
 return cents;
}
async function init(pool){
 await pool.query(`
 CREATE TABLE IF NOT EXISTS welcome_bonus_config (
  id INTEGER PRIMARY KEY CHECK(id=1), enabled BOOLEAN NOT NULL DEFAULT TRUE,
  amount_cents INTEGER NOT NULL DEFAULT 1000 CHECK(amount_cents BETWEEN 0 AND 1000000000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
 );
 INSERT INTO welcome_bonus_config(id) VALUES(1) ON CONFLICT(id) DO NOTHING;
 CREATE TABLE IF NOT EXISTS welcome_bonus_grants (
  user_id INTEGER PRIMARY KEY REFERENCES users(id), amount_cents INTEGER NOT NULL CHECK(amount_cents BETWEEN 0 AND 1000000000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
 );`);
}
async function config(db){
 const r=await db.query("SELECT enabled,amount_cents FROM welcome_bonus_config WHERE id=1");
 return r.rows[0];
}
// Call only during new customer registration, in the same transaction as the user insert.
async function grant(db,id){
 const cfg=await config(db);
 const amount=cfg.enabled?Number(cfg.amount_cents):0;
 const r=await db.query("INSERT INTO welcome_bonus_grants(user_id,amount_cents) VALUES($1,$2) ON CONFLICT(user_id) DO NOTHING RETURNING user_id",[id,amount]);
 if(!r.rowCount||!amount)return 0;
 await wallet.change(db,id,amount,"welcome_bonus","Bônus de cadastro");
 return amount;
}
async function update(db,body){
 if(typeof body.enabled!=="boolean")throw Object.assign(new Error("Selecione o estado do bônus."),{status:400});
 const cents=parseAmount(body.amount);
 const r=await db.query("UPDATE welcome_bonus_config SET enabled=$1,amount_cents=$2,updated_at=NOW() WHERE id=1 RETURNING enabled,amount_cents",[body.enabled,cents]);
 return r.rows[0];
}
function install(app,pool,requireAuth,requireAdmin,asyncRoute){
 app.get("/api/admin/welcome-bonus",requireAuth,requireAdmin,asyncRoute(async(req,res)=>res.json(await config(pool))));
 app.put("/api/admin/welcome-bonus",requireAuth,requireAdmin,asyncRoute(async(req,res)=>{try{res.json(await update(pool,req.body))}catch(e){if(e.status===400)return res.status(400).json({error:e.message});throw e}}));
}
module.exports={init,config,grant,update,install,parseAmount};
