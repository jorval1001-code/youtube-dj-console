package com.jorval1001.youtubedjconsole.tv;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Message;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Shows the published web console full screen, driven by the TV remote through a pointer. */
public class MainActivity extends Activity {
    private static final String HOST = "youtube-dj-console.vercel.app";
    private static final String HOME = "https://" + HOST + "/";
    private static final int MIN_CHROME = 111; // the web app's styles need at least this version
    private static final int PICK_FILES = 1;

    private WebView web;
    private RemotePointer pointer;
    private Updater updater;
    private ValueCallback<Uri[]> fileCallback;
    private long lastBack;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        web = new WebView(this);
        web.setBackgroundColor(0xFF09090B);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false); // Auto DJ starts videos by itself
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportMultipleWindows(true); // with onCreateWindow below: no pop-ups
        settings.setAllowFileAccess(false);
        String agent = settings.getUserAgentString();
        // The web app switches to its TV layout, and tells when there is a version newer than this one
        settings.setUserAgentString(agent + " DJConsoleTV/" + Updater.installedVersion(this));

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Stay in the console; embedded YouTube players are not the main frame
                if (!request.isForMainFrame()) return false;
                if (!HOST.equals(request.getUrl().getHost())) return true;
                if (!"/tv.apk".equals(request.getUrl().getPath())) return false;
                updater.install();
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showOffline();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onCreateWindow(WebView view, boolean dialog, boolean gesture, Message result) {
                return false;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("audio/*")
                        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try {
                    startActivityForResult(pick, PICK_FILES);
                } catch (ActivityNotFoundException e) {
                    fileCallback = null;
                    callback.onReceiveValue(null);
                    toast("Esta TV no tiene un explorador de archivos. Instala uno para cargar música local.");
                }
                return true;
            }
        });

        pointer = new RemotePointer(this, web);
        FrameLayout root = new FrameLayout(this);
        root.addView(web);
        root.addView(pointer);
        setContentView(root);
        hideSystemBars();
        web.requestFocus();

        Matcher version = Pattern.compile("Chrome/(\\d+)").matcher(agent);
        if (version.find() && Integer.parseInt(version.group(1)) < MIN_CHROME) {
            new AlertDialog.Builder(this)
                    .setTitle("Actualiza el navegador interno de la TV")
                    .setMessage("Busca \"Android System WebView\" en Play Store y actualízalo. "
                            + "Con la versión actual (" + version.group(1) + ") la consola puede verse mal.")
                    .setPositiveButton("Continuar", null)
                    .show();
        }
        updater = new Updater(this, HOME);
        web.loadUrl(HOME);
    }

    private void showOffline() {
        String page = "<html><body style='background:#09090b;color:#eee;font:28px sans-serif;text-align:center;padding-top:18%'>"
                + "<p>No se pudo conectar. Revisa el Wi-Fi de la TV.</p>"
                + "<a href='" + HOME + "' style='display:inline-block;padding:18px 40px;background:#06b6d4;color:#000;"
                + "border-radius:12px;text-decoration:none;font-weight:bold'>Reintentar</a></body></html>";
        web.loadDataWithBaseURL(HOME, page, "text/html", "utf-8", null);
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }

    private void hideSystemBars() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        return pointer.handleKey(event) || super.dispatchKeyEvent(event);
    }

    @Override
    public void onBackPressed() {
        long now = System.currentTimeMillis();
        if (now - lastBack < 2500) {
            finish();
        } else {
            lastBack = now;
            toast("Presiona Atrás otra vez para salir");
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_FILES || fileCallback == null) return;
        Uri[] files = null;
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                files = new Uri[data.getClipData().getItemCount()];
                for (int i = 0; i < files.length; i++) files[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) {
                files = new Uri[]{data.getData()};
            }
        }
        fileCallback.onReceiveValue(files);
        fileCallback = null;
    }

    @Override
    protected void onPause() {
        pointer.stop();
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        hideSystemBars();
    }

    @Override
    protected void onDestroy() {
        updater.close();
        ((FrameLayout) web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
