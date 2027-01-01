/* Original crash simulator. New rounds use cents; old rounds retain their original unit. */
(function(root,factory){const r=factory();if(typeof module==='object'&&module.exports)module.exports=r;else root.CrashRules=r})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const fail=(message,status=400)=>Object.assign(new Error(message),{status});
 const int=(v,min,max)=>{if(!/^\d+$/.test(String(v??''))||!Number.isSafeInteger(Number(v))||Number(v)<min||Number(v)>max)throw fail('Valor fora dos limites.');return Number(v)};
 const defaults=()=>({active:true,min:100,max:10000,unit:"wallet_cents",return_bps:9500,cap:1000,revision:1});
 function parseConfig(b){const x={active:b.active===true,min:int(b.min,1,100000),max:int(b.max,1,100000),unit:"wallet_cents",return_bps:int(b.return_bps,5000,10000),cap:int(b.cap,200,2000)};if(x.max<x.min)throw fail('Limite máximo menor que o mínimo.');return x}
 // P(reaches m) in millionths; m=200 represents 2.00x. Outcomes fixed at start.
 const threshold=(c,m)=>m<101?1000000:m>c.cap?0:Math.floor(c.return_bps*10000/m);
 function draw(c,n){int(n,0,999999);let lo=100,hi=c.cap;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(n<threshold(c,mid))lo=mid;else hi=mid-1}return lo}
 const GRACE=1800, SPEED=7800;
 const at=m=>GRACE+Math.ceil(Math.log(m/100)*SPEED);
 function current(start,now,cap){return Math.max(100,Math.min(cap,Math.floor(100*Math.exp(Math.max(0,now-start-GRACE)/SPEED))))}
 function settle(r,now,manual=false){
  if(r.status!=='active')return false;
  const start=Number(r.started_ms),max=r.last,cap=r.config.cap,auto=r.auto_target;
  let m=0,status='active';
  if(auto&&auto<=max&&now>=start+at(auto)){m=auto;status='cashed'}
  else if(max===cap&&now>=start+at(cap)){m=cap;status='cashed'}
  else if(now>=start+at(max+1)){status='lost'}
  else if(manual){const live=current(start,now,cap);if(live>=101&&live<=max){m=live;status='cashed'}}
  if(status==='active')return false;
  r.status=status;r.multiplier=m;r.reward=Math.floor(r.stake*m/100);r.finished_ms=now;return true;
 }
 function view(r,now){if(!r)return null;return {id:r.id,unit:r.unit||"points",stake:r.stake,auto_target:r.auto_target,status:r.status,multiplier:r.multiplier,reward:r.reward,started_ms:Number(r.started_ms),config:r.config,server_ms:now,...(r.status==='active'?{}:{last:r.last,finished_ms:Number(r.finished_ms)})}}
 return {defaults,parseConfig,int,threshold,draw,at,current,settle,view,fail};
});
