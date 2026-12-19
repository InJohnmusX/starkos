const {chromium}=require('/home/claude/.npm-global/lib/node_modules/playwright');
(async()=>{const br=await chromium.launch();
for(const [port,nome] of [[8791,'lig'],[8792,'des']]){const pg=await br.newPage({viewport:{width:1920,height:1080}});
const errs=[];pg.on('pageerror',e=>errs.push(String(e)));
await pg.goto('http://127.0.0.1:'+port+'/');await pg.waitForTimeout(4000);
await pg.evaluate(()=>document.getElementById('abertura')?.remove());await pg.waitForTimeout(300);
console.log(nome,'selo on:',await pg.evaluate(()=>document.getElementById('seloAcesso').classList.contains('on')),
 'focaveis com selo:',await pg.evaluate(()=>document.querySelectorAll('#seloAcesso [data-foc],#seloAcesso.foc').length),errs.slice(0,3));
await pg.screenshot({path:'selo-home-'+nome+'.jpg'});
// janela da Guide com acesso=1 no hash (1o quadro, antes do fetch)
const g=await br.newPage({viewport:{width:1920,height:1080}});
await g.route('**/api/acesso-remoto/selo',r=>new Promise(()=>{})); // segura o fetch: so o hash vale
await g.goto('http://127.0.0.1:'+port+'/#menu-rapido&id=x&cor=rosa&frente=Discord&acesso='+(nome=='lig'?1:0));await g.waitForTimeout(2500);
console.log(nome,'guide 1o quadro selo:',await g.evaluate(()=>document.getElementById('seloAcesso').classList.contains('on')));
await g.screenshot({path:'selo-guide-'+nome+'.jpg'});await g.close();await pg.close()}
await br.close()})();
