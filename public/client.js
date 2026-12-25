/* Customer experience and private support inbox. No external chat provider. */
let chatTimer=null, badgeTimer=null, chatGeneration=0, selectedConversation=null, chatBusy=false, chatRefreshBusy=false, messagesFingerprint="", listFingerprint="";
function stopChatPolling(){clearInterval(chatTimer);chatTimer=null;chatGeneration++;chatBusy=false;chatRefreshBusy=false;messagesFingerprint="";listFingerprint="";selectedConversation=null;}
function stopSupport(){stopChatPolling();clearInterval(badgeTimer);badgeTimer=null;$$(".support-badge").forEach(b=>b.classList.add("hidden"));}
async function refreshSupportBadge(){
  const currentUser=user?.id;
  if(!currentUser)return;
  try {
    const d=await api("/support/unread");
    if(user?.id!==currentUser)return;
    const count=Number(d.count)||0;
    $$(".support-badge").forEach(b=>{b.textContent=count>99?"99+":String(count);b.classList.toggle("hidden",count===0)});
  }catch{}
}
function startSupportBadge(){clearInterval(badgeTimer);refreshSupportBadge();badgeTimer=setInterval(refreshSupportBadge,10000);}
const menuRow=(glyph,label,description,target,extra="")=>`<button class="account-row ${extra}" type="button" onclick="${target}"><span class="account-row-icon">${glyph}</span><span class="account-row-copy"><strong>${label}</strong>${description?`<small>${description}</small>`:""}</span><span class="account-chevron">›</span></button>`;
function customerMetric(label,value,glyph,accent=""){return `<div class="client-metric ${accent}"><div class="client-metric-top"><span>${label}</span><span class="client-metric-icon">${glyph}</span></div><strong>${value}</strong></div>`}
async function logoutCustomer(){try{await api("/logout",{method:"POST"});user=null;showAuth();}catch(e){toast(e.message)}}
function chatTime(value){return new Date(value).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});}
function chatFrame(admin=false){return `<div class="chat-frame"><div class="chat-header"><div class="chat-header-icon"><i class="ui-ico headset"></i></div><div class="chat-header-copy"><strong id="chatName">${admin?"Atendimento":"Equipe de suporte"}</strong><small id="chatStatus">Carregando…</small></div>${admin?'<button id="chatClose" class="btn hidden" type="button">Encerrar</button>':""}</div><div id="chatMessages" class="chat-messages" role="log" aria-live="polite"><div class="empty">Carregando mensagens…</div></div><div id="chatNotice" class="chat-notice" role="status"></div><form id="chatForm" class="chat-form"><textarea id="chatInput" aria-label="Mensagem" placeholder="Digite sua mensagem…" maxlength="2000" rows="2" required></textarea><button type="submit" class="primary" aria-label="Enviar mensagem">Enviar <span>➤</span></button></form></div>`}
function paintChat(data,admin){
  if(!$("#chatMessages"))return;
  const conversation=data.conversation||(!admin?{status:"open"}:null);
  if(!conversation)return;
  $("#chatName").textContent=admin?(conversation.name||"Cliente"):"Equipe de suporte";
  $("#chatStatus").textContent=conversation.status==="closed"?"Encerrado · envie uma mensagem para reabrir":"Atendimento aberto";
  if(admin){
    const close=$("#chatClose");
    close.classList.remove("hidden");
    close.textContent=conversation.status==="closed"?"Reabrir":"Encerrar";
    close.onclick=()=>changeConversationStatus(conversation.status==="closed"?"open":"closed");
  }
  const box=$("#chatMessages");
  const fingerprint=data.messages.map(m=>m.id).join(",");
  if(fingerprint===messagesFingerprint&&box.dataset.ready)return;
  const scrollBottom=!box.dataset.ready||box.scrollHeight-box.scrollTop-box.clientHeight<90;
  messagesFingerprint=fingerprint;box.dataset.ready="1";
  box.innerHTML=data.messages.length?(data.messages.length===300?'<div class="chat-history-note">Mostrando as 300 mensagens mais recentes.</div>':"")+data.messages.map(m=>{
    const mine=m.sender_role===(admin?"admin":"customer");
    return `<div class="chat-line ${mine?"mine":"theirs"}"><div class="chat-bubble"><span class="chat-sender">${mine?"Você":admin?"Cliente":"Suporte"}</span><div class="chat-text">${esc(m.body)}</div><time>${chatTime(m.created_at)}</time></div></div>`
  }).join(""):`<div class="chat-empty"><span><i class="ui-ico headset"></i></span><strong>${admin?"Atendimento iniciado":"Olá! Como podemos ajudar?"}</strong><p>${admin?"Ainda não há mensagens do cliente.":"Envie uma mensagem para iniciar a conversa. Nossa equipe responderá assim que possível."}</p></div>`;
  if(scrollBottom)box.scrollTop=box.scrollHeight;
}
function paintInbox(rows){
  const list=$("#supportList");if(!list)return;
  const fingerprint=JSON.stringify(rows)+":"+selectedConversation;
  if(fingerprint===listFingerprint)return;
  listFingerprint=fingerprint;
  list.innerHTML=rows.length?rows.map(r=>`<button type="button" class="inbox-item ${String(r.id)===String(selectedConversation)?"selected":""}" data-conversation="${Number(r.id)}"><span class="inbox-avatar">${esc((r.name||"C").charAt(0).toUpperCase())}</span><span class="inbox-copy"><strong>${esc(r.name)}</strong><small>${esc(r.email)}</small><span class="inbox-preview">${esc(r.last_message||"Atendimento iniciado")}</span></span><span class="inbox-meta"><span class="inbox-state ${r.status==="open"?"open":""}">${r.status==="open"?"Aberto":"Encerrado"}</span>${Number(r.unread)>0?`<b>${Number(r.unread)}</b>`:""}</span></button>`).join(""):'<div class="empty">Nenhum cliente abriu um atendimento.</div>';
}
async function refreshChat(generation=chatGeneration){
  if(page!=="support"||!user||generation!==chatGeneration||chatRefreshBusy)return;
  chatRefreshBusy=true;
  const admin=user.role==="admin",id=selectedConversation;
  try{
    if(admin){
      const rows=await api("/admin/support");
      if(page!=="support"||generation!==chatGeneration)return;
      paintInbox(rows);
      if(id){
        const d=await api("/admin/support/"+id);
        if(page!=="support"||generation!==chatGeneration||id!==selectedConversation)return;
        paintChat(d,true);
      }
    }else{
      const d=await api("/support");
      if(page!=="support"||generation!==chatGeneration)return;
      paintChat(d,false);
    }
    if($("#chatNotice"))$("#chatNotice").textContent="";
    refreshSupportBadge();
  }catch(e){if(generation===chatGeneration){if($("#chatNotice"))$("#chatNotice").textContent="Não foi possível atualizar. Tentando novamente…";else if($("#supportList")&&!listFingerprint)$("#supportList").innerHTML='<div class="empty">Não foi possível carregar as conversas. Tentando novamente…</div>';}}
  finally{if(generation===chatGeneration)chatRefreshBusy=false;}
}
function wireChatForm(admin){
  $("#chatInput").onkeydown=e=>{
    if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing&&e.target.value.trim()){
      e.preventDefault();$("#chatForm").requestSubmit();
    }
  };
  $("#chatForm").onsubmit=async e=>{
    e.preventDefault();if(chatBusy)return;
    const input=$("#chatInput"),body=input.value.trim(),gen=chatGeneration,id=selectedConversation;
    if(!body)return;
    chatBusy=true;const button=e.target.querySelector("button");button.disabled=true;
    try{
      await api(admin?"/admin/support/"+id+"/messages":"/support/messages",{method:"POST",body:JSON.stringify({body})});
      if(gen!==chatGeneration||page!=="support"||id!==selectedConversation)return;
      if(input.value.trim()===body)input.value="";
      if(!chatRefreshBusy)await refreshChat(gen);
      else if($("#chatNotice"))$("#chatNotice").textContent="Mensagem enviada.";

      if($("#chatMessages"))$("#chatMessages").scrollTop=$("#chatMessages").scrollHeight;
    }catch(error){if(gen===chatGeneration){toast(error.message);input.focus()}}
    finally{if(gen===chatGeneration){chatBusy=false;button.disabled=false;}}
  };
}
async function selectConversation(id){
  // Invalidate any in-flight detail response when the admin selects another client.
  selectedConversation=id;chatGeneration++;chatBusy=false;chatRefreshBusy=false;messagesFingerprint="";listFingerprint="";
  const gen=chatGeneration;
  $("#supportDetail").innerHTML=chatFrame(true);wireChatForm(true);
  await refreshChat(gen);
}
async function changeConversationStatus(status){
  const id=selectedConversation,gen=chatGeneration;
  try{await api("/admin/support/"+id,{method:"PATCH",body:JSON.stringify({status})});if(gen===chatGeneration)await refreshChat(gen);}
  catch(e){toast(e.message)}
}
async function renderSupport(c){
  stopChatPolling();
  const gen=chatGeneration,admin=user?.role==="admin";
  if(admin){
    c.innerHTML=`<div class="page-head"><div><h3>Suporte aos clientes</h3><p>Atendimentos e mensagens recebidas.</p></div></div><div class="support-inbox"><aside class="inbox-sidebar"><div class="inbox-heading"><h3>Conversas</h3><span>Atualização automática</span></div><div id="supportList"><div class="empty">Carregando…</div></div></aside><section id="supportDetail" class="support-detail"><div class="chat-empty"><span><i class="ui-ico headset"></i></span><strong>Selecione uma conversa</strong><p>Escolha um cliente para visualizar e responder.</p></div></section></div>`;
    $("#supportList").onclick=e=>{const b=e.target.closest("[data-conversation]");if(b)selectConversation(Number(b.dataset.conversation))};
    chatTimer=setInterval(()=>refreshChat(),2000);
    await refreshChat(gen);
  }else{
    c.innerHTML=`<section class="client-welcome"><div><p>Suporte e ajuda</p><h1>Atendimento</h1></div><button class="client-link" onclick="go('profile')">Voltar ›</button></section><div class="client-chat-wrap">${chatFrame(false)}</div><p class="chat-privacy">Esta conversa é privada entre você e a equipe de atendimento.</p>`;
    if(user.preview){
      paintChat({conversation:null,messages:[]},false);
      $("#chatForm").hidden=true;
      $("#chatNotice").textContent="Visualização do administrador. Entre como cliente para enviar mensagens.";
      return;
    }
    wireChatForm(false);
    chatTimer=setInterval(()=>refreshChat(),2000);
    await refreshChat(gen);
  }
}
