package de.sturmkap.spiel;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/** Zeigt das Spiel im Vollbild. Alle Dateien kommen aus der App, es gibt keinen Netzzugriff. */
public class MainActivity extends Activity {
  private static final String HOST = "sturmkap.spiel.localhost", START = "https://" + HOST + "/index.html";
  private WebView web;

  @SuppressLint("SetJavaScriptEnabled")
  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    if (Build.VERSION.SDK_INT >= 28) {
      WindowManager.LayoutParams p = getWindow().getAttributes();
      p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
      getWindow().setAttributes(p);
    }
    web = new WebView(this);
    web.setBackgroundColor(0xFF0F1318);
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setTextZoom(100);
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return serve(r); }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
      @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) { recreate(); return true; }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onConsoleMessage(ConsoleMessage m) { android.util.Log.println(m.messageLevel() == ConsoleMessage.MessageLevel.ERROR ? 6 : 4, "Sturmkap", m.message()); return true; }
    });
    setContentView(web);
    if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::back);
    web.loadUrl(START);
  }

  private WebResourceResponse serve(WebResourceRequest r) {
    String path = r.getUrl().getPath();
    if (!HOST.equals(r.getUrl().getHost()) || path == null || path.contains("..")) return error(403);
    if (path.equals("/")) path = "/index.html";
    try {
      Map<String, String> h = new HashMap<>();
      h.put("Cache-Control", "no-cache");
      return new WebResourceResponse(mime(path), path.endsWith(".jpg") || path.endsWith(".woff2") ? null : "utf-8", 200, "OK", h, getAssets().open("spiel" + path));
    } catch (IOException e) { return error(404); }
  }
  private static WebResourceResponse error(int code) { return new WebResourceResponse("text/plain", "utf-8", code, "Fehler", new HashMap<>(), new ByteArrayInputStream(new byte[0])); }
  private static String mime(String p) {
    if (p.endsWith(".html")) return "text/html";
    if (p.endsWith(".js")) return "text/javascript";
    if (p.endsWith(".css")) return "text/css";
    if (p.endsWith(".jpg")) return "image/jpeg";
    if (p.endsWith(".woff2")) return "font/woff2";
    return "application/octet-stream";
  }

  /** Zurück: Karte schließen oder Spiel anhalten, sonst App in den Hintergrund. */
  private void back() { web.evaluateJavascript("!!(window.sturmkapZurueck&&window.sturmkapZurueck())", v -> { if (!"true".equals(v)) moveTaskToBack(true); }); }
  @Override public void onBackPressed() { back(); }

  @Override public void onWindowFocusChanged(boolean focus) {
    super.onWindowFocusChanged(focus);
    if (!focus) return;
    if (Build.VERSION.SDK_INT >= 30) {
      WindowInsetsController c = getWindow().getInsetsController();
      if (c != null) { c.hide(WindowInsets.Type.systemBars()); c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); }
    } else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
  }
  @Override protected void onPause() { super.onPause(); web.onPause(); }
  @Override protected void onResume() { super.onResume(); web.onResume(); }
  @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
