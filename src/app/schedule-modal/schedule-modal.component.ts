import {
  ChangeDetectorRef,
  Component,
  NgZone,
  NO_ERRORS_SCHEMA,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import { ModalDialogParams } from "@nativescript/angular";
import { TimePickerComponent } from "../shared/components/time-picker/time-picker.component";
import { ApplicationSettings, ImageSource, Utils } from "@nativescript/core";
import { Page, Color } from "@nativescript/core";

interface AppItem {
  id: string;
  name: string;
  icon: any;
  selected: boolean;
  packageName?: string;
  nativeInfo?: any;
}

interface Category {
  title: string;
  packages?: string[];
  keywords: string[];
  apps: AppItem[];
  expanded: boolean;
  loading?: boolean;
}

interface ScheduleData {
  startTime: Date;
  endTime: Date;
  isWeeklyRepeat: boolean;
  repeatDays: string[];
  apps: string[];
}

export interface FocusScheduleProfile {
  id: string;
  startTimeMs: number;
  endTimeMs: number;
  isWeekly: boolean;
  repeatDays: string[];
  blockedApps: string[];
}

@Component({
  selector: "app-schedule-modal",
  templateUrl: "./schedule-modal.component.html",
  styleUrl: "./schedule-modal.component.css",
  schemas: [NO_ERRORS_SCHEMA],
  standalone: true,
  imports: [CommonModule, TimePickerComponent],
})
export class ScheduleModalComponent {
  categories: Category[] = [];
  scheduleData!: ScheduleData;

  dayNames: string[] = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  days: boolean[] = [false, false, false, false, false, false, false];

  startTimeMs: number = 0;
  endTimeMs: number = 0;

  startSeedDate = new Date();
  endSeedDate = new Date(Date.now() + 30 * 60 * 1000);
  internalDate!: Date;

  get isWeekly(): boolean {
    return this.scheduleData?.isWeeklyRepeat || false;
  }

  onWeeklyChange(args: any) {
    const newValue = args?.value;

    if (typeof newValue === "boolean" && this.scheduleData) {
      this.scheduleData.isWeeklyRepeat = newValue;
    }
    //console.log("Schedule Data Changed:", this.scheduleData);
  }

  constructor(
    private params: ModalDialogParams,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
    private page: Page,
  ) {
    if (params.context?.categories) {
      this.categories = params.context.categories.map((cat: any) => ({
        ...cat,
        expanded: false,
        apps: cat.apps
          ? cat.apps.map((app: any) => ({
              ...app,
              selected: false,
            }))
          : [],
      }));
    } else {
      this.categories = [];
    }

    this.page.on("loaded", (args) => {
      (<Page>args.object).backgroundColor = new Color("#00000000");
    });
  }

  ngOnInit = () => {
    this.initializeSchedule();
  };

  toggleExpand(cat: Category) {
    if (cat.expanded) {
      cat.expanded = false;
      return;
    }

    cat.expanded = true;

    const needsLoading =
      cat.apps.length > 0 && cat.apps.some((app) => !app.icon);

    if (needsLoading) {
      cat.loading = true;
      this.cdr.markForCheck();

      setTimeout(() => {
        this.zone.run(() => {
          const pm = Utils.android.getApplicationContext().getPackageManager();

          cat.apps.forEach((app) => {
            if (app.nativeInfo && !app.icon) {
              try {
                const nativeIcon = app.nativeInfo.loadIcon(pm);
                const iconSource = new ImageSource();
                iconSource.setNativeSource(nativeIcon);
                app.icon = iconSource;
                app.nativeInfo = null;
              } catch (e) {
                console.error("Icon error", e);
              }
            }
          });

          cat.loading = false;
          cat.expanded = true;
          this.cdr.detectChanges();
        });
      }, 100);
    }
  }

  toggleAll(cat: any, args: any) {
    const isChecked = args?.value;
    if (typeof isChecked !== "boolean") return;

    if (this.isAllSelected(cat) !== isChecked) {
      cat.apps.forEach((app: AppItem) => (app.selected = isChecked));
    }

    this.syncSelectedAppsToSchedule();
  }

  onAppToggle(app: AppItem, cat: any, args: any) {
    const isChecked = args?.value;
    if (typeof isChecked !== "boolean") return;

    app.selected = isChecked;

    this.syncSelectedAppsToSchedule();
  }

  get isAnyExpanded(): boolean {
    return this.categories.some((cat) => cat.expanded);
  }

  toggleDay(index: number) {
    this.days[index] = !this.days[index];

    if (!this.scheduleData) return;

    this.scheduleData.repeatDays = [];
    this.days.forEach((isActive, idx) => {
      if (isActive) {
        this.scheduleData.repeatDays.push(this.dayNames[idx]);
      }
    });
  }

  isAllSelected(cat: any): boolean {
    if (!cat || !cat.apps || cat.apps.length === 0) return false;
    return cat.apps.every((app: AppItem) => app.selected);
  }

  get isFormValid(): boolean {
    if (!this.scheduleData) return false;

    const hasApps = this.scheduleData.apps && this.scheduleData.apps.length > 0;

    const hasTimes =
      !!this.scheduleData.startTime && !!this.scheduleData.endTime;

    let hasValidRecurrence = true;
    if (this.scheduleData.isWeeklyRepeat) {
      hasValidRecurrence =
        this.scheduleData.repeatDays && this.scheduleData.repeatDays.length > 0;
    }

    return hasApps && hasTimes && hasValidRecurrence;
  }

  onClose() {
    this.params.closeCallback({ action: "cancel" });
  }

  initializeSchedule() {
    const start = new Date();
    const end = new Date(start.getTime() + 30 * 60 * 1000);

    this.scheduleData = {
      startTime: start,
      endTime: end,
      isWeeklyRepeat: false,
      repeatDays: [],
      apps: [],
    };

    this.startSeedDate = this.scheduleData.startTime;
    this.internalDate = this.scheduleData.startTime;

    if (this.categories && this.categories.length > 0) {
      this.categories.forEach((cat: any) => {
        cat.expanded = false;

        if (cat.apps && cat.apps.length > 0) {
          cat.apps.forEach((app: any) => {
            const targetId = app.id || app.packageName || app.uid || app.name;
            app.selected = this.scheduleData.apps.includes(targetId);
          });
        }
      });
    }
  }

  formatToAMPM = (date: Date): string => {
    return date.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  };

  onStartTimeChange(emittedTimestamp: number) {
    if (!emittedTimestamp || isNaN(emittedTimestamp)) return;

    const newStartDate = new Date(emittedTimestamp);

    this.startSeedDate = newStartDate;

    if (!this.scheduleData) {
      this.scheduleData = {
        startTime: newStartDate,
        endTime: new Date(newStartDate.getTime() + 30 * 60 * 1000),
        isWeeklyRepeat: false,
        repeatDays: [],
        apps: [],
      };

      this.cdr.detectChanges();
      return;
    }

    this.scheduleData.startTime = newStartDate;
    this.scheduleData.endTime = new Date(
      newStartDate.getTime() + 30 * 60 * 1000,
    );
  }

  onEndTimeChange = (emittedTimestamp: number) => {
    if (!emittedTimestamp || isNaN(emittedTimestamp)) return;

    let newEndDate = new Date(emittedTimestamp);

    if (!this.scheduleData) {
      this.scheduleData = {
        startTime: new Date(newEndDate.getTime() - 30 * 60 * 1000),
        endTime: newEndDate,
        isWeeklyRepeat: false,
        repeatDays: [],
        apps: [],
      };
      return;
    }

    if (newEndDate.getTime() < this.scheduleData.startTime.getTime()) {
      newEndDate.setDate(newEndDate.getDate() + 1);
    }

    this.scheduleData.endTime = newEndDate;
  };

  private syncSelectedAppsToSchedule = () => {
    if (!this.scheduleData) return;

    const uniqueAppIdentifiers: string[] = [];

    this.categories.forEach((cat: any) => {
      if (cat.apps && cat.apps.length > 0) {
        cat.apps.forEach((app: any) => {
          if (app.selected) {
            const structuralId =
              app.id || app.packageName || app.uid || app.name;
            uniqueAppIdentifiers.push(structuralId);
          }
        });
      }
    });

    this.scheduleData.apps = uniqueAppIdentifiers;

    console.log("Schedule Data Changed:", this.scheduleData);
  };

  // Inside your modal/setup component file's onSchedule() method:
  onSchedule() {
    if (!this.checkUsagePermission() || !this.checkOverlayPermission()) return;

    const targetPackages: string[] = this.categories
      .flatMap((cat) => cat.apps)
      .filter((app) => app.selected && typeof app.packageName === "string")
      .map((app) => app.packageName as string);

    if (targetPackages.length === 0) {
      alert("Please select at least one app to block.");
      return;
    }

    const scheduleId = "focus_schedule_" + Date.now();
    const startTime = this.scheduleData.startTime.getTime();
    const endTime = this.scheduleData.endTime.getTime();

    const scheduleProfile: FocusScheduleProfile = {
      id: scheduleId,
      startTimeMs: startTime,
      endTimeMs: endTime,
      isWeekly: this.scheduleData.isWeeklyRepeat,
      repeatDays: this.scheduleData.repeatDays,
      blockedApps: targetPackages,
    };

    try {
      // 1. Write profile to database array tracking system
      const existingSchedulesRaw = ApplicationSettings.getString(
        "savedSchedules",
        "[]",
      );
      const existingSchedulesList = JSON.parse(existingSchedulesRaw);
      existingSchedulesList.push(scheduleProfile);
      ApplicationSettings.setString(
        "savedSchedules",
        JSON.stringify(existingSchedulesList),
      );

      // 2. CRITICAL PREPARATION FIX FOR WAKEUP SERVICE:
      // Write runtime configuration data directly to the keys your service requires
      ApplicationSettings.setString(
        "blockedApps",
        JSON.stringify(targetPackages),
      );
      ApplicationSettings.setNumber("endTime", endTime);

      // 3. Register Alarm hook
      this.registerAndroidSystemAlarm(scheduleProfile);

      this.params.closeCallback({ action: "scheduled", id: scheduleId });
    } catch (error) {
      console.error(
        "Failure serializing scheduled profile configurations:",
        error,
      );
    }
  }

  private registerAndroidSystemAlarm(profile: FocusScheduleProfile) {
    const context = Utils.android.getApplicationContext();
    const alarmManager = context.getSystemService(
      android.content.Context.ALARM_SERVICE,
    ) as android.app.AlarmManager;

    if (!alarmManager) return;

    // RUNTIME PROTECTION: Guard against crashes on Android 13+ (API level 33+)
    if (android.os.Build.VERSION.SDK_INT >= 33) {
      if (!alarmManager.canScheduleExactAlarms()) {
        console.log(
          "SCHEDULE_EXACT_ALARM permission missing! Directing user to Settings menu...",
        );

        const intent = new android.content.Intent(
          android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
          android.net.Uri.parse("package:" + context.getPackageName()),
        );
        intent.setFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
        return; // Stop execution to prevent the crash
      }
    }

    // Define the target Receiver Intent block
    const intent = new android.content.Intent();
    intent.setClassName(
      context.getPackageName(),
      "org.nativescript.FocusGuardApp.ScheduleAlarmReceiver",
    );
    intent.putExtra("schedule_profile_id", profile.id);

    const pendingIntent = android.app.PendingIntent.getBroadcast(
      context,
      this.getHashCode(profile.id) % 100000, // FIX: Use custom hash helper function
      intent,
      android.app.PendingIntent.FLAG_UPDATE_CURRENT | 0x04000000, // FLAG_IMMUTABLE
    );

    // Safely register exact timing execution windows
    if (android.os.Build.VERSION.SDK_INT >= 23) {
      alarmManager.setExactAndAllowWhileIdle(
        android.app.AlarmManager.RTC_WAKEUP,
        profile.startTimeMs,
        pendingIntent,
      );
    } else {
      alarmManager.setExact(
        android.app.AlarmManager.RTC_WAKEUP,
        profile.startTimeMs,
        pendingIntent,
      );
    }

    console.log(
      `--- System Alarm Successfully Registered for: ${new Date(profile.startTimeMs).toLocaleTimeString()} ---`,
    );
  }

  private getHashCode(str: string): number {
    let hash = 0;
    if (str.length === 0) return hash;

    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash |= 0;
    }

    return Math.abs(hash);
  }

  private checkUsagePermission() {
    const context = Utils.android.getApplicationContext();
    const appOps = context.getSystemService(
      android.content.Context.APP_OPS_SERVICE,
    ) as android.app.AppOpsManager;
    const mode = appOps.checkOpNoThrow(
      "android:get_usage_stats",
      android.os.Process.myUid(),
      context.getPackageName(),
    );

    if (mode !== android.app.AppOpsManager.MODE_ALLOWED) {
      console.log("Permission NOT granted. Opening settings...");
      const intent = new android.content.Intent(
        android.provider.Settings.ACTION_USAGE_ACCESS_SETTINGS,
      );
      intent.setFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
      context.startActivity(intent);
      return false;
    }
    return true;
  }

  private checkOverlayPermission() {
    const context = Utils.android.getApplicationContext();
    if (android.os.Build.VERSION.SDK_INT >= 23) {
      if (!android.provider.Settings.canDrawOverlays(context)) {
        console.log("Overlay permission NOT granted. Opening settings...");
        const intent = new android.content.Intent(
          android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
          android.net.Uri.parse("package:" + context.getPackageName()),
        );
        intent.setFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
        return false;
      }
    }
    return true;
  }
}
