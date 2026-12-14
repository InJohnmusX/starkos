package br.com.starkos.celular;

import android.accessibilityservice.AccessibilityService;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.os.Build;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;

// Barra de botões do StarkOS: fica por cima da barra de botões do Android, com o visual do StarkOS.
// Voltar = voltar · S = tela inicial do StarkOS · Cartões = trocar de app do StarkOS.
// Só aperta esses 3 botões: não lê nada do que aparece na tela.
public class BarraService extends AccessibilityService {
    WindowManager wm; Barra barra; WindowManager.LayoutParams lp;
    boolean escondidaJogo = false;
    AudioTrack clique;

    @Override protected void onServiceConnected() {
        wm = (WindowManager) getSystemService(WINDOW_SERVICE);
        barra = new Barra(this);
        int alt = alturaBarra();
        lp = new WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT, alt,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.BOTTOM;
        if (Build.VERSION.SDK_INT >= 28) lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        try { wm.addView(barra, lp); } catch (Exception e) {}
        criaSom();
        atualiza();
    }

    int alturaBarra() {
        int id = getResources().getIdentifier("navigation_bar_height", "dimen", "android");
        int h = id > 0 ? getResources().getDimensionPixelSize(id) : 0;
        return Math.max(h, Math.round(48 * getResources().getDisplayMetrics().density));
    }

    // som curtinho de clique (o mesmo tom da tela do StarkOS)
    void criaSom() {
        try {
            int sr = 44100, n = sr * 60 / 1000; short[] b = new short[n];
            for (int i = 0; i < n; i++) { double t = (double) i / sr, f = 900 + 900 * t / 0.06, env = Math.exp(-t * 55); b[i] = (short) (Math.sin(2 * Math.PI * f * t) * env * 7000); }
            clique = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(sr).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setBufferSizeInBytes(n * 2).setTransferMode(AudioTrack.MODE_STATIC).build();
            clique.write(b, 0, n);
        } catch (Exception e) { clique = null; }
    }
    void toca() { try { if (clique != null) { clique.stop(); clique.setPlaybackHeadPosition(0); clique.play(); } } catch (Exception e) {} }

    // deitado (jogos e vídeos) a barra do Android fica do lado: a do StarkOS se esconde
    void atualiza() {
        if (barra == null) return;
        boolean deitado = getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        barra.setVisibility(deitado || escondidaJogo ? View.GONE : View.VISIBLE);
    }
    @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); if (lp != null) { lp.height = alturaBarra(); try { wm.updateViewLayout(barra, lp); } catch (Exception e) {} } atualiza(); }

    @Override public void onAccessibilityEvent(AccessibilityEvent e) {
        if (e.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED || e.getPackageName() == null) return;
        String p = e.getPackageName().toString();
        if (p.equals("com.android.systemui")) return;
        boolean jogo = false;
        try { ApplicationInfo ai = getPackageManager().getApplicationInfo(p, 0); jogo = Build.VERSION.SDK_INT >= 26 && ai.category == ApplicationInfo.CATEGORY_GAME; } catch (Exception x) {}
        escondidaJogo = jogo; atualiza();
    }
    @Override public void onInterrupt() {}
    @Override public void onDestroy() { try { if (barra != null) wm.removeView(barra); } catch (Exception e) {} if (clique != null) clique.release(); super.onDestroy(); }

    void aperta(int qual, boolean longo) {
        toca();
        if (qual == 0) performGlobalAction(GLOBAL_ACTION_BACK);
        else if (qual == 1) performGlobalAction(GLOBAL_ACTION_HOME);
        else if (longo) performGlobalAction(GLOBAL_ACTION_RECENTS); // segurar: a tela do próprio Android
        else {
            Intent i = new Intent(this, MainActivity.class); i.setAction("br.com.starkos.TROCAR");
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
            try { startActivity(i); } catch (Exception e) { performGlobalAction(GLOBAL_ACTION_RECENTS); }
        }
    }

    class Barra extends View {
        final Paint fundo = new Paint(Paint.ANTI_ALIAS_FLAG), traco = new Paint(Paint.ANTI_ALIAS_FLAG), cheio = new Paint(Paint.ANTI_ALIAS_FLAG), letra = new Paint(Paint.ANTI_ALIAS_FLAG), brilho = new Paint(Paint.ANTI_ALIAS_FLAG);
        int apertado = -1; float anim = 0; long t0 = 0; boolean longo = false;
        final Runnable seguraR = () -> { longo = true; if (apertado >= 0) { performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); aperta(apertado, true); apertado = -1; invalidate(); } };
        Barra(Context c) {
            super(c);
            float d = getResources().getDisplayMetrics().density;
            fundo.setColor(0xff05091a);
            traco.setColor(0xffdbe4ff); traco.setStyle(Paint.Style.STROKE); traco.setStrokeWidth(2.2f * d); traco.setStrokeCap(Paint.Cap.ROUND); traco.setStrokeJoin(Paint.Join.ROUND);
            cheio.setColor(0xffffffff);
            letra.setColor(0xff0a1530); letra.setTextAlign(Paint.Align.CENTER); letra.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD)); letra.setTextSize(15 * d);
            brilho.setColor(0x33ffffff);
        }
        float cx(int i) { return getWidth() * (i == 0 ? 0.22f : i == 1 ? 0.5f : 0.78f); }
        @Override protected void onDraw(Canvas c) {
            float d = getResources().getDisplayMetrics().density, h = getHeight(), cy = h / 2f, r = 11 * d;
            c.drawRect(0, 0, getWidth(), h, fundo);
            if (apertado >= 0) { float k = Math.min(1f, (System.currentTimeMillis() - t0) / 140f); brilho.setAlpha((int) (70 * k)); c.drawCircle(cx(apertado), cy, (14 + 8 * k) * d, brilho); if (k < 1) postInvalidateOnAnimation(); }
            // voltar: seta
            Path p = new Path(); float x = cx(0);
            p.moveTo(x + r * .45f, cy - r * .8f); p.lineTo(x - r * .55f, cy); p.lineTo(x + r * .45f, cy + r * .8f); c.drawPath(p, traco);
            // início: bolinha com o S do StarkOS
            c.drawCircle(cx(1), cy, r * 1.05f, cheio);
            c.drawText("S", cx(1), cy + letra.getTextSize() * .36f, letra);
            // trocar de app: cartões
            x = cx(2);
            c.drawRoundRect(new RectF(x - r * .85f, cy - r * .7f, x + r * .45f, cy + r * .8f), 3 * d, 3 * d, traco);
            c.drawLine(x + r * .85f, cy - r * .45f, x + r * .85f, cy + r * .55f, traco);
        }
        @Override public boolean onTouchEvent(MotionEvent e) {
            if (e.getAction() == MotionEvent.ACTION_DOWN) {
                float x = e.getX() / getWidth(); apertado = x < 0.36f ? 0 : x < 0.64f ? 1 : 2; t0 = System.currentTimeMillis(); longo = false;
                performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY); invalidate();
                if (apertado == 2) postDelayed(seguraR, 500);
                return true;
            }
            if (e.getAction() == MotionEvent.ACTION_UP) { removeCallbacks(seguraR); if (apertado >= 0 && !longo) aperta(apertado, false); apertado = -1; invalidate(); return true; }
            if (e.getAction() == MotionEvent.ACTION_CANCEL) { removeCallbacks(seguraR); apertado = -1; invalidate(); }
            return true;
        }
    }
}
