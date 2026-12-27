package com.cashier.app;

import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** Saves an Excel report to Downloads and offers to open or share it. The web view cannot download by itself. */
@CapacitorPlugin(name = "CashierFile")
public class FilePlugin extends Plugin {

    private static final String XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    @PluginMethod
    public void save(PluginCall call) {
        String filename = call.getString("filename", "cashier.xlsx").replaceAll("[^A-Za-z0-9._-]", "_");
        try {
            byte[] bytes = Base64.decode(call.getString("base64", ""), Base64.DEFAULT);
            if (bytes.length == 0) {
                call.reject("Empty file");
                return;
            }
            boolean saved = saveToDownloads(filename, bytes);
            File dir = new File(getContext().getCacheDir(), "reports");
            if (!dir.exists() && !dir.mkdirs()) {
                throw new IOException("No cache folder");
            }
            File file = new File(dir, filename);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(bytes);
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(XLSX);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.setClipData(ClipData.newRawUri(filename, uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().runOnUiThread(() -> {
                try {
                    getActivity().startActivity(Intent.createChooser(send, filename));
                } catch (RuntimeException e) {
                    if (!saved) {
                        call.reject("Sharing failed", e);
                        return;
                    }
                }
                JSObject result = new JSObject();
                result.put("saved", saved);
                call.resolve(result);
            });
        } catch (IOException | RuntimeException e) {
            call.reject("Saving failed", e);
        }
    }

    /** Needs no permission from Android 10. Older phones save from the share screen. */
    private boolean saveToDownloads(String filename, byte[] bytes) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return false;
        }
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
        values.put(MediaStore.MediaColumns.MIME_TYPE, XLSX);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        Uri uri = null;
        try {
            uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) {
                return false;
            }
            try (OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) {
                    throw new IOException("No output");
                }
                out.write(bytes);
            }
            return true;
        } catch (IOException | RuntimeException e) {
            if (uri != null) {
                resolver.delete(uri, null, null);
            }
            return false;
        }
    }
}
