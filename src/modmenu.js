// Mod Menu estilo jogo (LB+RB / RB+X): painel compacto sobre o proprio jogo.
const S = window.stark; const $ = id => document.getElementById(id);
let focused = null, on = new Set(), pausado = false;
function beep(f){try{const ac=beep.ac||(beep.ac=new AudioContext()),t=ac.currentTime,o=ac.createOscillator(),g=ac.createGain();o.frequency.value=f;g.gain.setValueAtTime(.12,t);g.gain.exponentialRampToValueAtTime(.0001,t+.1);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+.12)}catch(e){}}
const navs=()=>[...document.querySelectorAll('.nav')].filter(e=>e.offsetParent!==null);
function setFocus(el){if(focused)focused.classList.remove('focus');focused=el;if(el){el.classList.add('focus');el.focus({preventScroll:true});el.scrollIntoView({block:'nearest'})}}
function render(st, focoA){
  if(!st||st.erro){$('msg').innerHTML='<div class="msg">Não deu pra ler o Mod Menu agora.</div>';return}
  on=new Set(st.on||[]); pausado=!!st.pausado;
  $('msg').innerHTML=st.msg?'<div class="msg">'+String(st.msg).replace(/</g,'&lt;')+'</div>':'';
  $('list').innerHTML=(st.cheats||[]).map(c=>'<button class="row nav'+(on.has(c.id)?' on':'')+'" data-a="mod:'+c.id+'"><span class="tx"><b>'+c.nome+'</b><span>'+(on.has(c.id)?'Ligado':'Desligado')+' · selo: '+c.selo+(c.pendenteReiniciar?' · desliga de vez ao reiniciar':'')+'</span></span><span class="pill">'+(on.has(c.id)?'Desligar':'Ligar')+'</span></button>').join('')
    +(st.skins||[]).map(k=>'<button class="row nav" data-a="skin:'+k.id+'"><span class="tx"><b>'+k.nome+'</b><span>Traje/skin · selo: a testar</span></span><span class="pill">Usar</span></button>').join('');
  document.querySelector('[data-a="pausar"]').textContent=pausado?'Retomar cheats':'Pausar cheats (cena / Hydra)';
  setFocus((focoA&&document.querySelector('[data-a="'+focoA+'"]'))||navs()[0]);
}
async function act(a){beep(900);
  try{
    if(a==='modoff')return render(await S.modGow('desligar'),'modoff');
    if(a==='pausar')return render(await S.modGow(pausado?'retomar':'pausar'),'pausar');
    if(a.startsWith('mod:')){const id=a.slice(4);on.has(id)?on.delete(id):on.add(id);return render(await S.modGow('aplicar',[...on]),a)}
    if(a.startsWith('skin:'))return render(await S.modGow('skin',a.slice(5)),a);
  }catch(e){$('msg').innerHTML='<div class="msg">Erro: '+String(e&&e.message||e).replace(/</g,'&lt;')+'</div>'}
}
function move(dir){const list=navs();if(!list.length)return;let i=list.indexOf(focused);if(i<0)i=0;
  i=dir==='down'||dir==='right'?Math.min(list.length-1,i+1):Math.max(0,i-1);setFocus(list[i]);beep(1250)}
function onKey(k){document.body.classList.add('pad');
  if(['up','down','left','right'].includes(k))move(k);
  else if(k==='a'&&focused)act(focused.dataset.a);
  else if(k==='b')S.modGow('fechar');}
S.onPad(onKey);
document.addEventListener('keydown',e=>{const m={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',Enter:'a',Escape:'b'}[e.key];if(m){e.preventDefault();onKey(m)}});
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-a]');if(b)act(b.dataset.a)});
S.modGow('estado').then(st=>render(st));
