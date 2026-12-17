import { ApplicationSettings, Utils } from "@nativescript/core";
import { AppStateManager } from "./app-state.service";

@NativeClass()
@JavaProxy("org.nativescript.FocusGuardApp.AppBlockerService") // ✅ Match manifest
export class AppBlockerService extends android.app.Service {
  private handler: android.os.Handler | null = null;
  private runnable: java.lang.Runnable | null = null;
  private isRunning: boolean = false;

  constructor() {
    super();
    return global.__native(this);
  }

  onStartCommand(
    intent: android.content.Intent,
    flags: number,
    startId: number,
  ): number {
    const isScheduled = intent?.getBooleanExtra("is_scheduled_run", false);
    if (isScheduled) {
      const profileId = intent?.getStringExtra("profile_id");
      if (profileId) {
        const savedRaw = ApplicationSettings.getString("savedSchedules", "[]");
        const schedules: any[] = JSON.parse(savedRaw);
        const profile = schedules.find((s: any) => s.id === profileId);

        if (profile) {
          ApplicationSettings.setString(
            "blockedApps",
            JSON.stringify(profile.blockedApps),
          );
          ApplicationSettings.setNumber("endTime", profile.endTimeMs);
          console.log(`Loaded schedule profile: ${profileId} ✅`);
        } else {
          console.error("Profile not found:", profileId);
          this.stopSelf();
          return android.app.Service.START_NOT_STICKY;
        }
      }
    }

    this.setupForegroundService();
    this.startMonitoring();
    return android.app.Service.START_STICKY;
  }

  private setupForegroundService() {
    const channelId = "BlockerChannel";
    const context = Utils.android.getApplicationContext();

    if (android.os.Build.VERSION.SDK_INT >= 26) {
      const channel = new android.app.NotificationChannel(
        channelId,
        "App Monitor",
        android.app.NotificationManager.IMPORTANCE_LOW,
      );
      const manager = context.getSystemService(
        android.content.Context.NOTIFICATION_SERVICE,
      );
      manager.createNotificationChannel(channel);
    }

    const builder = new androidx.core.app.NotificationCompat.Builder(
      context,
      channelId,
    )
      .setContentTitle("App Blocker Active")
      .setContentText("Monitoring your usage...")
      .setSmallIcon(
        context
          .getResources()
          .getIdentifier("ic_launcher", "mipmap", context.getPackageName()),
      );

    this.startForeground(1, builder.build());
  }

  private startMonitoring() {
    if (this.isRunning) return;
    this.isRunning = true;

    const context = Utils.android.getApplicationContext();
    const myPackageName = context.getPackageName();
    const usageStatsManager = context.getSystemService(
      android.content.Context.USAGE_STATS_SERVICE,
    );
    const state = AppStateManager.getInstance();

    ApplicationSettings.setBoolean("isServiceRunning", true);
    state.isServiceRunning = true;

    // ✅ Use native Handler instead of setInterval — survives backgrounding
    this.handler = new android.os.Handler(android.os.Looper.getMainLooper());

    const self = this;

    this.runnable = new java.lang.Runnable({
      run() {
        if (!self.isRunning) return;

        const endTime = ApplicationSettings.getNumber("endTime", 0);
        const now = Date.now();
        const remaining = endTime - now;

        if (remaining <= 0) {
          console.log("Time up! Stopping service...");
          self.stopBlocker();
          return;
        }

        const mins = Math.floor(remaining / 60000);
        const secs = Math.floor((remaining % 60000) / 1000);
        state.timeLeft = `${mins}:${secs < 10 ? "0" : ""}${secs}`;

        const blockedAppsJson = ApplicationSettings.getString(
          "blockedApps",
          "[]",
        );
        const packages: string[] = JSON.parse(blockedAppsJson);

        // Query last 3 seconds of events for foreground app
        const usageEvents = usageStatsManager.queryEvents(now - 3000, now);
        const event = new android.app.usage.UsageEvents.Event();
        let currentPackage: string | null = null;

        while (usageEvents.hasNextEvent()) {
          usageEvents.getNextEvent(event);
          if (
            event.getEventType() ===
            android.app.usage.UsageEvents.Event.MOVE_TO_FOREGROUND
          ) {
            currentPackage = event.getPackageName();
          }
        }

        if (currentPackage) {
          const isBlocked = packages.includes(currentPackage);
          const isNotMe = currentPackage !== myPackageName;
          const isNotSystem =
            !currentPackage.includes("launcher") &&
            !currentPackage.includes("systemui");

          console.log(`Foreground: ${currentPackage} | Blocked: ${isBlocked}`);

          if (isBlocked && isNotMe && isNotSystem) {
            self.redirectToFocusScreen(context);
          }
        }

        // ✅ Schedule next tick via native Handler
        self.handler?.postDelayed(self.runnable!, 1000);
      },
    });

    this.handler.post(this.runnable);
  }

  public stopBlocker() {
    this.isRunning = false;
    this.cleanup();
    this.stopSelf();
  }

  private redirectToFocusScreen(context: any) {
    const intent = context
      .getPackageManager()
      .getLaunchIntentForPackage(context.getPackageName());
    if (intent) {
      intent.addFlags(
        android.content.Intent.FLAG_ACTIVITY_NEW_TASK |
          android.content.Intent.FLAG_ACTIVITY_REORDER_TO_FRONT,
      );
      context.startActivity(intent);
    }
  }

  private cleanup() {
    if (this.handler && this.runnable) {
      this.handler.removeCallbacks(this.runnable);
      this.runnable = null;
      this.handler = null;
    }
    const state = AppStateManager.getInstance();
    ApplicationSettings.setBoolean("isServiceRunning", false);
    state.isServiceRunning = false;
    state.timeLeft = "00:00";
    state.activeTimerId = null;
    this.stopForeground(true);
    console.log("Service cleaned up ✅");
  }

  onDestroy() {
    console.log("AppBlockerService destroyed");
    this.isRunning = false;
    this.cleanup();
    super.onDestroy();
  }

  onBind(intent: android.content.Intent): android.os.IBinder {
    return null as any;
  }
}
