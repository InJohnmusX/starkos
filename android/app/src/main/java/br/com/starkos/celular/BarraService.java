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
import android.graphics.Bitmap;
import android.os.Handler;
import android.os.Looper;
import java.io.File;
import java.io.FileOutputStream;

// Barra de botões do StarkOS: fica por cima da barra de botões do Android, com o visual do StarkOS.
// Voltar = voltar · S = tela inicial do StarkOS · Cartões = trocar de app do StarkOS.
// Só aperta esses 3 botões: não lê nada do que aparece na tela.
public class BarraService extends AccessibilityService {
    WindowManager wm; Barra barra; WindowManager.LayoutParams lp; Topo cima; WindowManager.LayoutParams lpc;
    boolean navVisivel = true, topoVisivel = true, starkNaFrente = false;
    boolean escondidaJogo = false;
    String appNaFrente = null; long tFoto = 0;
    final Handler h = new Handler(Looper.getMainLooper());
    // fotos dos apps abertos (pra tela de trocar de app): só se o usuário ligar nos Ajustes; ficam só no celular
    boolean fotosLigadas() { return getSharedPreferences("stark", MODE_PRIVATE).getBoolean("fotos", false); }
    int corBarra = 0xff05091a, corTopo = 0xff05091a; // cor do app embaixo e em cima: as barras do StarkOS se misturam com o app
    void tiraFoto(Runnable depois) {
        final String p = appNaFrente;
        // a cor do app é pega sempre (pras barras se misturarem com ele); a foto só é guardada se "Fotos dos apps" estiver ligado
        final boolean salvar = fotosLigadas();
        if (Build.VERSION.SDK_INT < 30 || p == null || System.currentTimeMillis() - tFoto < 400) { if (depois != null) depois.run(); return; }
        tFoto = System.currentTimeMillis();
        final boolean[] feito = { false };
        final Runnable fim = () -> { if (!feito[0]) { feito[0] = true; if (depois != null) depois.run(); } };
        h.postDelayed(fim, 450); // nunca segura o botão por mais que isso
        try {
            takeScreenshot(0, getMainExecutor(), new TakeScreenshotCallback() {
                @Override public void onSuccess(ScreenshotResult r) {
                    new Thread(() -> {
                        try {
                            Bitmap hw = Bitmap.wrapHardwareBuffer(r.getHardwareBuffer(), r.getColorSpace());
                            if (hw != null) {
                                Bitmap sw = hw.copy(Bitmap.Config.ARGB_8888, false);
                                int W = sw.getWidth(), H = sw.getHeight(), topo = alturaTopo(), baixo = alturaBarra();
                                // cores do app logo acima da barra de baixo e logo abaixo da barra de cima
                                final int cb = media(sw, H - baixo - 3), ct = media(sw, topo + 3);
                                h.post(() -> { corBarra = cb; corTopo = ct; if (barra != null) barra.invalidate(); if (cima != null) cima.invalidate(); });
                                // foto sem as barras de cima e de baixo, em boa resolução
                                if (salvar) {
                                int y0 = Math.min(topo, H / 4), alt = Math.max(1, H - y0 - Math.min(baixo, H / 4));
                                Bitmap corte = Bitmap.createBitmap(sw, 0, y0, W, alt);
                                float esc = Math.min(1f, 720f / W);
                                Bitmap pq = Bitmap.createScaledBitmap(corte, Math.round(W * esc), Math.round(alt * esc), true);
                                File d = new File(getFilesDir(), "fotos"); d.mkdirs();
                                File tmp = new File(d, p + ".tmp");
                                try (FileOutputStream o = new FileOutputStream(tmp)) { pq.compress(Bitmap.CompressFormat.JPEG, 88, o); }
                                tmp.renameTo(new File(d, p + ".jpg"));
                                corte.recycle(); pq.recycle();
                                }
                                sw.recycle();
                            }
                            r.getHardwareBuffer().close();
                        } catch (Exception e) {}
                        h.post(fim); // só segue depois que a foto foi salva (a tela de trocar de app já mostra ela)
                    }).start();
                }
                @Override public void onFailure(int c) { h.post(fim); }
            });
        } catch (Exception e) { fim.run(); }
    }
    static int media(Bitmap b, int y) {
        y = Math.max(0, Math.min(b.getHeight() - 1, y)); long r = 0, g = 0, bl = 0; int n = 0;
        for (int x = 0; x < b.getWidth(); x += Math.max(1, b.getWidth() / 40)) { int c = b.getPixel(x, y); r += (c >> 16) & 255; g += (c >> 8) & 255; bl += c & 255; n++; }
        return 0xff000000 | ((int) (r / n) << 16) | ((int) (g / n) << 8) | (int) (bl / n);
    }
    static boolean clara(int c) { return (((c >> 16) & 255) * 299 + ((c >> 8) & 255) * 587 + (c & 255) * 114) / 1000 > 150; }
    int alturaTopo() { int id = getResources().getIdentifier("status_bar_height", "dimen", "android"); return id > 0 ? getResources().getDimensionPixelSize(id) : Math.round(24 * getResources().getDisplayMetrics().density); }
    final Runnable fotoDeTempos = new Runnable() { @Override public void run() { if (appNaFrente != null && barra != null && barra.isShown()) tiraFoto(null); h.postDelayed(this, 4000); } };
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
        if (Build.VERSION.SDK_INT >= 30) { lp.setFitInsetsTypes(0); lp.setFitInsetsSides(0); } // fica em cima da barra do Android, não acima dela
        if (Build.VERSION.SDK_INT >= 28) lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        try { wm.addView(barra, lp); } catch (Exception e) {}
        // barra de cima do StarkOS (hora, bateria, internet): puxar pra baixo abre as notificações
        cima = new Topo(this);
        lpc = new WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT, alturaTopo(),
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT);
        lpc.gravity = Gravity.TOP;
        if (Build.VERSION.SDK_INT >= 30) { lpc.setFitInsetsTypes(0); lpc.setFitInsetsSides(0); } // em cima da barra de cima do Android, não embaixo dela
        if (Build.VERSION.SDK_INT >= 28) lpc.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        try { wm.addView(cima, lpc); } catch (Exception e) {}
        // tela cheia (vídeo, jogo): quando o Android esconde as barras dele, as do StarkOS somem junto
        if (Build.VERSION.SDK_INT >= 30) barra.setOnApplyWindowInsetsListener((v, ins) -> {
            navVisivel = ins.isVisible(android.view.WindowInsets.Type.navigationBars());
            topoVisivel = ins.isVisible(android.view.WindowInsets.Type.statusBars());
            h.post(this::atualiza); return ins;
        });
        android.content.IntentFilter f = new android.content.IntentFilter(Intent.ACTION_TIME_TICK); f.addAction(Intent.ACTION_BATTERY_CHANGED);
        registerReceiver(relogio, f);
        criaSom();
        atualiza();
        h.postDelayed(fotoDeTempos, 5000);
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
    void toca() { Sons.toca("clique"); }

    // deitado (jogos e vídeos) a barra do Android fica do lado: a do StarkOS se esconde
    void atualiza() {
        if (barra == null) return;
        boolean deitado = getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        barra.setVisibility(deitado || escondidaJogo || !navVisivel ? View.GONE : View.VISIBLE);
        if (cima != null) cima.setVisibility(deitado || escondidaJogo || !topoVisivel || starkNaFrente ? View.GONE : View.VISIBLE);
    }
    final android.content.BroadcastReceiver relogio = new android.content.BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            if (Intent.ACTION_BATTERY_CHANGED.equals(i.getAction())) { int lv = i.getIntExtra(android.os.BatteryManager.EXTRA_LEVEL, -1), sc = i.getIntExtra(android.os.BatteryManager.EXTRA_SCALE, 100); bat = lv < 0 ? -1 : Math.round(lv * 100f / sc); carregando = i.getIntExtra(android.os.BatteryManager.EXTRA_PLUGGED, 0) != 0; }
            if (cima != null) cima.invalidate();
        }
    };
    int bat = -1; boolean carregando = false;
    @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); if (lp != null) { lp.height = alturaBarra(); try { wm.updateViewLayout(barra, lp); } catch (Exception e) {} } if (lpc != null) { lpc.height = alturaTopo(); try { wm.updateViewLayout(cima, lpc); } catch (Exception e) {} } atualiza(); }

    @Override public void onAccessibilityEvent(AccessibilityEvent e) {
        if (e.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED || e.getPackageName() == null) return;
        String p = e.getPackageName().toString();
        if (p.equals("com.android.systemui")) return;
        boolean ehApp = !p.equals(getPackageName()) && getPackageManager().getLaunchIntentForPackage(p) != null;
        appNaFrente = ehApp ? p : null;
        starkNaFrente = p.equals(getPackageName());
        if (starkNaFrente) { corBarra = 0xff05091a; corTopo = 0xff05091a; barra.invalidate(); }
        else if (ehApp) h.postDelayed(() -> tiraFoto(null), 700); // pega a cor do app que acabou de abrir
        boolean jogo = false;
        try { ApplicationInfo ai = getPackageManager().getApplicationInfo(p, 0); jogo = Build.VERSION.SDK_INT >= 26 && ai.category == ApplicationInfo.CATEGORY_GAME; } catch (Exception x) {}
        escondidaJogo = jogo; atualiza();
    }
    @Override public void onInterrupt() {}
    @Override public void onDestroy() { h.removeCallbacks(fotoDeTempos); try { unregisterReceiver(relogio); } catch (Exception e) {} try { if (cima != null) wm.removeView(cima); } catch (Exception e) {} try { if (barra != null) wm.removeView(barra); } catch (Exception e) {} if (clique != null) clique.release(); super.onDestroy(); }

    void aperta(int qual, boolean longo) {
        toca();
        tiraFoto(() -> fazer(qual, longo)); // guarda a última imagem do app antes de sair dele
    }
    void fazer(int qual, boolean longo) {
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
            fundo.setColor(corBarra); boolean cl = clara(corBarra); traco.setColor(cl ? 0xff1a2340 : 0xffdbe4ff); cheio.setColor(cl ? 0xff0a1530 : 0xffffffff); letra.setColor(cl ? 0xffffffff : 0xff0a1530); brilho.setColor(cl ? 0x22000000 : 0x33ffffff);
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

    class Topo extends View {
        final Paint fundo = new Paint(), txt = new Paint(Paint.ANTI_ALIAS_FLAG), tr = new Paint(Paint.ANTI_ALIAS_FLAG), ch = new Paint(Paint.ANTI_ALIAS_FLAG);
        float y0 = 0;
        Topo(Context c) {
            super(c); float d = getResources().getDisplayMetrics().density;
            txt.setTextSize(13.5f * d); txt.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
            tr.setStyle(Paint.Style.STROKE); tr.setStrokeWidth(1.6f * d); tr.setStrokeCap(Paint.Cap.ROUND);
        }
        @Override protected void onDraw(Canvas c) {
            float d = getResources().getDisplayMetrics().density, H = getHeight(), W = getWidth(), cy = H / 2f;
            fundo.setColor(corTopo); c.drawRect(0, 0, W, H, fundo);
            int cor = clara(corTopo) ? 0xff0a1530 : 0xffffffff; txt.setColor(cor); tr.setColor(cor); ch.setColor(cor);
            String hora = new java.text.SimpleDateFormat("HH:mm", java.util.Locale.getDefault()).format(new java.util.Date());
            txt.setTextAlign(Paint.Align.LEFT); c.drawText(hora, 18 * d, cy + txt.getTextSize() * .36f, txt);
            // bateria
            float bx = W - 18 * d - 22 * d; RectF r = new RectF(bx, cy - 5.5f * d, bx + 20 * d, cy + 5.5f * d);
            c.drawRoundRect(r, 3 * d, 3 * d, tr); c.drawLine(r.right + 2 * d, cy - 2 * d, r.right + 2 * d, cy + 2 * d, tr);
            if (bat >= 0) c.drawRoundRect(new RectF(r.left + 2.5f * d, r.top + 2.5f * d, r.left + 2.5f * d + (r.width() - 5 * d) * bat / 100f, r.bottom - 2.5f * d), 1.5f * d, 1.5f * d, ch);
            txt.setTextAlign(Paint.Align.RIGHT); txt.setTextSize(12 * d);
            String pct = bat >= 0 ? bat + "%" + (carregando ? " ⚡" : "") : "";
            c.drawText(pct, bx - 6 * d, cy + txt.getTextSize() * .36f, txt);
            float wx = bx - 6 * d - txt.measureText(pct) - 18 * d; // wi-fi (arcos)
            for (int k = 1; k <= 3; k++) { float rr = k * 3.4f * d; c.drawArc(new RectF(wx - rr, cy + 4 * d - rr, wx + rr, cy + 4 * d + rr), 225, 90, false, tr); }
            txt.setTextSize(13.5f * d);
        }
        boolean abriu = false;
        @Override public boolean onTouchEvent(MotionEvent e) { // tocar ou puxar pra baixo: abre as notificações do Android
            if (e.getAction() == MotionEvent.ACTION_DOWN) { y0 = e.getY(); abriu = false; return true; }
            boolean puxou = e.getAction() == MotionEvent.ACTION_MOVE && e.getY() - y0 > 12 * getResources().getDisplayMetrics().density;
            if (!abriu && (puxou || e.getAction() == MotionEvent.ACTION_UP)) { abriu = true; Sons.toca("clique"); performGlobalAction(GLOBAL_ACTION_NOTIFICATIONS); }
            return true;
        }
    }
}
