// Grava a tela (com o som do PC) em vídeo
const S = window.stark;
let rec = null;
S.onRecStart(async o => {
  try {
    // resolução e fps da própria tela (1080p 60 numa TV Full HD)
    const video = { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: o.id, minWidth: o.w, maxWidth: o.w, minHeight: o.h, maxHeight: o.h, minFrameRate: o.fps, maxFrameRate: o.fps } };
    const loose = { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: o.id, maxWidth: o.w, maxHeight: o.h, maxFrameRate: o.fps } };
    let stream = null;
    // tenta com som; se não der, sem som; se a tela não aceitar o tamanho exato, tenta sem exigir
    for (const c of [{ audio: { mandatory: { chromeMediaSource: 'desktop' } }, video }, { audio: { mandatory: { chromeMediaSource: 'desktop' } }, video: loose }, { audio: false, video: loose }]) {
      try { stream = await navigator.mediaDevices.getUserMedia(c); break; } catch (e) {}
    }
    if (!stream) throw new Error('não deu pra capturar a tela');
    // H.264 usa a placa de vídeo (não trava); VP8 é o reserva
    const type = ['video/webm;codecs=h264,opus', 'video/webm;codecs=h264', 'video/webm;codecs=vp8,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    const bits = Math.round(o.w * o.h * o.fps * 0.15);
    rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Math.max(8000000, Math.min(40000000, bits)) });
    rec.ondataavailable = async e => { if (e.data && e.data.size) S.recChunk(new Uint8Array(await e.data.arrayBuffer())); };
    rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); setTimeout(() => S.recEnd(), 500); };
    rec.start(1000);
  } catch (e) { S.recError(String(e && e.message || e)); }
});
S.onRecStop(() => { if (rec && rec.state !== 'inactive') rec.stop(); else S.recEnd(); });
