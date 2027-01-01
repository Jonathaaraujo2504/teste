// No authenticated content is cached. The worker exists for install and Web Push.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{let p={};try{p=event.data?.json()||{}}catch{}event.waitUntil(self.registration.showNotification('Brand Capital',{body:'Você tem uma nova notificação. Abra o aplicativo para consultar.',icon:'/bc-icon-192.png',badge:'/bc-icon-192.png',tag:p.tag||'bc-update',data:{url:'/'}}))});
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{const w=list.find(w=>new URL(w.url).origin===self.location.origin&&!new URL(w.url).pathname.startsWith('/demo'));return w?w.focus():self.clients.openWindow('/')}))});
