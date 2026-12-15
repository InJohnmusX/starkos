package br.com.starkos.celular;

import android.app.Activity;
import android.app.AppOpsManager;
import android.app.role.RoleManager;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.LruCache;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.List;

// StarkOS no celular: a tela inicial é uma página (assets/index.html) e esta parte conversa com o Android
public class MainActivity extends Activity {
    static final String HOST = "starkos.local";
    WebView web; String margens = "";
    final Handler ui = new Handler(Looper.getMainLooper());
    final LruCache<String, byte[]> icones = new LruCache<>(8 * 1024 * 1024) {
        @Override protected int sizeOf(String k, byte[] v) { return v.length; }
    };

    BroadcastReceiver mudou = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            Uri d = i.getData(); String pkg = d == null ? "" : d.getSchemeSpecificPart();
            boolean saiu = Intent.ACTION_PACKAGE_REMOVED.equals(i.getAction()) && !i.getBooleanExtra(Intent.EXTRA_REPLACING, false);
            boolean trocou = i.getBooleanExtra(Intent.EXTRA_REPLACING, false);
            if (!saiu) icones.remove(pkg); // ao desinstalar, o ícone fica guardado pra animação
            if (Intent.ACTION_PACKAGE_REMOVED.equals(i.getAction()) && trocou) return; // atualização: vem um "instalado" logo depois
            String acao = saiu ? "saiu" : Intent.ACTION_PACKAGE_ADDED.equals(i.getAction()) ? (trocou ? "atualizou" : "entrou") : "mudou";
            js("window.appsMudaram && appsMudaram('" + acao + "','" + pkg.replace("'", "") + "')");
        }
    };

    File erroFile() { return new File(getFilesDir(), "ultimo-erro.txt"); }
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        // se o StarkOS fechar sozinho, guarda o motivo pra mostrar na próxima vez
        final Thread.UncaughtExceptionHandler antes = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            try (FileOutputStream o = new FileOutputStream(erroFile())) { o.write(android.util.Log.getStackTraceString(e).getBytes("UTF-8")); } catch (Exception x) {}
            if (antes != null) antes.uncaughtException(t, e);
        });
        Window w = getWindow();
        w.setStatusBarColor(0xff05091a); w.setNavigationBarColor(0xff05091a);
        try { // a tela no máximo de quadros por segundo que o celular aguenta, na resolução dele
            if (Build.VERSION.SDK_INT >= 23) {
                android.view.Display dsp = getWindowManager().getDefaultDisplay(); android.view.Display.Mode atual = dsp.getMode(), melhor = atual;
                for (android.view.Display.Mode md : dsp.getSupportedModes())
                    if (md.getPhysicalWidth() == atual.getPhysicalWidth() && md.getPhysicalHeight() == atual.getPhysicalHeight() && md.getRefreshRate() > melhor.getRefreshRate()) melhor = md;
                WindowManager.LayoutParams lp0 = w.getAttributes(); lp0.preferredDisplayModeId = melhor.getModeId(); lp0.preferredRefreshRate = melhor.getRefreshRate(); w.setAttributes(lp0);
            }
        } catch (Exception e) {}
        try { if (Build.VERSION.SDK_INT >= 28) { WindowManager.LayoutParams lp = w.getAttributes(); lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES; w.setAttributes(lp); } } catch (Exception e) {}
        web = new WebView(this);
        web.setBackgroundColor(0xff05091a);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Ponte(), "Stark");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String p = u.getPath() == null ? "/" : u.getPath();
                try {
                    if (p.startsWith("/icone/")) {
                        byte[] png = icone(p.substring(7));
                        if (png == null) return new WebResourceResponse("text/plain", "utf-8", 404, "nao achei", null, null);
                        return new WebResourceResponse("image/png", null, new ByteArrayInputStream(png));
                    }
                    if (p.equals("/papel")) return servePapel(r);
                    if (p.startsWith("/foto/")) {
                        File f = new File(new File(getFilesDir(), "fotos"), p.substring(6).replace("/", "") + ".jpg");
                        if (!f.exists()) return new WebResourceResponse("text/plain", "utf-8", 404, "nada", null, null);
                        return new WebResourceResponse("image/jpeg", null, new FileInputStream(f));
                    }
                    if (p.equals("/")) p = "/index.html";
                    InputStream in = getAssets().open(p.substring(1));
                    return new WebResourceResponse(mime(p), "utf-8", in);
                } catch (Exception e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "nao achei", null, null);
                }
            }
            @Override public void onPageFinished(WebView v, String u) { if (!margens.isEmpty()) js(margens); v.requestApplyInsets(); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (HOST.equals(r.getUrl().getHost())) return false;
                abrirLinkFora(r.getUrl().toString());
                return true;
            }
        });
        setContentView(web);
        telaCheia();
        // espaço das barras do celular (de cima, câmera e de baixo): a tela do StarkOS se ajusta a cada celular
        web.setOnApplyWindowInsetsListener((v, ins) -> {
            float dd = getResources().getDisplayMetrics().density; int top = 0, bot = 0, esq = 0, dir = 0;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets g = ins.getInsets(WindowInsets.Type.navigationBars() | WindowInsets.Type.displayCutout());
                android.graphics.Insets st = ins.getInsets(WindowInsets.Type.statusBars());
                top = Math.max(g.top, st.top); bot = g.bottom; esq = g.left; dir = g.right;
            } else { top = ins.getSystemWindowInsetTop(); bot = ins.getSystemWindowInsetBottom(); esq = ins.getSystemWindowInsetLeft(); dir = ins.getSystemWindowInsetRight(); }
            margens = "document.documentElement.style.setProperty('--topo','" + Math.round(top / dd) + "px');document.documentElement.style.setProperty('--baixo','" + Math.round(bot / dd) + "px');document.documentElement.style.setProperty('--esq','" + Math.round(esq / dd) + "px');document.documentElement.style.setProperty('--dir','" + Math.round(dir / dd) + "px')";
            js(margens);
            return ins;
        });
        web.loadUrl("https://" + HOST + "/index.html" + ("br.com.starkos.TROCAR".equals(getIntent().getAction()) ? "#trocar" : ""));
        IntentFilter f = new IntentFilter();
        f.addAction(Intent.ACTION_PACKAGE_ADDED); f.addAction(Intent.ACTION_PACKAGE_REMOVED); f.addAction(Intent.ACTION_PACKAGE_CHANGED);
        f.addDataScheme("package");
        registerReceiver(mudou, f);
        // downloads da Play Store (e de qualquer loja): mostra o progresso na tela inicial, igual a aba Downloads do PC
        try { getPackageManager().getPackageInstaller().registerSessionCallback(sessoes, ui); } catch (Exception e) {}
    }

    final Map<Integer, String> sessaoPkg = new HashMap<>();
    PackageInstaller.SessionCallback sessoes = new PackageInstaller.SessionCallback() {
        void manda(int id, float prog, String estado) {
            try {
                PackageInstaller.SessionInfo si = getPackageManager().getPackageInstaller().getSessionInfo(id);
                String pkg = si != null && si.getAppPackageName() != null ? si.getAppPackageName() : sessaoPkg.get(id);
                if (pkg == null) return; sessaoPkg.put(id, pkg);
                String nome = si != null && si.getAppLabel() != null ? si.getAppLabel().toString() : "";
                if (si != null && si.getAppIcon() != null) { Bitmap bm = si.getAppIcon(); ByteArrayOutputStream o = new ByteArrayOutputStream(); bm.compress(Bitmap.CompressFormat.PNG, 100, o); icones.put(pkg, o.toByteArray()); }
                JSONObject j = new JSONObject(); j.put("p", pkg); j.put("n", nome); j.put("pct", Math.round(prog * 100)); j.put("estado", estado);
                js("window.baixando && baixando(" + j + ")");
            } catch (Exception e) {}
        }
        @Override public void onCreated(int id) { manda(id, 0, "baixando"); }
        @Override public void onBadgingChanged(int id) { manda(id, 0, "baixando"); }
        @Override public void onActiveChanged(int id, boolean a) {}
        @Override public void onProgressChanged(int id, float p) { manda(id, p, p >= 0.9f ? "instalando" : "baixando"); }
        @Override public void onFinished(int id, boolean ok) {
            String pkg = sessaoPkg.remove(id); if (pkg == null) return;
            js("window.baixando && baixando({p:'" + pkg + "',estado:'" + (ok ? "pronto" : "falhou") + "'})");
        }
    };

    void telaCheia() { // só a tela do StarkOS: sem a barra preta de cima (puxando de cima ela aparece por um tempo)
      try {
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            w.setDecorFitsSystemWindows(false);
            WindowInsetsController c = w.getInsetsController();
            if (c != null) { c.hide(WindowInsets.Type.statusBars()); c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); }
        } else {
            w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        }
      } catch (Exception e) {}
    }
    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) telaCheia(); }

    // papel de parede (foto ou vídeo) escolhido pelo usuário
    static final int PEDE_PAPEL = 11, PEDE_INICIO = 12;
    SharedPreferences prefs() { return getSharedPreferences("stark", MODE_PRIVATE); }
    File papel() { return new File(getFilesDir(), "papel.bin"); }
    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == PEDE_INICIO) { js("window.aoVoltar && aoVoltar()"); return; }
        if (req != PEDE_PAPEL || res != RESULT_OK || data == null || data.getData() == null) return;
        final Uri u = data.getData();
        js("window.aviso && aviso('Colocando o papel de parede...')");
        new Thread(() -> {
            try (InputStream in = getContentResolver().openInputStream(u); OutputStream out = new FileOutputStream(papel())) {
                byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) out.write(b, 0, n);
                String mt = getContentResolver().getType(u); if (mt == null) mt = "image/jpeg";
                prefs().edit().putString("papelTipo", mt).putLong("papelVer", System.currentTimeMillis()).apply();
                js("window.papelMudou && papelMudou()");
            } catch (Exception e) { js("window.aviso && aviso('Não deu pra usar esse arquivo')"); }
        }).start();
    }
    WebResourceResponse servePapel(WebResourceRequest r) throws Exception {
        File f = papel(); if (!f.exists()) return new WebResourceResponse("text/plain", "utf-8", 404, "nada", null, null);
        String mt = prefs().getString("papelTipo", "image/jpeg");
        long tam = f.length(); String rg = r.getRequestHeaders() == null ? null : r.getRequestHeaders().get("Range");
        Map<String, String> h = new HashMap<>(); h.put("Accept-Ranges", "bytes"); h.put("Cache-Control", "no-cache");
        if (rg != null && rg.startsWith("bytes=")) { // vídeo: o navegador pede um pedaço de cada vez
            String[] pr = rg.substring(6).split("-"); long ini = Long.parseLong(pr[0]); long fim = pr.length > 1 && !pr[1].isEmpty() ? Long.parseLong(pr[1]) : Math.min(tam - 1, ini + 2 * 1024 * 1024);
            fim = Math.min(fim, tam - 1); int len = (int) (fim - ini + 1);
            byte[] b = new byte[len]; try (RandomAccessFile raf = new RandomAccessFile(f, "r")) { raf.seek(ini); raf.readFully(b); }
            h.put("Content-Range", "bytes " + ini + "-" + fim + "/" + tam); h.put("Content-Length", String.valueOf(len));
            return new WebResourceResponse(mt, null, 206, "Partial Content", h, new ByteArrayInputStream(b));
        }
        h.put("Content-Length", String.valueOf(tam));
        return new WebResourceResponse(mt, null, 200, "OK", h, new FileInputStream(f));
    }

    // controle do PC: acha o StarkOS do PC na rede de casa e manda os botões
    final ExecutorService envio = Executors.newSingleThreadExecutor();
    Socket pc; OutputStream pcOut;
    void pcFechar() { try { if (pc != null) pc.close(); } catch (Exception e) {} pc = null; pcOut = null; }

    @Override protected void onDestroy() { try { unregisterReceiver(mudou); } catch (Exception e) {} try { getPackageManager().getPackageInstaller().unregisterSessionCallback(sessoes); } catch (Exception e) {} pcFechar(); super.onDestroy(); }
    // a Barra do StarkOS fica sempre ligada (o Android às vezes desliga ela quando o StarkOS atualiza)
    boolean temPoderesInt() { return checkSelfPermission(android.Manifest.permission.WRITE_SECURE_SETTINGS) == PackageManager.PERMISSION_GRANTED; }
    void garanteBarra() {
        try {
            if (checkSelfPermission(android.Manifest.permission.WRITE_SECURE_SETTINGS) != PackageManager.PERMISSION_GRANTED) return;
            String me = getPackageName() + "/" + BarraService.class.getName();
            String s = Settings.Secure.getString(getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
            if (s != null && s.contains(getPackageName() + "/")) return;
            Settings.Secure.putString(getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES, (s == null || s.isEmpty()) ? me : s + ":" + me);
            Settings.Secure.putInt(getContentResolver(), Settings.Secure.ACCESSIBILITY_ENABLED, 1);
        } catch (Exception e) {}
    }
    @Override protected void onResume() { super.onResume(); telaCheia(); if (prefs().getBoolean("barraQuer", false)) garanteBarra(); js("window.aoVoltar && aoVoltar()"); }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); if ("br.com.starkos.TROCAR".equals(i.getAction())) js("window.abreTrocar && abreTrocar('app')"); else js("window.botaoInicio && botaoInicio()"); } // apertou o botão de início (ou o de trocar de app da barra do StarkOS)
    @Override public void onBackPressed() { js("window.voltar && voltar()"); } // a tela inicial nunca fecha

    void js(String c) { ui.post(() -> { if (web != null) web.evaluateJavascript(c, null); }); }

    static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".jpg")) return "image/jpeg";
        return "application/octet-stream";
    }

    byte[] icone(String pkg) {
        if ("__stark__".equals(pkg)) pkg = getPackageName();
        byte[] c = icones.get(pkg); if (c != null) return c;
        try {
            Drawable d = getPackageManager().getApplicationIcon(pkg);
            int n = 192;
            Bitmap bm = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888);
            Canvas cv = new Canvas(bm); d.setBounds(0, 0, n, n); d.draw(cv);
            ByteArrayOutputStream o = new ByteArrayOutputStream(); bm.compress(Bitmap.CompressFormat.PNG, 100, o);
            c = o.toByteArray(); icones.put(pkg, c); return c;
        } catch (Exception e) { return null; }
    }

    void abrirLinkFora(String url) {
        try { Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url)); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); } catch (Exception e) {}
    }
    void abrirTela(Intent i) {
        ui.post(() -> { try { i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); } catch (Exception e) { js("window.aviso && aviso('Não deu pra abrir')"); } });
    }

    class Ponte {
        @JavascriptInterface public String apps() {
            JSONArray a = new JSONArray();
            try {
                PackageManager pm = getPackageManager();
                Intent i = new Intent(Intent.ACTION_MAIN); i.addCategory(Intent.CATEGORY_LAUNCHER);
                List<ResolveInfo> l = pm.queryIntentActivities(i, 0);
                java.util.HashSet<String> vistos = new java.util.HashSet<>();
                for (ResolveInfo r : l) {
                    String p = r.activityInfo.packageName;
                    if (p.equals(getPackageName()) || !vistos.add(p)) continue;
                    JSONObject o = new JSONObject();
                    o.put("p", p);
                    o.put("n", String.valueOf(r.loadLabel(pm)));
                    ApplicationInfo ai = r.activityInfo.applicationInfo;
                    o.put("s", (ai.flags & ApplicationInfo.FLAG_SYSTEM) != 0);
                    if (Build.VERSION.SDK_INT >= 26) o.put("c", ai.category); // 0 = jogo
                    try { o.put("t", pm.getPackageInfo(p, 0).firstInstallTime); } catch (Exception e) {}
                    a.put(o);
                }
            } catch (Exception e) {}
            return a.toString();
        }
        @JavascriptInterface public boolean abrir(String pkg) {
            Intent i = getPackageManager().getLaunchIntentForPackage(pkg);
            if (i == null) return false;
            abrirTela(i); return true;
        }
        @JavascriptInterface public void desinstalar(String pkg) { abrirTela(new Intent(Intent.ACTION_DELETE, Uri.parse("package:" + pkg))); }
        @JavascriptInterface public void info(String pkg) { abrirTela(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg))); }
        @JavascriptInterface public void ajustes(String qual) {
            String a = "wifi".equals(qual) ? Settings.ACTION_WIFI_SETTINGS : "bt".equals(qual) ? Settings.ACTION_BLUETOOTH_SETTINGS
                : "inicio".equals(qual) ? Settings.ACTION_HOME_SETTINGS : "papel".equals(qual) ? Intent.ACTION_SET_WALLPAPER : Settings.ACTION_SETTINGS;
            abrirTela(new Intent(a));
        }
        @JavascriptInterface public void loja(String busca) {
            String u = busca == null || busca.isEmpty() ? "market://search?q=jogos" : "market://search?q=" + Uri.encode(busca);
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(u));
            if (getPackageManager().resolveActivity(i, 0) == null) i = new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/search?q=" + Uri.encode(busca == null ? "jogos" : busca)));
            abrirTela(i);
        }
        @JavascriptInterface public void link(String url) { abrirLinkFora(url); }
        @JavascriptInterface public String status() {
            JSONObject o = new JSONObject();
            try {
                Intent bat = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                if (bat != null) {
                    int lv = bat.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), sc = bat.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
                    o.put("bat", lv < 0 ? -1 : Math.round(lv * 100f / sc));
                    o.put("carga", bat.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0);
                }
                ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
                Network n = cm.getActiveNetwork(); NetworkCapabilities c = n == null ? null : cm.getNetworkCapabilities(n);
                o.put("net", c == null ? "nada" : c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ? "wifi" : c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ? "dados" : "outro");
            } catch (Exception e) {}
            return o.toString();
        }
        @JavascriptInterface public String versao() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "?"; }
        }
        @JavascriptInterface public String ultimoErro() {
            try { File f = erroFile(); if (!f.exists()) return ""; byte[] d = new byte[(int) Math.min(f.length(), 4000)]; try (FileInputStream in = new FileInputStream(f)) { in.read(d); } f.delete(); return new String(d, "UTF-8"); } catch (Exception e) { return ""; }
        }
        @JavascriptInterface public boolean barraLigada() {
            String s = Settings.Secure.getString(getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
            boolean on = s != null && s.contains(getPackageName() + "/");
            return on;
        }
        @JavascriptInterface public void ligarBarra() {
            prefs().edit().putBoolean("barraQuer", true).apply();
            if (temPoderesInt()) { garanteBarra(); js("window.aoVoltar && aoVoltar()"); return; } // com os poderes extras liga sozinho
            abrirTela(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
        }
        @JavascriptInterface public void desligarBarra() {
            prefs().edit().putBoolean("barraQuer", false).apply();
            if (!temPoderesInt()) { abrirTela(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)); return; }
            try {
                String s = Settings.Secure.getString(getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES); if (s == null) return;
                StringBuilder o = new StringBuilder(); for (String x : s.split(":")) if (!x.startsWith(getPackageName() + "/") && !x.isEmpty()) { if (o.length() > 0) o.append(':'); o.append(x); }
                Settings.Secure.putString(getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES, o.toString());
            } catch (Exception e) {}
        }
        // atualização: baixa dentro do próprio StarkOS e abre o instalador sozinho (antes abria o navegador e parecia que nada acontecia)
        @JavascriptInterface public void atualizar(String url, String versao) {
            try {
                android.app.DownloadManager dm = (android.app.DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                File velho = new File(getExternalFilesDir(android.os.Environment.DIRECTORY_DOWNLOADS), "StarkOS-" + versao + ".apk"); velho.delete();
                android.app.DownloadManager.Request r = new android.app.DownloadManager.Request(Uri.parse(url));
                r.setTitle("StarkOS " + versao); r.setDescription("Atualização do StarkOS");
                r.setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                r.setDestinationInExternalFilesDir(MainActivity.this, android.os.Environment.DIRECTORY_DOWNLOADS, "StarkOS-" + versao + ".apk");
                r.setMimeType("application/vnd.android.package-archive");
                final long id = dm.enqueue(r);
                new Thread(() -> {
                    for (int k = 0; k < 1200; k++) {
                        try { Thread.sleep(400); } catch (Exception e) {}
                        android.database.Cursor c = dm.query(new android.app.DownloadManager.Query().setFilterById(id));
                        if (c == null || !c.moveToFirst()) { js("window.baixando && baixando({p:'__stark__',estado:'falhou'})"); return; }
                        int st = c.getInt(c.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_STATUS));
                        long feito = c.getLong(c.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)), tot = c.getLong(c.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                        c.close();
                        if (st == android.app.DownloadManager.STATUS_FAILED) { js("window.baixando && baixando({p:'__stark__',estado:'falhou'})"); return; }
                        if (st == android.app.DownloadManager.STATUS_SUCCESSFUL) {
                            js("window.baixando && baixando({p:'__stark__',n:'StarkOS " + versao + "',pct:100,estado:'instalando'})");
                            Uri u = dm.getUriForDownloadedFile(id);
                            Intent i = new Intent(Intent.ACTION_VIEW); i.setDataAndType(u, "application/vnd.android.package-archive");
                            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            abrirTela(i); return;
                        }
                        int pct = tot > 0 ? (int) (feito * 100 / tot) : 0;
                        js("window.baixando && baixando({p:'__stark__',n:'StarkOS " + versao + "',pct:" + pct + ",estado:'baixando'})");
                    }
                }).start();
            } catch (Exception e) { abrirLinkFora(url); }
        }
        @JavascriptInterface public void som(String tipo) { Sons.toca(tipo); } // som pelo próprio Android: sai sempre, até quando o app está abrindo
        @JavascriptInterface public boolean fotosLigadas() { return prefs().getBoolean("fotos", false); }
        @JavascriptInterface public void ligarFotos(boolean on) {
            prefs().edit().putBoolean("fotos", on).apply();
            if (!on) { File d = new File(getFilesDir(), "fotos"); File[] l = d.listFiles(); if (l != null) for (File f : l) f.delete(); }
        }
        @JavascriptInterface public String fotoDe(String pkg) { File f = new File(new File(getFilesDir(), "fotos"), pkg + ".jpg"); return f.exists() ? String.valueOf(f.lastModified()) : ""; }
        // fechar app (arrastar pra cima na tela de trocar de app): o Android encerra o app que ficou aberto por trás
        @JavascriptInterface public void fecharApp(String pkg) {
            try { ((android.app.ActivityManager) getSystemService(ACTIVITY_SERVICE)).killBackgroundProcesses(pkg); } catch (Exception e) {}
            new File(new File(getFilesDir(), "fotos"), pkg + ".jpg").delete();
        }
        // ---------- poderes extras (liberados uma vez pelo Shizuku; depois o modo desenvolvedor pode ser desligado) ----------
        @JavascriptInterface public boolean temPoderes() { return checkSelfPermission(android.Manifest.permission.WRITE_SECURE_SETTINGS) == PackageManager.PERMISSION_GRANTED; }
        @JavascriptInterface public String shizukuEstado() {
            try {
                if (getPackageManager().getLaunchIntentForPackage("moe.shizuku.privileged.api") == null) return "sem";
                if (!rikka.shizuku.Shizuku.pingBinder()) return "parado";
                return rikka.shizuku.Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED ? "ok" : "pedir";
            } catch (Throwable e) { return "parado"; }
        }
        @JavascriptInterface public void shizukuPedir() {
            ui.post(() -> {
                try {
                    rikka.shizuku.Shizuku.addRequestPermissionResultListener(new rikka.shizuku.Shizuku.OnRequestPermissionResultListener() {
                        @Override public void onRequestPermissionResult(int code, int res) { rikka.shizuku.Shizuku.removeRequestPermissionResultListener(this); js("window.poderesMudou && poderesMudou()"); }
                    });
                    rikka.shizuku.Shizuku.requestPermission(77);
                } catch (Throwable e) { js("window.aviso && aviso('Abra o Shizuku e toque em Iniciar primeiro')"); }
            });
        }
        @JavascriptInterface public void liberarPoderes() { // o Shizuku dá ao StarkOS a permissão de mudar ajustes do sistema (pra sempre, até desinstalar)
            new Thread(() -> {
                boolean ok = false;
                try {
                    java.lang.reflect.Method m = rikka.shizuku.Shizuku.class.getDeclaredMethod("newProcess", String[].class, String[].class, String.class);
                    m.setAccessible(true);
                    Process pr = (Process) m.invoke(null, new String[] { "sh", "-c", "pm grant " + getPackageName() + " android.permission.WRITE_SECURE_SETTINGS" }, null, null);
                    pr.waitFor(); ok = temPoderes();
                } catch (Throwable e) {}
                if (ok) { garanteBarra(); prefs().edit().putBoolean("barraQuer", true).apply(); }
                js("window.poderesMudou && poderesMudou(" + ok + ")");
            }).start();
        }
        @JavascriptInterface public float animacoes() { try { return Settings.Global.getFloat(getContentResolver(), Settings.Global.ANIMATOR_DURATION_SCALE, 1f); } catch (Exception e) { return 1f; } }
        @JavascriptInterface public boolean mudaAnimacoes(float v) {
            try { for (String k : new String[] { Settings.Global.ANIMATOR_DURATION_SCALE, Settings.Global.TRANSITION_ANIMATION_SCALE, Settings.Global.WINDOW_ANIMATION_SCALE }) Settings.Global.putFloat(getContentResolver(), k, v); return true; } catch (Exception e) { return false; }
        }
        @JavascriptInterface public void virarPadrao() { // pede pro Android deixar o StarkOS como tela inicial
            ui.post(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= 29) { RoleManager rm = getSystemService(RoleManager.class); if (rm != null && rm.isRoleAvailable(RoleManager.ROLE_HOME)) { startActivityForResult(rm.createRequestRoleIntent(RoleManager.ROLE_HOME), PEDE_INICIO); return; } }
                } catch (Exception e) {}
                abrirTela(new Intent(Settings.ACTION_HOME_SETTINGS));
            });
        }
        @JavascriptInterface public void escolherPapel() {
            ui.post(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT); i.addCategory(Intent.CATEGORY_OPENABLE); i.setType("*/*");
                i.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "image/*", "video/*" });
                try { startActivityForResult(i, PEDE_PAPEL); } catch (Exception e) { js("window.aviso && aviso('Não achei a galeria')"); }
            });
        }
        @JavascriptInterface public String papelInfo() {
            if (!papel().exists()) return "";
            return prefs().getString("papelTipo", "image/jpeg") + "|" + prefs().getLong("papelVer", 0);
        }
        @JavascriptInterface public void tirarPapel() { papel().delete(); prefs().edit().remove("papelTipo").apply(); }
        // apps usados por último (pra tela de trocar de app do StarkOS)
        @JavascriptInterface public boolean temUso() {
            try { AppOpsManager ao = (AppOpsManager) getSystemService(APP_OPS_SERVICE); return ao.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, android.os.Process.myUid(), getPackageName()) == AppOpsManager.MODE_ALLOWED; } catch (Exception e) { return false; }
        }
        @JavascriptInterface public void pedirUso() { abrirTela(new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)); }
        @JavascriptInterface public String usados() {
            JSONArray a = new JSONArray();
            try {
                UsageStatsManager um = (UsageStatsManager) getSystemService(USAGE_STATS_SERVICE);
                long ag = System.currentTimeMillis();
                Map<String, UsageStats> m = um.queryAndAggregateUsageStats(ag - 3L * 24 * 3600 * 1000, ag);
                java.util.List<UsageStats> l = new java.util.ArrayList<>(m.values());
                java.util.Collections.sort(l, (x, y) -> Long.compare(y.getLastTimeUsed(), x.getLastTimeUsed()));
                PackageManager pm = getPackageManager();
                for (UsageStats u : l) {
                    String p = u.getPackageName();
                    if (p.equals(getPackageName()) || u.getLastTimeUsed() <= 0 || pm.getLaunchIntentForPackage(p) == null) continue;
                    JSONObject o = new JSONObject(); o.put("p", p); o.put("t", u.getLastTimeUsed()); a.put(o);
                    if (a.length() >= 12) break;
                }
            } catch (Exception e) {}
            return a.toString();
        }
        @JavascriptInterface public void procurarPCs() {
            new Thread(() -> {
                JSONArray a = new JSONArray(); java.util.HashSet<String> vistos = new java.util.HashSet<>();
                try (DatagramSocket ds = new DatagramSocket()) {
                    ds.setBroadcast(true); ds.setSoTimeout(400);
                    byte[] q = "STARKOS?".getBytes("UTF-8");
                    for (int t = 0; t < 3; t++) {
                        ds.send(new DatagramPacket(q, q.length, InetAddress.getByName("255.255.255.255"), 47801));
                        long fim = System.currentTimeMillis() + 600;
                        while (System.currentTimeMillis() < fim) {
                            try {
                                byte[] b = new byte[256]; DatagramPacket pk = new DatagramPacket(b, b.length); ds.receive(pk);
                                String[] r = new String(pk.getData(), 0, pk.getLength(), "UTF-8").trim().split("\\|");
                                String ip = pk.getAddress().getHostAddress();
                                if (r.length >= 3 && "STARKOS".equals(r[0]) && vistos.add(ip)) { JSONObject o = new JSONObject(); o.put("ip", ip); o.put("nome", r[1]); o.put("porta", Integer.parseInt(r[2])); a.put(o); }
                            } catch (Exception e) { break; }
                        }
                    }
                } catch (Exception e) {}
                js("window.pcsAchados && pcsAchados(" + a + ")");
            }).start();
        }
        @JavascriptInterface public void conectarPC(String ip, int porta, String primeira) {
            pcFechar();
            new Thread(() -> {
                try {
                    Socket s = new Socket(); s.connect(new InetSocketAddress(ip, porta), 3000); s.setTcpNoDelay(true);
                    pc = s; pcOut = s.getOutputStream();
                    pcOut.write((primeira + "|" + Build.MODEL.replace("|", " ") + "\n").getBytes("UTF-8")); pcOut.flush();
                    BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream(), "UTF-8"));
                    String l; while ((l = in.readLine()) != null) js("window.pcDiz && pcDiz(" + JSONObject.quote(l) + ")");
                } catch (Exception e) {}
                js("window.pcCaiu && pcCaiu()");
            }).start();
        }
        @JavascriptInterface public void pcEnviar(String linha) {
            envio.execute(() -> { try { if (pcOut != null) { pcOut.write((linha + "\n").getBytes("UTF-8")); pcOut.flush(); } } catch (Exception e) { pcFechar(); js("window.pcCaiu && pcCaiu()"); } });
        }
        @JavascriptInterface public void pcSair() { envio.execute(MainActivity.this::pcFechar); }
        @JavascriptInterface public void vibrar(int ms) {
            try { android.os.Vibrator v = (android.os.Vibrator) getSystemService(VIBRATOR_SERVICE); if (Build.VERSION.SDK_INT >= 26) v.vibrate(android.os.VibrationEffect.createOneShot(ms, 60)); else v.vibrate(ms); } catch (Exception e) {}
        }
        @JavascriptInterface public boolean ehPadrao() {
            Intent i = new Intent(Intent.ACTION_MAIN); i.addCategory(Intent.CATEGORY_HOME);
            ResolveInfo r = getPackageManager().resolveActivity(i, PackageManager.MATCH_DEFAULT_ONLY);
            return r != null && r.activityInfo != null && getPackageName().equals(r.activityInfo.packageName);
        }
    }
}
