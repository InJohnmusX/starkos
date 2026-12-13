window.stark.onNotice(d => {
  document.getElementById('t').textContent = d.title || '';
  document.getElementById('x').textContent = d.text || '';
  document.getElementById('i').src = d.img || 'store-icon.png';
  const n = document.getElementById('n'); n.style.animation = 'none'; void n.offsetWidth; n.style.animation = '';
});
