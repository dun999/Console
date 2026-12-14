package id.arunika.wallet;

import android.app.Activity;
import android.content.Intent;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** One-way call status for the wallet's main frame. No JS-to-Java interface. */
public final class WalletActivity extends Activity {
    private WebView web;
    private AudioManager audio;
    private final AudioManager.OnModeChangedListener changes = this::publish;

    private boolean wallet(Uri url) {
        return BuildConfig.ORIGIN.equals(url.getScheme() + "://" + url.getEncodedAuthority());
    }

    private void publish(int mode) {
        String url = web.getUrl();
        if (url == null || !wallet(Uri.parse(url))) return;
        boolean active = mode == AudioManager.MODE_IN_CALL
                || mode == AudioManager.MODE_IN_COMMUNICATION
                || mode == AudioManager.MODE_CALL_REDIRECT
                || mode == AudioManager.MODE_COMMUNICATION_REDIRECT;
        web.evaluateJavascript(
                "if (location.origin === '" + BuildConfig.ORIGIN + "') {"
                + "window.consoleCallActive=" + active + ";"
                + "window.dispatchEvent(new Event('console-call-change'));}", null);
    }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        audio = getSystemService(AudioManager.class);
        web = new WebView(this);
        setContentView(web);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!request.isForMainFrame() || wallet(url)) return false;
                if (request.hasGesture() && "https".equals(url.getScheme())) {
                    Intent open = new Intent(Intent.ACTION_VIEW, url);
                    if (open.resolveActivity(getPackageManager()) != null) startActivity(open);
                }
                return true;
            }

            @Override public void onPageCommitVisible(WebView view, String url) {
                publish(audio.getMode());
            }

            @Override public void onPageFinished(WebView view, String url) {
                publish(audio.getMode());
            }
        });
        audio.addOnModeChangedListener(getMainExecutor(), changes);
        web.loadUrl(BuildConfig.ORIGIN + "/app");
    }

    @Override protected void onResume() {
        super.onResume();
        publish(audio.getMode());
    }

    @Override protected void onDestroy() {
        audio.removeOnModeChangedListener(changes);
        web.destroy();
        super.onDestroy();
    }
}
