package com.ravnsouth.repbook;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import java.util.regex.Pattern;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Local activity alerts with account-bound conversation taps; no background push registration. */
@CapacitorPlugin(name = "RavnNotifications", permissions = {
    @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS})
})
public class RavnNotificationsPlugin extends Plugin {
    private static final String CHANNEL = "repbook_activity";
    private static final int ALERT_ID = 1004;
    private static final String WINGS_TAP = "com.ravnsouth.repbook.WINGS_TAP";
    private static final String ACTIVITY_TAP = "com.ravnsouth.repbook.ACTIVITY_TAP";
    private static final Pattern UUID = Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");
    private static boolean validId(String id) {
        return id != null && UUID.matcher(id).matches();
    }

    @Override protected void handleOnNewIntent(Intent intent) {
        if (intent != null && WINGS_TAP.equals(intent.getAction())) {
            notifyListeners("wingsTap", new JSObject(), true);
        } else if (intent != null && ACTIVITY_TAP.equals(intent.getAction())) {
            notifyListeners("activityTap", new JSObject(), true);
        }
    }

    /** Read the Activity's initial or latest Intent once. The web layer verifies
     * the current signed-in member and server-authorised conversation. */
    @PluginMethod public void consumeWingsTap(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject result = new JSObject();
            Intent intent = getActivity().getIntent();
            if (intent != null && WINGS_TAP.equals(intent.getAction())) {
                String member = null, chat = null;
                try {
                    member = intent.getStringExtra("ravn_member");
                    chat = intent.getStringExtra("ravn_chat");
                } catch (RuntimeException ignored) { /* Malformed external intent. */ }
                intent.removeExtra("ravn_member");
                intent.removeExtra("ravn_chat");
                intent.setAction(Intent.ACTION_MAIN);
                intent.setData(null);
                if (validId(member) && validId(chat)) {
                    result.put("member", member);
                    result.put("chat", chat);
                }
            }
            call.resolve(result);
        });
    }

    /** Consume only an opaque account + event identity; all destinations are authorised in JS. */
    @PluginMethod public void consumeActivityTap(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject result = new JSObject();
            Intent intent = getActivity().getIntent();
            if (intent != null && ACTIVITY_TAP.equals(intent.getAction())) {
                String member = null, activity = null;
                try {
                    member = intent.getStringExtra("ravn_member");
                    activity = intent.getStringExtra("ravn_activity");
                } catch (RuntimeException ignored) { /* Invalid intent. */ }
                intent.removeExtra("ravn_member");
                intent.removeExtra("ravn_activity");
                intent.setAction(Intent.ACTION_MAIN);
                intent.setData(null);
                if (validId(member) && validId(activity)) {
                    result.put("member", member);
                    result.put("activity", activity);
                }
            }
            call.resolve(result);
        });
    }

    private NotificationManager manager() {
        return getContext().getSystemService(NotificationManager.class);
    }

    private String permission() {
        NotificationManager nm = manager();
        if (nm == null) return "denied";
        if (Build.VERSION.SDK_INT >= 33) {
            PermissionState state = getPermissionState("notifications");
            if (state != PermissionState.GRANTED) {
                return state == PermissionState.DENIED ? "denied" : "prompt";
            }
        }
        if (!nm.areNotificationsEnabled()) return "denied";
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = nm.getNotificationChannel(CHANNEL);
            if (channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE)
                return "denied";
        }
        return "granted";
    }

    private void resolveStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("permission", permission());
        call.resolve(result);
    }

    @PluginMethod public void status(PluginCall call) {
        resolveStatus(call);
    }

    @PluginMethod public void requestPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 ||
            getPermissionState("notifications") == PermissionState.GRANTED) {
            resolveStatus(call);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationPermissionCallback");
    }

    @PermissionCallback private void notificationPermissionCallback(PluginCall call) {
        resolveStatus(call);
    }

    @PluginMethod public void openSettings(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                Intent intent;
                if (Build.VERSION.SDK_INT >= 26) {
                    intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
                } else {
                    intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + getContext().getPackageName()));
                }
                getActivity().startActivity(intent);
                call.resolve();
            } catch (Exception ex) { call.reject("Unable to open notification settings."); }
        });
    }

    @PluginMethod public void alert(PluginCall call) {
        if (!"granted".equals(permission())) { call.resolve(); return; }
        try {
            NotificationManager nm = manager();
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel channel = new NotificationChannel(CHANNEL,
                    "Repbook activity", NotificationManager.IMPORTANCE_DEFAULT);
                channel.setDescription("Device alerts for new Repbook activity");
                nm.createNotificationChannel(channel);
            }
            Intent intent = new Intent(getContext(), MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            String member = call.getString("member");
            String chat = call.getString("chat");
            String activity = call.getString("activity");
            boolean wings = validId(member) && validId(chat) && activity == null;
            boolean targeted = validId(member) && validId(activity) && chat == null;
            if ((member != null || chat != null || activity != null) && !wings && !targeted) {
                call.reject("Invalid activity alert.");
                return;
            }
            // Data identity distinguishes PendingIntents for different conversations;
            // extras alone are not part of Android's PendingIntent identity.
            if (wings) {
                intent.setAction(WINGS_TAP)
                    .setData(Uri.parse("ravnsouth-notification://wings/" + member + "/" + chat))
                    .putExtra("ravn_member", member)
                    .putExtra("ravn_chat", chat);
            } else if (targeted) {
                intent.setAction(ACTIVITY_TAP)
                    .setData(Uri.parse("ravnsouth-notification://activity/" + member + "/" + activity))
                    .putExtra("ravn_member", member)
                    .putExtra("ravn_activity", activity);
            }
            PendingIntent tap = PendingIntent.getActivity(getContext(), ALERT_ID, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(getContext(), CHANNEL) : new Notification.Builder(getContext());
            Notification notification = builder
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(wings ? "Wings Messenger" : "Repbook")
                .setContentText(wings ? "You have a new message." : "You have new activity. Open Repbook to see it.")
                .setContentIntent(tap).setAutoCancel(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE).build();
            if (wings) nm.notify("wings/" + member + "/" + chat, ALERT_ID, notification);
            else if (targeted) nm.notify("activity/" + member + "/" + activity, ALERT_ID, notification);
            else nm.notify(ALERT_ID, notification);
            call.resolve();
        } catch (SecurityException ex) { call.resolve(); }
        catch (Exception ex) { call.reject("Unable to show device alert."); }
    }
}
