import { ApplicationSettings, Utils } from "@nativescript/core";

@NativeClass()
@JavaProxy("org.nativescript.FocusGuardApp.ScheduleAlarmReceiver")
export class ScheduleAlarmReceiver extends android.content.BroadcastReceiver {
  constructor() {
    super();
    return global.__native(this);
  }

  onReceive(context: android.content.Context, intent: android.content.Intent): void {
    console.log("--- FocusGuard Alarm fired ---");

    const profileId = intent.getStringExtra("schedule_profile_id");
    console.log("Profile ID:", profileId);

    if (!profileId) {
      console.error("No profile ID received. Aborting.");
      return;
    }

    try {
      const appContext = context.getApplicationContext();

      // Load profile and write runtime keys the service needs
      const savedRaw = ApplicationSettings.getString("savedSchedules", "[]");
      const schedules: any[] = JSON.parse(savedRaw);
      const profile = schedules.find((s: any) => s.id === profileId);

      if (!profile) {
        console.error("Profile not found:", profileId);
        return;
      }

      ApplicationSettings.setString("blockedApps", JSON.stringify(profile.blockedApps));
      ApplicationSettings.setNumber("endTime", profile.endTimeMs);

      const serviceIntent = new android.content.Intent();
      serviceIntent.setClassName(
        appContext.getPackageName(),
        "org.nativescript.FocusGuardApp.AppBlockerService"
      );
      serviceIntent.putExtra("profile_id", profileId);
      serviceIntent.putExtra("is_scheduled_run", true);

      if (android.os.Build.VERSION.SDK_INT >= 26) {
        appContext.startForegroundService(serviceIntent);
      } else {
        appContext.startService(serviceIntent);
      }

      console.log("AppBlockerService start requested ✅");

    } catch (e) {
      console.error("Failed to start AppBlockerService:", e);
    }
  }
}