'use strict';
// Illustrative catalogue drafts. Existing products and purchases are never overwritten.
const fs=require('node:fs'),path=require('node:path');
const PRODUCTS=[
 ['nokia-01','nokia','Nokia • Celular Concept',2000,400,7],
 ['nokia-02','nokia','Nokia • Headphone Concept',8000,1600,7],
 ['samsung-01','samsung','Samsung • Fones Concept',15000,1050,25],
 ['samsung-02','samsung','Samsung • Tablet Concept',30000,2100,25],
 ['samsung-03','samsung','Samsung • Smartwatch Concept',85000,5950,25],
 ['apple-01','apple','Apple • Caixa de som Concept',15000,1050,25],
 ['apple-02','apple','Apple • Celular Concept',30000,2100,25],
 ['apple-03','apple','Apple • Notebook Concept',85000,5950,25],
];
async function init(pool){
 const c=await pool.connect();try{
 await c.query('BEGIN');
 await c.query("ALTER TABLE products ADD COLUMN IF NOT EXISTS seed_key TEXT; CREATE UNIQUE INDEX IF NOT EXISTS products_seed_key ON products(seed_key)");
 const cat=(await c.query("INSERT INTO shop_categories(name,description,active_limit,active) VALUES('Tecnologia ilustrativa','Produtos conceituais; imagens ilustrativas.',10,true) ON CONFLICT(name) DO UPDATE SET name=EXCLUDED.name RETURNING id")).rows[0].id;
 for(const [key,team,name,price,daily,days] of PRODUCTS){
  const img='data:image/webp;base64,'+fs.readFileSync(path.join(__dirname,'assets','team-products',key+'.webp')).toString('base64');
  const description='Produto conceitual, imagem ilustrativa, sem vínculo comercial com a marca. Valores configurados para simulação; não constituem promessa de rendimento financeiro.';
  await c.query("INSERT INTO products(seed_key,loyalty_team,name,description,price,daily_cents,duration_days,stock,active,shop_category_id,user_limit,game_points,image_data) VALUES($1,$2,$3,$4,$5,$6,$7,100,false,$8,1,0,$9) ON CONFLICT(seed_key) DO NOTHING",[key,team,name,description,price/100,daily,days,cat,img]);
 }
 await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
module.exports={init,PRODUCTS};
