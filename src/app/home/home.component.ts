import {
  ChangeDetectorRef,
  Component,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  OnInit,
  ViewContainerRef,
} from "@angular/core";
import { Router } from "@angular/router";
import { CommonModule } from "@angular/common";
import { SharedService } from "../shared/services/shared.service";
import {
  ModalDialogService,
  NativeScriptCommonModule,
} from "@nativescript/angular";
import { FocusModalComponent } from "../focus-modal/focus-modal.component";
import { AppService } from "../shared/services/app.service";
import { ScheduleModalComponent } from "../schedule-modal/schedule-modal.component";
import { Application, ApplicationSettings, Utils } from "@nativescript/core";
import { confirm } from "@nativescript/core/ui/dialogs";
import { AppStateManager } from "../shared/services/app-state.service";

@Component({
  selector: "ns-home",
  templateUrl: "./home.component.html",
  styleUrl: "./home.component.css",
  schemas: [NO_ERRORS_SCHEMA],
  imports: [CommonModule, NativeScriptCommonModule],
  standalone: true,
})
export class HomeComponent implements OnInit, OnDestroy {
  isProtected: boolean = false;
  private pollInterval: any = null;

  private stateListener: any;
  private resumeListener: any;

  stats: { title: string; count: number; icon: string }[] = [
    { title: "Apps Locked", count: 5, icon: "\uf023" },
    { title: "Block Count", count: 42, icon: "\uf05e" },
    { title: "Hours Saved", count: 13, icon: "\uf017" },
  ];

  constructor(
    private router: Router,
    private sharedService: SharedService,
    private modalService: ModalDialogService,
    private vcRef: ViewContainerRef,
    private appService: AppService,
    private cd: ChangeDetectorRef,
  ) {}

  ngOnInit() {
    // 1. Initial read
    this.isProtected = ApplicationSettings.getBoolean(
      "isServiceRunning",
      false,
    );
    console.log("Is protected:", this.isProtected);

    // 2. Poll every second — works across JS contexts
    this.pollInterval = setInterval(() => {
      const current = ApplicationSettings.getBoolean("isServiceRunning", false);
      if (current !== this.isProtected) {
        this.isProtected = current;
        this.cd.detectChanges();
      }
    }, 1000);

    // 3. Resume listener for immediate sync when returning from background
    this.resumeListener = () => {
      this.isProtected = ApplicationSettings.getBoolean(
        "isServiceRunning",
        false,
      );
      this.cd.detectChanges();
    };
    Application.on(Application.resumeEvent, this.resumeListener);

    setTimeout(() => {
      this.appService.loadApps();
    }, 500);
  }

  ngOnDestroy() {
    Application.off(Application.resumeEvent, this.resumeListener);

    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
  }

  private updateShieldStatus() {
    this.isProtected = ApplicationSettings.getBoolean(
      "isServiceRunning",
      false,
    );
    this.cd.detectChanges();
  }

  showFocusModal() {
    const options = {
      viewContainerRef: this.vcRef,
      context: { categories: this.appService.categories },
      fullscreen: false,
      animated: true,
    };

    this.modalService.showModal(FocusModalComponent, options).then((result) => {
      console.log("Focus Modal closed with:", result);
      if (result?.action === "started") {
        this.updateShieldStatus();
      }
    });
  }

  onShieldTap = async () => {
    if (this.isProtected) {
      const result = await confirm({
        title: "Stop Protection",
        message: "Are you sure you want to stop the app blocker?",
        okButtonText: "Stop",
        cancelButtonText: "Cancel",
      });

      if (result === true) {
        console.log("User confirmed. Stopping service...");
        this.stopProtectionService();
      } else {
        console.log("User cancelled. Protection remains ON.");
      }
    } else {
      this.showFocusModal();
    }
  };

  private stopProtectionService() {
    const context = Utils.android.getApplicationContext();

    // ✅ Fixed class name to match @JavaProxy
    const intent = new android.content.Intent();
    intent.setClassName(
      context.getPackageName(),
      "org.nativescript.FocusGuardApp.AppBlockerService",
    );
    context.stopService(intent);

    // ✅ Persist false so resumeListener reads correct value
    ApplicationSettings.setBoolean("isServiceRunning", false);
    AppStateManager.getInstance().isServiceRunning = false;
    this.isProtected = false;
    this.cd.detectChanges();
  }

  showScheduleModal() {
    const options = {
      viewContainerRef: this.vcRef,
      context: { categories: this.appService.categories },
      fullscreen: false,
      animated: true,
    };

    this.modalService
      .showModal(ScheduleModalComponent, options)
      .then((result) => {
        console.log("Schedule Modal closed with:", result);
        this.updateShieldStatus();
      });
  }

  goToHome() {
    this.router.navigate(["/home"]);
  }

  configureShieldProtection() {
    this.sharedService.updateCurrentPage("shield");
    this.router.navigate(["/shield"]);
  }
}
