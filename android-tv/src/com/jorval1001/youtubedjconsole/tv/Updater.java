package com.jorval1001.youtubedjconsole.tv;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Offers the newer APK published on the site, if there is one. Android asks the user to confirm,
 * and rejects any file that isn't signed with the same key as the installed app.
 */
class Updater {
    private static final int TIMEOUT_MS = 15000;

    private final Activity activity;
    private final String site;
    private final String resultAction;
    private boolean isClosed;

    private final BroadcastReceiver results = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent result) {
            int status = result.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent confirm = result.getParcelableExtra(Intent.EXTRA_INTENT);
                try {
                    activity.startActivity(confirm);
                } catch (RuntimeException e) {
                    showFailure();
                }
            } else if (status != PackageInstaller.STATUS_SUCCESS && status != PackageInstaller.STATUS_FAILURE_ABORTED) {
                showFailure();
            }
        }
    };

    Updater(Activity activity, String site) {
        this.activity = activity;
        this.site = site;
        resultAction = activity.getPackageName() + ".UPDATE_RESULT";
        IntentFilter filter = new IntentFilter(resultAction);
        if (Build.VERSION.SDK_INT >= 33) {
            activity.registerReceiver(results, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            activity.registerReceiver(results, filter);
        }
    }

    void close() {
        isClosed = true;
        activity.unregisterReceiver(results);
    }

    void check() {
        new Thread(() -> {
            try {
                JSONObject latest = new JSONObject(new String(download("tv.json"), "UTF-8"));
                int installed = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).versionCode;
                if (latest.getInt("versionCode") > installed) {
                    String name = latest.getString("versionName");
                    onScreen(() -> offer(name));
                }
            } catch (Exception e) {
                // No connection or no answer: it is checked again the next time the app is opened
            }
        }).start();
    }

    private void offer(String version) {
        new AlertDialog.Builder(activity)
                .setTitle("Hay una versión nueva de la app")
                .setMessage("Versión " + version + ". No se pierden tus temas. La app se cierra al instalarla: ábrela de nuevo al terminar.")
                .setPositiveButton("Actualizar", (dialog, button) -> install())
                .setNegativeButton("Ahora no", null)
                .show();
    }

    private void install() {
        Toast.makeText(activity, "Descargando la versión nueva…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            try {
                byte[] apk = download("tv.apk");
                PackageInstaller installer = activity.getPackageManager().getPackageInstaller();
                PackageInstaller.SessionParams params =
                        new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                params.setAppPackageName(activity.getPackageName());
                int id = installer.createSession(params);
                try (PackageInstaller.Session session = installer.openSession(id)) {
                    try (OutputStream out = session.openWrite("tv.apk", 0, apk.length)) {
                        out.write(apk);
                        session.fsync(out);
                    }
                    Intent result = new Intent(resultAction).setPackage(activity.getPackageName());
                    // The installer adds the status to this intent, so it has to be mutable
                    int flags = PendingIntent.FLAG_UPDATE_CURRENT
                            | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                    session.commit(PendingIntent.getBroadcast(activity, id, result, flags).getIntentSender());
                }
            } catch (Exception e) {
                onScreen(this::showFailure);
            }
        }).start();
    }

    private void showFailure() {
        if (isClosed) return;
        new AlertDialog.Builder(activity)
                .setTitle("No se pudo actualizar")
                .setMessage("Puedes seguir usando la app. Para instalar la versión nueva a mano, escribe en Downloader:\n\n"
                        + site.replace("https://", "") + "tv.apk")
                .setPositiveButton("Entendido", null)
                .show();
    }

    private void onScreen(Runnable action) {
        activity.runOnUiThread(() -> {
            if (!isClosed && !activity.isFinishing()) action.run();
        });
    }

    private byte[] download(String file) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(site + file).openConnection();
        connection.setConnectTimeout(TIMEOUT_MS);
        connection.setReadTimeout(TIMEOUT_MS);
        connection.setUseCaches(false);
        try {
            if (connection.getResponseCode() != 200) throw new IOException("HTTP " + connection.getResponseCode());
            ByteArrayOutputStream data = new ByteArrayOutputStream();
            try (InputStream in = connection.getInputStream()) {
                byte[] buffer = new byte[8192];
                for (int n; (n = in.read(buffer)) > 0; ) data.write(buffer, 0, n);
            }
            return data.toByteArray();
        } finally {
            connection.disconnect();
        }
    }
}
