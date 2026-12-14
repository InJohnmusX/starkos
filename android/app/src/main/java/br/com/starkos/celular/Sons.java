package br.com.starkos.celular;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import java.util.HashMap;
import java.util.Map;

// Sons de navegação do StarkOS (os mesmos tons do PC), feitos na hora e guardados
public class Sons {
    static final Map<String, AudioTrack> cache = new HashMap<>();
    static final Map<String, double[]> TONS = new HashMap<>();
    static {
        // f1, f2, volume, duração (s)
        TONS.put("mover", new double[] { 1250, 1250, .30, .06 });
        TONS.put("ok", new double[] { 700, 1300, .45, .12 });
        TONS.put("voltar", new double[] { 700, 380, .40, .10 });
        TONS.put("abrir", new double[] { 520, 1560, .50, .22 });
        TONS.put("erro", new double[] { 300, 200, .40, .12 });
        TONS.put("instalou", new double[] { 660, 1320, .45, .30 });
        TONS.put("saiu", new double[] { 700, 220, .45, .35 });
        TONS.put("clique", new double[] { 900, 1800, .35, .06 });
    }
    static synchronized void toca(String tipo) {
        try {
            AudioTrack a = cache.get(tipo);
            if (a == null) {
                double[] p = TONS.get(tipo); if (p == null) p = TONS.get("ok");
                int sr = 44100, n = (int) (sr * p[3]); short[] b = new short[n];
                double fase = 0;
                for (int i = 0; i < n; i++) {
                    double t = (double) i / sr, k = t / p[3], f = p[0] * Math.pow(p[1] / p[0], Math.min(1, k / .8));
                    fase += 2 * Math.PI * f / sr;
                    double env = Math.min(1, t / .008) * Math.exp(-k * 4.5);
                    b[i] = (short) (Math.sin(fase) * env * p[2] * 26000);
                }
                a = new AudioTrack.Builder()
                    .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                    .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(sr).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                    .setBufferSizeInBytes(n * 2).setTransferMode(AudioTrack.MODE_STATIC).build();
                a.write(b, 0, n); cache.put(tipo, a);
            }
            a.stop(); a.setPlaybackHeadPosition(0); a.play();
        } catch (Exception e) {}
    }
}
