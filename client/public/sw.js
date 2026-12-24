self.addEventListener('install',event=>event.waitUntil(caches.open('collabspace-offline-v1').then(c=>c.addAll(['/offline.html','/icon.svg']))))
self.addEventListener('fetch',event=>{
 if(event.request.mode==='navigate'&&new URL(event.request.url).pathname==='/')event.respondWith(fetch(event.request).catch(()=>caches.match('/offline.html')))
})
