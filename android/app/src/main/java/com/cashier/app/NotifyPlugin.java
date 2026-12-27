package com.cashier.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

@CapacitorPlugin(name = "CashierNotify")
public class NotifyPlugin extends Plugin {
    private static final int MAX_SLOTS = 8;

    @PluginMethod
    public void notifyNow(PluginCall call) {
        String title = call.getString("title", "كاشير");
        String body = call.getString("body", "");
        Integer idObj = call.getInt("id", (int) (System.currentTimeMillis() % 100000));
        int id = idObj != null ? idObj : 2001;
        if (body != null && !body.isEmpty()) {
            try {
                NotifyReceiver.show(getContext(), title, body, id);
            } catch (RuntimeException ignored) {
                // Notification permission may be denied on Android 13+
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void scheduleReminders(PluginCall call) {
        JSArray messages = call.getArray("messages");
        if (messages == null || messages.length() == 0) {
            call.resolve();
            return;
        }
        Context context = getContext();
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) {
            call.resolve();
            return;
        }

        // Clear previous scheduled slots
        for (int i = 0; i < MAX_SLOTS; i++) {
            Intent cancelIntent = new Intent(context, NotifyReceiver.class);
            PendingIntent cancelPi = PendingIntent.getBroadcast(
                context,
                5000 + i,
                cancelIntent,
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
            );
            if (cancelPi != null) {
                am.cancel(cancelPi);
                cancelPi.cancel();
            }
        }

        long now = System.currentTimeMillis();
        long intervalMs = 30L * 60L * 1000L;
        int len = messages.length();

        for (int i = 0; i < MAX_SLOTS; i++) {
            try {
                JSONObject obj = messages.getJSONObject(i % len);
                String title = obj.optString("title", "كاشير");
                String body = obj.optString("body", "");
                if (body.isEmpty()) continue;

                Intent intent = new Intent(context, NotifyReceiver.class);
                intent.putExtra("title", title);
                intent.putExtra("body", body);
                intent.putExtra("id", 5000 + i);

                PendingIntent pi = PendingIntent.getBroadcast(
                    context,
                    5000 + i,
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                am.set(AlarmManager.RTC_WAKEUP, now + ((i + 1) * intervalMs), pi);
            } catch (Exception ignored) {
                // ignore malformed item
            }
        }
        call.resolve();
    }
}
