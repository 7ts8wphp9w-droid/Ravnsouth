package com.ravnsouth.repbook;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

/** Data-only FCM payloads are verified natively, even when the WebView is not running. */
public final class RavnCloudPushService extends FirebaseMessagingService {
    @Override public void onMessageReceived(RemoteMessage message) {
        RavnCloudPushState.deliver(getApplicationContext(),message.getData());
    }
    @Override public void onNewToken(String token) {
        // No native auth/session secret: renew the server binding when the member next opens the app.
        // Immediately invalidate the old local binding; no stale notification can display.
        RavnCloudPushState.clear(getApplicationContext());
    }
}
