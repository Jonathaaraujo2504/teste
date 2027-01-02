"use strict";
const bad=(message,status=400)=>Object.assign(new Error(message),{status});
function basis(value,allowZero=false){
 const v=String(value??"").trim().replace(",",".");
 if(!/^\d{1,2}(?:\.\d{1,2})?$/.test(v))throw bad("Informe um percentual entre 0,01% e 99,99%.");
 const [a,b=""]=v.split("."),n=Number(a)*100+Number(b.padEnd(2,"0"));
 if(n<(allowZero?0:1)||n>9999)throw bad("Percentual inválido.");
 return n;
}
function discount(price,bps){
 if(!Number.isSafeInteger(price)||price<1||!Number.isInteger(bps)||bps<1||bps>9999)throw bad("Desconto inválido.");
 const n=Number((BigInt(price)*BigInt(bps)+5000n)/10000n);
 if(n<1||n>=price)throw bad("Este cupom não se aplica a este preço.",409);
 return n;
}
module.exports={basis,discount};
