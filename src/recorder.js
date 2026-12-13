// Grava a tela (com o som do PC) em vídeo
const S = window.stark;
let rec = null;
S.onRecStart(async o => {
  try {
    // resolução e fps da própria tela (1080p 60 numa TV Full HD)
    const video = { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: o.id, minWidth: o.w, maxWidth: o.w, minHeight: o.h, maxHeight: o.h, minFrameRate: o.fps, maxFrameRate: o.fps } };
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { mandatory: { chromeMediaSource: 'desktop' } }, video }); }
    catch (e) { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video }); }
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
