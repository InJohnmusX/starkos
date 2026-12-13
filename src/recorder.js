// Grava a tela (com o som do PC) em vídeo
const S = window.stark;
let rec = null;
S.onRecStart(async id => {
  try {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { mandatory: { chromeMediaSource: 'desktop' } }, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: id, maxFrameRate: 30, maxWidth: 1920, maxHeight: 1080 } } });
    } catch (e) {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: id, maxFrameRate: 30, maxWidth: 1920, maxHeight: 1080 } } });
    }
    const type = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8000000 });
    rec.ondataavailable = async e => { if (e.data && e.data.size) S.recChunk(new Uint8Array(await e.data.arrayBuffer())); };
    rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); setTimeout(() => S.recEnd(), 500); };
    rec.start(1000);
  } catch (e) { S.recError(String(e && e.message || e)); }
});
S.onRecStop(() => { if (rec && rec.state !== 'inactive') rec.stop(); else S.recEnd(); });
