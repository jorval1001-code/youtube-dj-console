package com.jorval1001.youtubedjconsole.phone;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Browser;
import android.widget.Toast;

/** Opens the published web console and closes. Uses Brave if it is installed; otherwise it is only suggested, once. */
public class MainActivity extends Activity {
    private static final String HOME = "https://youtube-dj-console.vercel.app/";
    private static final String BRAVE = "com.brave.browser";
    private static final String NO_BRAVE = "no_brave"; // the user preferred their own browser

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        SharedPreferences choices = getPreferences(MODE_PRIVATE);
        if (open(HOME, BRAVE) || (choices.getBoolean(NO_BRAVE, false) && open(HOME, null))) {
            finish();
            return;
        }
        new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle("¿Quieres escuchar con el celular bloqueado?")
                .setMessage("Para eso puedes instalar Brave, un navegador gratis. Es opcional: sin Brave, DJ Console funciona igual con la pantalla encendida.")
                .setNegativeButton("Instalar Brave", (dialog, button) -> {
                    if (!open("market://details?id=" + BRAVE, null)) {
                        openOrExplain("https://play.google.com/store/apps/details?id=" + BRAVE);
                    }
                })
                .setPositiveButton("Seguir sin Brave", (dialog, button) -> {
                    choices.edit().putBoolean(NO_BRAVE, true).apply();
                    openOrExplain(HOME);
                })
                .setOnDismissListener(dialog -> finish())
                .show();
    }

    private void openOrExplain(String url) {
        if (!open(url, null)) Toast.makeText(this, "No hay ningún navegador disponible.", Toast.LENGTH_LONG).show();
    }

    private boolean open(String url, String browser) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url))
                .addCategory(Intent.CATEGORY_BROWSABLE)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                .setPackage(browser)
                // Lets the browser reuse our tab: two consoles would play at the same time
                .putExtra(Browser.EXTRA_APPLICATION_ID, getPackageName());
        try {
            startActivity(intent);
            return true;
        } catch (ActivityNotFoundException e) {
            return false;
        }
    }
}
