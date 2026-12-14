package br.com.starkos.celular;

import android.app.Activity;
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
    WebView web;
    final Handler ui = new Handler(Looper.getMainLooper());
    final LruCache<String, byte[]> icones = new LruCache<>(8 * 1024 * 1024) {
        @Override protected int sizeOf(String k, byte[] v) { return v.length; }
    };

    BroadcastReceiver mudou = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            Uri d = i.getData(); if (d != null) icones.remove(d.getSchemeSpecificPart());
            js("window.appsMudaram && appsMudaram()");
        }
    };

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Window w = getWindow();
        w.setStatusBarColor(0xff05091a); w.setNavigationBarColor(0xff05091a);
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
                    if (p.equals("/")) p = "/index.html";
                    InputStream in = getAssets().open(p.substring(1));
                    return new WebResourceResponse(mime(p), "utf-8", in);
                } catch (Exception e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "nao achei", null, null);
                }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (HOST.equals(r.getUrl().getHost())) return false;
                abrirLinkFora(r.getUrl().toString());
                return true;
            }
        });
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");
        IntentFilter f = new IntentFilter();
        f.addAction(Intent.ACTION_PACKAGE_ADDED); f.addAction(Intent.ACTION_PACKAGE_REMOVED); f.addAction(Intent.ACTION_PACKAGE_CHANGED);
        f.addDataScheme("package");
        registerReceiver(mudou, f);
    }

    @Override protected void onDestroy() { try { unregisterReceiver(mudou); } catch (Exception e) {} super.onDestroy(); }
    @Override protected void onResume() { super.onResume(); js("window.aoVoltar && aoVoltar()"); }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); js("window.botaoInicio && botaoInicio()"); } // apertou o botão de início do celular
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
        @JavascriptInterface public boolean ehPadrao() {
            Intent i = new Intent(Intent.ACTION_MAIN); i.addCategory(Intent.CATEGORY_HOME);
            ResolveInfo r = getPackageManager().resolveActivity(i, PackageManager.MATCH_DEFAULT_ONLY);
            return r != null && r.activityInfo != null && getPackageName().equals(r.activityInfo.packageName);
        }
    }
}
