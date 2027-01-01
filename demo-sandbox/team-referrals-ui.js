/* Team dashboard. Financial figures are simulated and non-withdrawable. */
const teamMoney=v=>viewMoney(Number(v||0));
const teamPercent=v=>Number(v||0)/100+"%";
let teamLevel=1;
function teamMarkup(d){
 const members=d.members||[],summary=d.summary||{},rates=d.rates||[500,300,100];
 const count=n=>members.filter(x=>Number(x.level)===n).length;
 return `<section class="team-page team-redesign">
 <header class="team-top"><div><p>Minha rede</p><h1>Equipe<span>.</span></h1></div><button class="btn" id="teamRules">${ico("orders")} Regras</button></header>
 <section class="team-hero team-hero-premium"><div><span>Comissão total simulada</span><strong>${teamMoney(summary.total_cents)}</strong><small>Não sacável · demonstração</small></div><div class="team-hero-network" aria-hidden="true"><div class="network-ring nr-1"></div><div class="network-ring nr-2"></div><div class="network-core">${ico("team")}</div><span class="network-node nn-1">${ico("user")}</span><span class="network-node nn-2">${ico("user")}</span><span class="network-node nn-3">${ico("user")}</span></div></section>
 <section class="team-invite panel team-invite-premium"><div class="invite-header"><span class="invite-emblem">${ico("team")}</span><div><h3>Seu convite</h3><p>Compartilhe seu link de indicação.</p></div></div><div class="invite-grid"><div class="team-code"><div><small>Código de indicação</small><strong id="teamCode">${esc(d.referral_code||"Indisponível")}</strong></div><button type="button" class="btn" id="teamCopyCode" ${d.referral_code?"":"disabled"}><span aria-hidden="true">▣</span> Copiar código</button></div><div class="invite-link-box"><label for="teamLink">Link de convite</label><div class="team-link"><input id="teamLink" readonly value="${esc(d.referral_code?location.origin+"/?ref="+encodeURIComponent(d.referral_code):"")}"><button type="button" class="btn" id="teamCopyLink" ${d.referral_code?"":"disabled"}>Copiar</button></div></div></div><button type="button" class="primary" id="teamShare" ${d.referral_code?"":"disabled"}><span aria-hidden="true">↗</span> Compartilhar convite</button></section>
 <div class="team-section-title"><h2>Resumo da equipe</h2></div>
 <div class="team-stats">
 ${[["Tamanho da equipe",members.length,"team","blue"],["Novos membros hoje",members.filter(x=>x.is_new).length,"user","green"],["Comissão de hoje",teamMoney(summary.today_cents),"percent","orange"],["Compras da equipe",teamMoney(members.reduce((a,x)=>a+Number(x.spent_cents||0),0)),"cart","violet"]].map(x=>`<div class="team-stat team-${x[3]}"><strong>${x[1]}</strong><span>${x[0]}</span>${ico(x[2])}</div>`).join("")}</div>
 <div class="team-breakdown"><div><span>Sobre compras</span><strong>${teamMoney(summary.purchase_cents)}</strong></div><div><span>Sobre resgates</span><strong>${teamMoney(summary.claim_cents)}</strong></div></div>
 <div class="team-section-title"><h2>Minha rede</h2></div><div class="team-level-tabs" role="group" aria-label="Níveis da equipe">${[1,2,3].map(n=>`<button data-team-level="${n}" aria-pressed="${n===teamLevel}"><b>Nível ${n} (${count(n)})</b><small>${teamPercent(rates[n-1])}</small></button>`).join("")}</div><div id="teamMembers"></div>
 <dialog id="teamRulesDialog"><h3>Como funcionam os níveis</h3><p>Nível 1: indicações diretas. Nível 2: convidados do nível 1. Nível 3: convidados do nível 2.</p><p>Na simulação, as percentagens atuais são ${rates.map(teamPercent).join(" / ")} sobre compras e resgates efetivamente realizados. Nenhuma comissão é registrada só por cadastrar uma conta. Os valores são demonstrativos, não são dinheiro disponível para saque.</p><button class="primary" id="teamCloseRules">Fechar</button></dialog></section>`;
}
function paintTeamMembers(members){
 const rows=members.filter(x=>Number(x.level)===teamLevel);
 $("#teamMembers").innerHTML=`<section class="team-member-list panel"><div class="team-member-heading"><h3>Membros do nível ${teamLevel}</h3><span>${rows.length}</span></div>${rows.length?rows.map(x=>`<article class="team-member"><div class="team-member-main"><span class="team-member-avatar">${esc((x.name||"M").charAt(0).toUpperCase())}</span><div><strong>${esc(x.name||"Membro")}</strong><small>ID #${esc(x.id)}</small></div></div><div class="team-member-values"><div><small>Compras</small><b>${teamMoney(x.spent_cents)}</b></div><div><small>Resgates</small><b>${teamMoney(x.claimed_cents)}</b></div><div><small>Comissão simulada</small><b>${teamMoney(x.commission_cents)}</b></div></div></article>`).join(""):'<p class="team-empty">Nenhum membro neste nível.</p>'}</section>`;
 $$("[data-team-level]").forEach(b=>b.setAttribute("aria-pressed",Number(b.dataset.teamLevel)===teamLevel));
}
async function teamCopy(value){try{await navigator.clipboard.writeText(value);toast("Copiado!")}catch{toast("Não foi possível copiar. Selecione o texto.")}}
async function renderTeamReferrals(c,t){
 c.innerHTML=blank("Carregando equipe…");
 try{const d=await api("/team-referrals");if(t!==renderGeneration)return;
 c.innerHTML=teamMarkup(d);paintTeamMembers(d.members||[]);
 $$("[data-team-level]").forEach(b=>b.onclick=()=>{teamLevel=Number(b.dataset.teamLevel);paintTeamMembers(d.members||[])});
 $("#teamRules").onclick=()=>$("#teamRulesDialog").showModal();$("#teamCloseRules").onclick=()=>$("#teamRulesDialog").close();
 $("#teamCopyCode").onclick=()=>teamCopy(d.referral_code);$("#teamCopyLink").onclick=()=>teamCopy($("#teamLink").value);$("#teamShare").onclick=async()=>{const url=$("#teamLink").value;if(navigator.share){try{await navigator.share({title:siteConfig.site_name||"Brand Capital",url})}catch{}}else await teamCopy(url)};
 }catch(e){if(t===renderGeneration)c.innerHTML=blank(esc(e.message))}
}
async function renderTeamConfig(c,t){
 c.innerHTML=blank("Carregando configuração…");
 try{const d=await api("/admin/team-referrals");if(t!==renderGeneration)return;
 c.innerHTML=head("Equipe · Comissões","Configure as percentagens da simulação de indicações.")+`<section class="panel team-config"><h3>Percentagens por nível</h3><p>Aplicadas às novas compras e aos novos resgates simulados. Os registros anteriores não mudam.</p><form id="teamConfigForm">${d.rates.map((rate,i)=>`<div class="team-config-row"><div><strong>Nível ${i+1}</strong><small>${["Indicações diretas","Convidados do nível 1","Convidados do nível 2"][i]}</small></div><div class="field"><label for="rate${i}">Percentagem (%)</label><input id="rate${i}" name="rate" type="number" min="0" max="100" step="0.01" value="${Number(rate)/100}" required></div></div>`).join("")}<button class="primary" type="submit">Salvar percentagens</button></form><p class="team-config-note">Somente simulação · não altera carteiras, Pix nem saques.</p></section>`;
 $("#teamConfigForm").onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector("button");button.disabled=true;try{await api("/admin/team-referrals",{method:"PUT",body:JSON.stringify({rates:new FormData(e.target).getAll("rate")})});toast("Percentagens salvas.");}catch(err){toast(err.message)}finally{button.disabled=false}};
 }catch(e){if(t===renderGeneration)c.innerHTML=blank(esc(e.message))}
}
