/* Confirmed action feedback. Never turns a pending or legacy entry into a success. */
const feedbackText=(pt,en)=>typeof clientLocale!=="undefined"&&clientLocale==="en"?en:pt;
const feedbackSeen=new Map();
let feedbackQueue=[],feedbackTimer=null,feedbackEpoch=0,feedbackPoll=null;
function feedbackCustomer(){return typeof user!=="undefined"&&user?.role==="customer"&&!user.preview}
function feedbackKey(kind,id){return kind+":"+String(id)}
function feedbackRemember(uid,key){const id="teste-confirmations-"+String(uid);let seen=feedbackSeen.get(id);if(!seen){try{seen=new Set(JSON.parse(localStorage.getItem(id)||"[]"))}catch{seen=new Set()}feedbackSeen.set(id,seen)}if(seen.has(key))return false;seen.add(key);while(seen.size>300)seen.delete(seen.values().next().value);try{localStorage.setItem(id,JSON.stringify([...seen]))}catch{}return true}
function feedbackPayment(e){return !!e&&["deposit","withdraw"].includes(e.kind)&&e.status==="confirmed"&&typeof e.id==="string"&&e.id.length>0&&e.id.length<=160&&["BRL","USDT"].includes(e.currency)&&Number.isSafeInteger(e.amount_minor)&&e.amount_minor>0&&Number.isFinite(Date.parse(e.confirmed_at))}
function feedbackPurchase(order,p,done){if(!feedbackCustomer()||order?.status!=="paid"||!Number.isSafeInteger(Number(order.id))||Number(order.id)<=0||!Number.isSafeInteger(Number(order.total_cents))||Number(order.total_cents)<=0){done?.();return false}
 if(!feedbackRemember(user.id,feedbackKey("purchase",order.request_id||order.id))){done?.();return false}
 feedbackQueue.unshift({kind:"purchase",uid:user.id,name:String(order.product_name||p?.name||""),image:typeof safeProductImage==="function"?safeProductImage(p?.image_url):null,amount:viewMoneyText(Number(order.total_cents)),id:String(order.id),simulation:!!document.querySelector("#demoThemePreview"),done});feedbackDrain();return true
}
function feedbackPaymentAmount(e){return e.currency==="BRL"?viewMoneyText(e.amount_minor):new Intl.NumberFormat(typeof clientLocale!=="undefined"?clientLocale:"en",{minimumFractionDigits:2,maximumFractionDigits:6}).format(e.amount_minor/1000000)+" USDT"}
function feedbackDrain(){clearTimeout(feedbackTimer);feedbackTimer=null;if(!feedbackCustomer()||!feedbackQueue.length)return;
 if(document.querySelector("dialog[open]")){feedbackTimer=setTimeout(feedbackDrain,650);return}
 const event=feedbackQueue.shift();if(event.uid!==user.id){feedbackDrain();return}
 const purchase=event.kind==="purchase",deposit=event.kind==="deposit";
 const title=purchase?feedbackText("Compra realizada!","Purchase complete!"):deposit?feedbackText("Depósito confirmado","Deposit confirmed"):feedbackText("Saque concluído","Withdrawal complete");
 const sub=purchase?feedbackText("Seu produto já está em Meus produtos.","Your product is now in My products."):deposit?feedbackText("O pagamento foi confirmado.","Your payment has been confirmed."):feedbackText("A transferência foi confirmada.","Your transfer has been confirmed.");
 const dialog=document.createElement("dialog");dialog.className="feedback-dialog feedback-"+event.kind;dialog.setAttribute("aria-labelledby","feedbackTitle");
 dialog.innerHTML='<div class="feedback-inner" data-no-translate><button type="button" class="feedback-close" aria-label="'+feedbackText("Fechar","Close")+'">×</button><div class="feedback-stage" aria-hidden="true"><div class="feedback-orbit orbit-a"></div><div class="feedback-orbit orbit-b"></div><div class="feedback-object"><span class="feedback-icon">'+(purchase?'▣':deposit?'↓':'↑')+'</span></div><div class="feedback-check">✓</div><div class="feedback-particles"></div></div><h2 id="feedbackTitle">'+title+'</h2><p class="feedback-subtitle">'+sub+'</p><div class="feedback-summary"><div class="feedback-summary-label">'+(purchase?feedbackText("Produto adquirido","Purchased product"):feedbackText("Valor confirmado","Confirmed amount"))+'</div><strong class="feedback-item-name"></strong><span class="feedback-amount"></span></div><button type="button" class="feedback-continue">'+(purchase?feedbackText("Ver meus produtos","View my products"):feedbackText("Continuar","Continue"))+' <span aria-hidden="true">→</span></button></div>';
 dialog.querySelector(".feedback-item-name").textContent=purchase?event.name:event.method||event.currency||"";
 dialog.querySelector(".feedback-amount").textContent=event.amount;
 if(event.simulation){const note=document.createElement("p");note.className="feedback-preview-note";note.textContent=feedbackText("Demonstração · nenhum dinheiro real foi movimentado.","Demo · no real money was moved.");dialog.querySelector(".feedback-summary").after(note)}
 if(purchase&&event.image){const img=document.createElement("img");img.alt="";img.src=event.image;img.className="feedback-product-photo";img.onerror=()=>img.remove();dialog.querySelector(".feedback-object").append(img)}
 if(purchase&&!matchMedia("(prefers-reduced-motion: reduce)").matches){const particles=dialog.querySelector(".feedback-particles");for(let i=0;i<18;i++){const dot=document.createElement("i");const a=i*Math.PI/9;dot.style.setProperty("--dx",Math.cos(a)*(80+i%3*16)+"px");dot.style.setProperty("--dy",Math.sin(a)*(67+i%4*13)+"px");dot.style.setProperty("--lag",(i%4*.055)+"s");particles.append(dot)}}
 const close=()=>dialog.close();
 dialog.querySelector(".feedback-close").onclick=close;dialog.querySelector(".feedback-continue").onclick=()=>{if(purchase&&page!=="owned")go("owned");close()};
 dialog.addEventListener("close",()=>{dialog.remove();if(feedbackCustomer()&&user.id===event.uid)event.done?.();feedbackDrain()},{once:true});
 document.body.append(dialog);dialog.showModal();
}
function stopFeedback(){feedbackEpoch++;clearTimeout(feedbackTimer);clearTimeout(feedbackPoll);feedbackQueue=[];feedbackTimer=feedbackPoll=null;document.querySelectorAll(".feedback-dialog").forEach(d=>d.remove())}
function startFeedback(){stopFeedback();if(!feedbackCustomer())return;const uid=user.id,epoch=feedbackEpoch;
 async function check(){if(epoch!==feedbackEpoch||!feedbackCustomer()||user.id!==uid)return;
  try{const response=await api("/payments/confirmed-events");if(epoch!==feedbackEpoch||!feedbackCustomer()||user.id!==uid)return;
   if(["verified","simulation"].includes(response?.mode)&&Array.isArray(response.events)){for(const e of response.events){if(!feedbackPayment(e))continue;if(!feedbackRemember(uid,feedbackKey("payment",e.id)))continue;feedbackQueue.push({kind:e.kind,uid,amount:feedbackPaymentAmount(e),method:["PIX","USDT"].includes(e.method)?e.method:e.currency,currency:e.currency,simulation:response.mode==="simulation"})}feedbackDrain()}
  }catch{}finally{if(epoch===feedbackEpoch&&feedbackCustomer()&&uid===user.id)feedbackPoll=setTimeout(check,12000)}
 }
 check()
}
function feedbackLeader(d){const p=d?.score?.counts;if(!p||!["samsung","apple"].includes(d.team))return "";const own=Number(p[d.team]),other=Number(p[d.team==="apple"?"samsung":"apple"]);if(!Number.isFinite(own)||!Number.isFinite(other))return "";const win=own>other;const state=win?"leading":own===other?"tie":"trailing";let changed=false;try{const key="teste-leader:"+user.id+":"+d.season+":"+d.team;changed=win&&sessionStorage.getItem(key)!=="leading";sessionStorage.setItem(key,state)}catch{}return '<div class="rivalry-leader-state '+state+(changed?' leader-transition':'')+'" role="status"><span class="leader-indicator" aria-hidden="true">'+(win?'↗':own===other?'–':'↔')+'</span><div><strong>'+(win?feedbackText("Seu time está na liderança","Your team is leading"):own===other?feedbackText("Temporada empatada","Season tied"):feedbackText("Temporada em andamento","Season in progress"))+'</strong><small>'+feedbackText("Placar atual · resultado ainda não definido.","Current score · final result not decided.")+'</small></div></div>'}
