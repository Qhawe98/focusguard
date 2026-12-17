import {
  Component,
  NO_ERRORS_SCHEMA,
  OnInit,
  ChangeDetectorRef,
} from "@angular/core";
import { Router } from "@angular/router";
import {
  NativeScriptCommonModule,
  NativeScriptFormsModule,
} from "@nativescript/angular";
import { Application, ApplicationSettings, Utils } from "@nativescript/core";

interface BlockedSite {
  id: string;
  url: string;
}

@Component({
  selector: "ns-shield",
  imports: [NativeScriptCommonModule, NativeScriptFormsModule],
  standalone: true,
  templateUrl: "./shield.component.html",
  styleUrl: "./shield.component.css",
  schemas: [NO_ERRORS_SCHEMA],
})
export class ShieldComponent implements OnInit {
  siteValue: string = "";
  blockedSiteList: BlockedSite[] = [];

  isFocusModeActive: boolean = false;
  isParentalModeActive: boolean = false;
  isSecurityModeActive: boolean = false;

  constructor(
    private router: Router,
    private cd: ChangeDetectorRef,
  ) {}

  ngOnInit() {
    // Load persisted states
    this.isFocusModeActive = ApplicationSettings.getBoolean(
      "isServiceRunning",
      false,
    );
    this.isParentalModeActive = ApplicationSettings.getBoolean(
      "parentalModeEnabled",
      false,
    );
    this.isSecurityModeActive = ApplicationSettings.getBoolean(
      "securityModeEnabled",
      false,
    );

    // Load user-defined blocked sites
    const raw = ApplicationSettings.getString("userBlockedSites", "[]");
    const urls: string[] = JSON.parse(raw);
    this.blockedSiteList = urls.map((url, i) => ({ id: String(i), url }));
  }

  onFocusModeToggle(args: any) {
    // Focus mode is read-only here — controlled from Home
    // Reset to actual state
    this.isFocusModeActive = ApplicationSettings.getBoolean(
      "isServiceRunning",
      false,
    );
    this.cd.detectChanges();
  }

  onParentalModeToggle(args: any) {
    const enabled: boolean = args.value;
    this.isParentalModeActive = enabled;
    ApplicationSettings.setBoolean("parentalModeEnabled", enabled);

    if (enabled) {
      this.requestVpnAndStart();
    } else {
      this.stopVpnService();
    }
  }

  onSecurityModeToggle(args: any) {
    const enabled: boolean = args.value;
    this.isSecurityModeActive = enabled;
    ApplicationSettings.setBoolean("securityModeEnabled", enabled);
    // Security mode logic can be wired here later
  }

  private requestVpnAndStart() {
    const context = Utils.android.getApplicationContext();

    // Android shows its own VPN consent dialog automatically
    const vpnIntent = android.net.VpnService.prepare(context);

    if (vpnIntent !== null) {
      // User hasn't consented yet — need to launch the consent activity
      // We need an Activity context for startActivityForResult
      const activity =
        Application.android?.foregroundActivity ||
        Application.android?.startActivity;
      if (activity) {
        activity.startActivityForResult(vpnIntent, 1001);
        // After user accepts, onActivityResult fires — handled in app.component
        // For now, listen via a flag
        console.log("VPN consent dialog shown");
      }
    } else {
      // Already consented — start directly
      this.startVpnService();
    }
  }

  private startVpnService() {
    const context = Utils.android.getApplicationContext();
    const intent = new android.content.Intent();
    intent.setClassName(
      context.getPackageName(),
      "org.nativescript.FocusGuardApp.DnsBlockerService",
    );
    if (android.os.Build.VERSION.SDK_INT >= 26) {
      context.startForegroundService(intent);
    } else {
      context.startService(intent);
    }
    console.log("DnsBlockerService started ✅");
  }

  private stopVpnService() {
    const context = Utils.android.getApplicationContext();
    const intent = new android.content.Intent();
    intent.setClassName(
      context.getPackageName(),
      "org.nativescript.FocusGuardApp.DnsBlockerService",
    );
    context.stopService(intent);
    console.log("DnsBlockerService stopped");
  }

  onAddSite() {
    const trimmed = this.siteValue
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "") // strip protocol
      .replace(/^www\./, "") // strip www
      .split("/")[0]; // strip path

    if (!trimmed) return;

    const uniqueId = `${Date.now()}`;
    this.blockedSiteList.push({ id: uniqueId, url: trimmed });
    this.siteValue = "";
    this.persistUserSites();
  }

  onRemoveSite(id: string) {
    this.blockedSiteList = this.blockedSiteList.filter(
      (item) => item.id !== id,
    );
    this.persistUserSites();
  }

  private persistUserSites() {
    const urls = this.blockedSiteList.map((s) => s.url);
    ApplicationSettings.setString("userBlockedSites", JSON.stringify(urls));
  }
}
