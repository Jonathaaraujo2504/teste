let registrationConfig=null,registrationWidget=null,registrationEmailSent='',registrationLoad=0;
function registrationToken(){return registrationWidget!==null&&window.turnstile?window.turnstile.getResponse(registrationWidget):document.querySelector('[name=demo_captcha]:checked')?.value||''}
function registrationPayload(body){if(registrationConfig?.mode==='turnstile')body.turnstile_token=registrationToken();return body}
function resetRegistrationSecurity(){registrationEmailSent='';refreshRegistrationSecurity()}
async function refreshRegistrationSecurity(){
 const host=document.getElementById('registrationSecurity');if(!host)return;const generation=++registrationLoad;registrationConfig=null;
 if(registrationWidget!==null&&window.turnstile){window.turnstile.remove(registrationWidget);registrationWidget=null}
 host.innerHTML='<div class="captcha-loading">Carregando CAPTCHA…</div>';
 try{
 const c=await api('/register/security');if(generation!==registrationLoad)return;registrationConfig=c;
 if(c.mode!=='turnstile'){host.innerHTML='<div class="registration-check"><strong>CAPTCHA indisponível</strong><p>O cadastro está temporariamente indisponível. Tente novamente mais tarde.</p></div>';return}
 host.innerHTML='<div class="registration-captcha"><div id="registrationRobot"><div id="registrationTurnstile"></div>'+(c.demo?'<small class="captcha-test-note">CAPTCHA de teste · somente na prévia</small>':'')+'</div>'+(c.emailRequired?'<button type="button" class="btn registration-send" id="sendRegistrationCode">Enviar código por e-mail</button><div class="field" id="registrationEmailCode" hidden><label for="emailCode">Código recebido por e-mail</label><input id="emailCode" name="email_code" maxlength="6" inputmode="numeric" autocomplete="one-time-code"></div>':'')+'<p id="registrationStatus" role="status"></p></div>';
 let fallbackUsed=false;
 const fallback=()=>{if(generation!==registrationLoad||fallbackUsed)return;const el=document.getElementById('registrationTurnstile');if(!el)return;
  if(c.demo){fallbackUsed=true;if(registrationWidget!==null&&window.turnstile){window.turnstile.remove(registrationWidget);registrationWidget=null}el.innerHTML='<label class="captcha-demo-box"><input type="checkbox" name="demo_captcha" value="'+esc(c.demoToken)+'"><span>Não sou um robô</span><span class="captcha-demo-mark" aria-hidden="true">✓<small>TESTE</small></span></label>'}
  else document.getElementById('registrationStatus').textContent='Não foi possível carregar o CAPTCHA. Atualize a página.';
 };
 const render=()=>{if(!fallbackUsed&&generation===registrationLoad&&document.getElementById('registrationTurnstile'))registrationWidget=window.turnstile.render('#registrationTurnstile',{sitekey:c.siteKey,action:'register',language:'pt-br',theme:'light',size:'flexible','error-callback':fallback})};
 if(window.turnstile)render();else{let script=document.getElementById('turnstileScript');if(!script){script=document.createElement('script');script.id='turnstileScript';script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';document.head.append(script)}script.addEventListener('load',render,{once:true});script.addEventListener('error',fallback,{once:true});setTimeout(()=>{if(!window.turnstile)fallback()},3500)}
 const send=document.getElementById('sendRegistrationCode');if(send)send.onclick=async()=>{
  const body=registrationPayload(Object.fromEntries(new FormData(document.getElementById('authForm'))));if(!body.turnstile_token){document.getElementById('registrationStatus').textContent='Complete o CAPTCHA antes de continuar.';return}send.disabled=true;
  try{const d=await api('/register/email-code',{method:'POST',body:JSON.stringify(body)});registrationEmailSent=String(body.email).trim().toLowerCase();document.getElementById('registrationRobot').hidden=true;document.getElementById('registrationEmailCode').hidden=false;document.getElementById('registrationStatus').textContent=d.demo?'Simulação: código 123456. Nenhum e-mail enviado.':'Código enviado. Confira a caixa de entrada e spam.';send.textContent='Solicitar outro código';setTimeout(()=>{if(send.isConnected){send.disabled=false;send.onclick=()=>resetRegistrationSecurity()}},60000);}
  catch(e){await refreshRegistrationSecurity();const status=document.getElementById('registrationStatus');if(status)status.textContent=e.message}
 };
 }catch(e){if(generation===registrationLoad)host.innerHTML='<div class="registration-check">Não foi possível carregar o CAPTCHA. <button type="button" class="btn" onclick="refreshRegistrationSecurity()">Tentar novamente</button></div>'}
}
