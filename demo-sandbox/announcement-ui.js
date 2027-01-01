/* One welcome modal per entry; refresh/login or returning from admin preview starts a new entry. */
let announcementEntry=0,announcementDialog=null;
const defaultAnnouncementImage="/brand-capital-cover.webp";
function resetAnnouncement(){
 announcementEntry++;
 if(announcementDialog){announcementDialog.close();announcementDialog.remove();announcementDialog=null}
}
function noticeImage(src){return typeof src==="string"&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(src)?src:defaultAnnouncementImage}
function noticeContent(d){
 const cover=document.createElement("img");cover.className="notice-cover";cover.src=noticeImage(d.image);cover.alt="Imagem do aviso da loja";
 const content=document.createElement("div");content.className="notice-body";
 const title=document.createElement("h2");title.textContent=d.title;title.id="noticeHeading";
 const message=document.createElement("p");message.textContent=d.message;
 const btn=document.createElement("button");btn.type="button";btn.className="notice-continue";btn.textContent="Continuar para a loja";
 content.append(title);if(d.message)content.append(message);content.append(btn);
 return {cover,content,btn};
}
function openAnnouncement(d){
 if(announcementDialog)return;
 const dialog=document.createElement("dialog");dialog.className="notice-dialog";dialog.setAttribute("aria-labelledby","noticeHeading");
 const close=document.createElement("button");close.className="notice-close";close.type="button";close.setAttribute("aria-label","Fechar aviso");close.textContent="×";
 const {cover,content,btn}=noticeContent(d);
 dialog.append(cover,close,content);
 const lastFocus=document.activeElement;
 function dismiss(){if(dialog.open)dialog.close()}
 close.onclick=btn.onclick=dismiss;
 dialog.addEventListener("close",()=>{dialog.remove();if(announcementDialog===dialog)announcementDialog=null;if(lastFocus?.isConnected)lastFocus.focus({preventScroll:true})},{once:true});
 document.body.append(dialog);announcementDialog=dialog;dialog.showModal();close.focus({preventScroll:true});
}
async function loadAnnouncement(){
 const entry=announcementEntry,id=user?.id;
 try{const d=await api("/announcement");if(entry!==announcementEntry||id!==user?.id||user?.role!=="customer"||page!=="overview"||!d.enabled)return;openAnnouncement(d)}catch{}
}
async function compressNoticeImage(file){
 if(!file||!["image/jpeg","image/png","image/webp"].includes(file.type))throw Error("Escolha uma imagem JPG, PNG ou WEBP.");
 if(file.size>15*1024*1024)throw Error("Escolha uma imagem de até 15 MB.");
 const bitmap=await createImageBitmap(file);
 try{
  const scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
  if(!bitmap.width||!bitmap.height)throw Error("Imagem inválida.");
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  for(const quality of [.86,.72,.56,.4]){const data=canvas.toDataURL("image/jpeg",quality);if(data.length<=800000)return data}
  throw Error("Imagem muito grande. Escolha um arquivo menor.");
 }finally{bitmap.close()}
}
async function renderAnnouncementAdmin(c,t){
 c.innerHTML=head("Aviso inicial","Personalize o aviso exibido toda vez que um cliente entra na loja.")+'<div class="panel">Carregando…</div>';
 try{
 const d=await api("/admin/announcement");if(t!==renderGeneration)return;
 let image=d.image||null,uploading=false,saving=false,uploadVersion=0;
 c.innerHTML=head("Aviso inicial","Personalize o aviso exibido toda vez que um cliente entra na loja.")+`<div class="notice-admin-grid"><section class="panel notice-editor"><div class="notice-editor-heading"><h2>Configurar aviso</h2><span class="notice-status" id="noticeStatus"></span></div><form id="noticeForm"><div class="field"><label for="noticeEnabled">Exibição</label><select name="enabled" id="noticeEnabled"><option value="true" ${d.enabled?"selected":""}>Ativado — exibir ao entrar</option><option value="false" ${!d.enabled?"selected":""}>Desativado — ocultar aviso</option></select></div><div class="field"><label for="noticeTitle">Título</label><input id="noticeTitle" name="title" maxlength="80" required value="${esc(d.title)}"></div><div class="field"><label for="noticeMessage">Mensagem</label><textarea id="noticeMessage" name="message" maxlength="500" rows="4">${esc(d.message)}</textarea></div><div class="field"><label for="noticeFile">Imagem do aviso</label><label class="notice-upload" for="noticeFile"><span class="notice-upload-arrow">↑</span><strong>Selecionar imagem</strong><small>JPG, PNG ou WEBP · até 15 MB</small></label><input class="notice-file" id="noticeFile" type="file" accept="image/jpeg,image/png,image/webp"><p class="notice-image-info" id="noticeImageInfo">${image?"Imagem personalizada":"Imagem padrão da loja"}</p><button class="btn" type="button" id="noticeRestore">Usar imagem padrão</button></div><div class="notice-form-actions"><button class="primary" type="submit" id="noticeSave">Salvar aviso</button><button class="btn" type="button" id="noticePreviewBtn">Abrir prévia</button></div></form><p id="noticeFeedback" role="status" class="notice-feedback"></p></section><section class="notice-preview-panel"><h2>Prévia do cliente</h2><div class="notice-preview-stage"><div class="notice-preview-card"><img class="notice-cover" id="noticePreviewImage" alt="Prévia da imagem"><span class="notice-static-close" aria-hidden="true">×</span><div class="notice-body"><h2 id="noticePreviewTitle"></h2><p id="noticePreviewMessage"></p><span class="notice-continue">Continuar para a loja</span></div></div></div></section></div>`;
 const form=$("#noticeForm"),file=$("#noticeFile"),feedback=$("#noticeFeedback");
 const values=()=>({enabled:form.elements.enabled.value==="true",title:form.elements.title.value.trim(),message:form.elements.message.value.trim(),image});
 function preview(){const v=values();$("#noticePreviewImage").src=noticeImage(v.image);$("#noticePreviewTitle").textContent=v.title||"Seu título";$("#noticePreviewMessage").textContent=v.message;const status=$("#noticeStatus");status.textContent=v.enabled?"Ativado":"Desativado";status.classList.toggle("off",!v.enabled);$("#noticeSave").disabled=uploading||saving}
 form.oninput=preview;
 file.onchange=async()=>{if(!file.files[0])return;const version=++uploadVersion;uploading=true;feedback.textContent="Preparando imagem…";preview();try{const data=await compressNoticeImage(file.files[0]);if(t!==renderGeneration||version!==uploadVersion)return;image=data;$("#noticeImageInfo").textContent="Imagem personalizada · pronta para salvar";feedback.textContent=""}catch(e){if(t===renderGeneration&&version===uploadVersion)feedback.textContent=e.message}finally{if(t===renderGeneration&&version===uploadVersion){uploading=false;preview()}}};
 $("#noticeRestore").onclick=()=>{uploadVersion++;uploading=false;image=null;file.value="";$("#noticeImageInfo").textContent="Imagem padrão da loja";feedback.textContent="";preview()};
 $("#noticePreviewBtn").onclick=()=>{if(form.reportValidity())openAnnouncement(values())};
 form.onsubmit=async e=>{e.preventDefault();if(uploading||saving||!form.reportValidity())return;saving=true;preview();try{await api("/admin/announcement",{method:"PUT",body:JSON.stringify(values())});if(t===renderGeneration){feedback.textContent="Aviso salvo com sucesso.";toast("Aviso atualizado.")}}catch(err){if(t===renderGeneration)feedback.textContent=err.message}finally{saving=false;if(t===renderGeneration)preview()}};
 preview();
 }catch(e){if(t===renderGeneration)c.innerHTML=head("Aviso inicial")+blank(esc(e.message))}
}
