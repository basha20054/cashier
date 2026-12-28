package com.cashier.app;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executor;

@CapacitorPlugin(
    name = "CashierDevice",
    permissions = {
        @Permission(alias = "camera", strings = { Manifest.permission.CAMERA }),
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class DeviceSecurityPlugin extends Plugin {

    private String detectBiometryType(Context ctx) {
        PackageManager pm = ctx.getPackageManager();
        boolean hasFace = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && pm.hasSystemFeature(PackageManager.FEATURE_FACE);
        boolean hasFingerprint = pm.hasSystemFeature(PackageManager.FEATURE_FINGERPRINT);
        if (hasFace && !hasFingerprint) return "FACE";
        if (hasFingerprint) return "FINGERPRINT";
        return "BIOMETRIC";
    }

    private boolean isCameraGranted() {
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.CAMERA)
            == PackageManager.PERMISSION_GRANTED;
    }

    private boolean areNotificationsGranted() {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
        }
        return NotificationManagerCompat.from(ctx).areNotificationsEnabled();
    }

    private JSObject buildPermissionResult() {
        JSObject ret = new JSObject();
        ret.put("camera", isCameraGranted());
        ret.put("notifications", areNotificationsGranted());
        return ret;
    }

    @PluginMethod
    public void checkBiometric(PluginCall call) {
        Context ctx = getContext();
        BiometricManager bm = BiometricManager.from(ctx);
        int authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG
            | BiometricManager.Authenticators.BIOMETRIC_WEAK;
        int canAuth = bm.canAuthenticate(authenticators);
        boolean available = (canAuth == BiometricManager.BIOMETRIC_SUCCESS);

        JSObject ret = new JSObject();
        ret.put("available", available);
        ret.put("biometryType", available ? detectBiometryType(ctx) : "NONE");
        call.resolve(ret);
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        FragmentActivity activity = getActivity();
        if (activity == null) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("error", "تعذر تشغيل التحقق بالبصمة الآن");
            call.resolve(ret);
            return;
        }

        String reason = call.getString("reason", "تأكيد الهوية لفتح تطبيق كاشير");
        activity.runOnUiThread(() -> {
            Executor executor = ContextCompat.getMainExecutor(activity);
            final boolean[] resolved = { false };

            BiometricPrompt prompt = new BiometricPrompt(
                activity,
                executor,
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        super.onAuthenticationSucceeded(result);
                        if (resolved[0]) return;
                        resolved[0] = true;
                        JSObject ret = new JSObject();
                        ret.put("ok", true);
                        call.resolve(ret);
                    }

                    @Override
                    public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                        super.onAuthenticationError(errorCode, errString);
                        if (resolved[0]) return;
                        resolved[0] = true;
                        JSObject ret = new JSObject();
                        ret.put("ok", false);
                        ret.put("code", errorCode);
                        boolean cancelled = (errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON
                            || errorCode == BiometricPrompt.ERROR_USER_CANCELED
                            || errorCode == BiometricPrompt.ERROR_CANCELED);
                        ret.put("cancelled", cancelled);
                        ret.put("error", cancelled ? "تم إلغاء التحقق" : errString.toString());
                        call.resolve(ret);
                    }

                    @Override
                    public void onAuthenticationFailed() {
                        super.onAuthenticationFailed();
                        // Let the system prompt handle retries cleanly.
                    }
                }
            );

            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle("كاشير · فتح بالبصمة")
                .setSubtitle(reason)
                .setNegativeButtonText("استخدام كلمة المرور")
                .setAllowedAuthenticators(
                    BiometricManager.Authenticators.BIOMETRIC_STRONG
                        | BiometricManager.Authenticators.BIOMETRIC_WEAK
                )
                .build();

            try {
                prompt.authenticate(info);
            } catch (Exception ex) {
                if (!resolved[0]) {
                    resolved[0] = true;
                    JSObject ret = new JSObject();
                    ret.put("ok", false);
                    ret.put("error", "البصمة غير متوفرة حالياً على هذا الجهاز");
                    call.resolve(ret);
                }
            }
        });
    }

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        call.resolve(buildPermissionResult());
    }

    @PluginMethod
    public void requestPermissions(PluginCall call) {
        List<String> needed = new ArrayList<>();
        if (getPermissionState("camera") != PermissionState.GRANTED && !isCameraGranted()) {
            needed.add("camera");
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && getPermissionState("notifications") != PermissionState.GRANTED
            && !areNotificationsGranted()) {
            needed.add("notifications");
        }

        if (needed.isEmpty()) {
            call.resolve(buildPermissionResult());
            return;
        }

        requestPermissionForAliases(needed.toArray(new String[0]), call, "onPermissionsResult");
    }

    @PermissionCallback
    private void onPermissionsResult(PluginCall call) {
        call.resolve(buildPermissionResult());
    }
}
