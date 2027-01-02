package com.ravnsouth.repbook;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.messaging.FirebaseMessaging;

@CapacitorPlugin(name="RavnCloudPush")
public final class RavnCloudPushPlugin extends Plugin {
    @PluginMethod public void token(PluginCall call) {
        if (!RavnCloudPushState.allowed(getContext())) {call.reject("Notification permission unavailable");return;}
        try {
            FirebaseMessaging fcm=FirebaseMessaging.getInstance();
            fcm.setAutoInitEnabled(true);
            fcm.getToken().addOnCompleteListener(task->{
                if(!task.isSuccessful() || task.getResult()==null) {call.reject("Push registration unavailable");return;}
                JSObject result=new JSObject(); result.put("token",task.getResult());call.resolve(result);
            });
        } catch (Exception ex) {call.reject("Push registration unavailable");}
    }
    @PluginMethod public void bind(PluginCall call) {
        try {
            String member=call.getString("member"),binding=call.getString("binding");
            Long until=call.getLong("until");
            if(until==null || !RavnCloudPushState.allowed(getContext())) {call.reject("Push binding unavailable");return;}
            RavnCloudPushState.bind(getContext(),member,binding,until);call.resolve();
        } catch (Exception ex){call.reject("Push binding unavailable");}
    }
    @PluginMethod public void status(PluginCall call) {
        JSObject result=new JSObject();
        result.put("bound",RavnCloudPushState.reconcile(getContext(),call.getString("member")));
        call.resolve(result);
    }
    @PluginMethod public void clear(PluginCall call) {
        RavnCloudPushState.clear(getContext());
        try {FirebaseMessaging.getInstance().setAutoInitEnabled(false);}catch(Exception ignored){}
        call.resolve();
    }
}
