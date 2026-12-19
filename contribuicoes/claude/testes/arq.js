const {chromium}=require('/home/claude/.npm-global/lib/node_modules/playwright');
(async()=>{const br=await chromium.launch();const pg=await br.newPage({viewport:{width:1920,height:1080}});
const errs=[];pg.on('pageerror',e=>errs.push(String(e)));
await pg.goto('http://127.0.0.1:8790/');await pg.waitForTimeout(4000);
await pg.evaluate(()=>{try{document.getElementById('abertura')?.remove()}catch(e){}});
await pg.evaluate(()=>lancar("arquivos","Arquivos"));await pg.waitForTimeout(1500);
await pg.screenshot({path:'a1.jpg'});
const rot=()=>pg.evaluate(()=>listaItens.map(i=>i.rotulo));
console.log(await rot());
// entra em Jogos
await pg.evaluate(()=>{listaSel=listaItens.findIndex(i=>i.rotulo=="📁 Jogos");ativarLista()});await pg.waitForTimeout(1000);
console.log(await rot(), await pg.evaluate(()=>document.getElementById('listaSub').textContent));
await pg.evaluate(()=>{listaSel=listaItens.findIndex(i=>i.rotulo=="📁 PS2");ativarLista()});await pg.waitForTimeout(1000);
console.log(await rot());await pg.screenshot({path:'a2.jpg'});
await pg.evaluate(()=>apertarB("teste"));await pg.waitForTimeout(800);console.log('B ->',await rot());
await pg.evaluate(()=>apertarB("teste2"));await pg.waitForTimeout(800);console.log('B ->',await rot());
await pg.evaluate(()=>apertarB("teste3"));await pg.waitForTimeout(800);console.log('B na raiz -> overlay=',await pg.evaluate(()=>overlay));
// foto
await pg.evaluate(()=>lancar("arquivos","Arquivos"));await pg.waitForTimeout(1000);
await pg.evaluate(()=>{listaSel=listaItens.findIndex(i=>i.rotulo=="📁 Imagens");ativarLista()});await pg.waitForTimeout(1000);
await pg.evaluate(()=>{listaSel=listaItens.findIndex(i=>i.rotulo.includes("foto"));ativarLista()});await pg.waitForTimeout(800);
console.log('midia aberta:',await pg.evaluate(()=>overlay));await pg.evaluate(()=>apertarB("t4"));await pg.waitForTimeout(500);
console.log('B da foto volta para:',await pg.evaluate(()=>overlay),await rot());
console.log('erros',errs.slice(0,5));await br.close()})();
