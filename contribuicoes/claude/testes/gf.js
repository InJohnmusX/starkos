const {chromium}=require('/home/claude/.npm-global/lib/node_modules/playwright');
(async()=>{const br=await chromium.launch();
for(const [nome,url] of [['antes (1.4.7)','http://127.0.0.1:8794/#menu-rapido&id=x&cor=rosa&frente=Navegador&frente_app=navegador'],
                         ['depois (patch)','http://127.0.0.1:8793/?gf=1797700000#menu-rapido&id=x&cor=rosa&frente=Navegador&frente_app=navegador']]){
 const pg=await br.newPage({viewport:{width:960,height:540}});
 const cdp=await pg.context().newCDPSession(pg);await cdp.send('Emulation.setCPUThrottlingRate',{rate:6});
 // a foto pelo <img> chega devagar (como no PC com grim recem gravado)
 await pg.route('**/api/guide-fundo.png*',async r=>{await new Promise(z=>setTimeout(z,700));r.continue()});
 const quadros=[];await cdp.send('Page.enable');
 cdp.on('Page.screencastFrame',async f=>{quadros.push({t:Date.now(),d:f.data});await cdp.send('Page.screencastFrameAck',{sessionId:f.sessionId}).catch(()=>{})});
 await cdp.send('Page.startScreencast',{format:'jpeg',quality:60,everyNthFrame:1});
 const t0=Date.now();await pg.goto(url,{waitUntil:'commit'});await pg.waitForTimeout(2500);
 await cdp.send('Page.stopScreencast');
 require('fs').mkdirSync('q',{recursive:true});
 const res=[];for(const [i,q] of quadros.entries()){const f='q/'+nome.split(' ')[0]+'_'+i+'.jpg';require('fs').writeFileSync(f,Buffer.from(q.d,'base64'));res.push([q.t-t0,f])}
 console.log(nome,JSON.stringify(res.map(r=>r[0])));require('fs').writeFileSync('q/'+nome.split(' ')[0]+'.json',JSON.stringify(res));await pg.close()}
await br.close()})();
