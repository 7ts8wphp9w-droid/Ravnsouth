package com.ravnsouth.repbook;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Map;
import java.util.regex.Pattern;

/** Native-only opt-in binding. No session, message contents or FCM token are stored here. */
final class RavnCloudPushState {
    static final String CHANNEL = "repbook_push_activity";
    private static final String PREFS = "ravnsouth_cloud_push";
    private static final Pattern ID = Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");
    static boolean uuid(String s) { return s != null && ID.matcher(s).matches(); }
    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
    static synchronized boolean bound(Context c, String member) {
        return uuid(member) && member.equals(prefs(c).getString("member", "")) &&
            prefs(c).getLong("until", 0) > System.currentTimeMillis() / 1000 &&
            uuid(prefs(c).getString("binding", ""));
    }
    static synchronized boolean reconcile(Context c, String member) {
        if (!bound(c, member) || !allowed(c)) {
            if (!prefs(c).getString("binding", "").isEmpty()) clear(c);
            return false;
        }
        return true;
    }
    static synchronized void bind(Context c, String member, String binding, long until) {
        if (!uuid(member) || !uuid(binding) || until <= System.currentTimeMillis()/1000) throw new IllegalArgumentException();
        SharedPreferences p = prefs(c);
        boolean different = !member.equals(p.getString("member", "")) || !binding.equals(p.getString("binding", ""));
        if (different) clear(c);
        if (!prefs(c).edit().putString("member", member).putString("binding", binding).putLong("until", until).commit())
            throw new IllegalStateException("Unable to save push binding");
    }
    static synchronized void clear(Context c) {
        prefs(c).edit().clear().commit();
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null) nm.cancelAll();
    }
    static boolean allowed(Context c) {
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED) return false;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null || !nm.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 26) {
            for (String name : new String[]{"repbook_activity", CHANNEL}) {
                NotificationChannel channel = nm.getNotificationChannel(name);
                if (channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
            }
        }
        return true;
    }
    static synchronized void deliver(Context c, Map<String,String> payload) {
        String member = payload.get("member"), binding = payload.get("binding"), activity = payload.get("activity");
        if (!"ravn_activity_v1".equals(payload.get("kind")) || !bound(c,member) || !uuid(activity) ||
            !uuid(binding) || !binding.equals(prefs(c).getString("binding","")) || !allowed(c)) return;
        long expiry;
        try { expiry=Long.parseLong(payload.get("expires_at")); } catch (Exception ex) { return; }
        if (expiry <= System.currentTimeMillis()/1000) return;
        ArrayList<String> seen = new ArrayList<>(Arrays.asList(prefs(c).getString("seen","").split(",")));
        if (seen.contains(activity)) return;
        seen.add(activity);
        while (seen.size()>64) seen.remove(0);
        if (!prefs(c).edit().putString("seen",String.join(",",seen)).commit()) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL,"Repbook activity alerts",NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("New activity in Ravnsouth; private content is hidden");
            channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
            nm.createNotificationChannel(channel);
        }
        Intent intent = new Intent(c, MainActivity.class)
            .setAction("com.ravnsouth.repbook.ACTIVITY_TAP")
            .setData(Uri.parse("ravnsouth-notification://activity/"+member+"/"+activity))
            .putExtra("ravn_member",member).putExtra("ravn_activity",activity)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(c,1004,intent,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        boolean wings = "wings".equals(payload.get("category")) || "wings_invite".equals(payload.get("category")) || "wings_response".equals(payload.get("category"));
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c,CHANNEL) : new Notification.Builder(c);
        b.setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle(wings?"Wings Messenger":"Ravnsouth")
            .setContentText(wings?"You have new Wings activity.":"You have new Repbook activity.")
            .setContentIntent(tap).setAutoCancel(true).setOnlyAlertOnce(true).setVisibility(Notification.VISIBILITY_PRIVATE);
        if (Build.VERSION.SDK_INT<26) b.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        try { nm.notify("activity/"+member+"/"+activity,1004,b.build()); } catch (SecurityException ignored) {}
    }
}
