package org.nativescript.FocusGuardApp;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;

public class ScheduleAlarmReceiver extends BroadcastReceiver {
    private static final String TAG = "FocusGuard_Alarm";

    @Override
    public void onReceive(Context context, Intent intent) {
        Log.d(TAG, "--- Alarm fired ---");

        String profileId = intent.getStringExtra("schedule_profile_id");
        if (profileId == null || profileId.isEmpty()) {
            Log.e(TAG, "No profile ID. Aborting.");
            return;
        }

        try {
            Context appContext = context.getApplicationContext();

            // ✅ Bring app to foreground so home screen updates visually
            Intent launchIntent = appContext.getPackageManager()
                .getLaunchIntentForPackage(appContext.getPackageName());
            if (launchIntent != null) {
                launchIntent.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK |
                    Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
                );
                appContext.startActivity(launchIntent);
            }

            // Start the blocker service
            Intent serviceIntent = new Intent();
            serviceIntent.setClassName(
                appContext.getPackageName(),
                "org.nativescript.FocusGuardApp.AppBlockerService"
            );
            serviceIntent.putExtra("profile_id", profileId);
            serviceIntent.putExtra("is_scheduled_run", true);

            if (Build.VERSION.SDK_INT >= 26) {
                appContext.startForegroundService(serviceIntent);
            } else {
                appContext.startService(serviceIntent);
            }

            Log.d(TAG, "Service and app launch requested ✅");

        } catch (Exception e) {
            Log.e(TAG, "Failed: ", e);
        }
    }
}