import {
  Component,
  NO_ERRORS_SCHEMA,
  Optional,
  ViewContainerRef,
  OnInit,
  OnDestroy,
} from "@angular/core";
import { Router } from "@angular/router";
import { ModalDialogService, PageRouterOutlet } from "@nativescript/angular";
import { Application } from "@nativescript/core";
import { TopActionBarComponent } from "./shared/components/top-action-bar/top-action-bar.component";
import { SharedService } from "./shared/services/shared.service";
import { Subscription } from "rxjs";
import { FocusModalComponent } from "./focus-modal/focus-modal.component";

// 1. Hook the window configurations into your existing native Android listener block
if (Application.android) {
  Application.android.on("activityCreated", (args: any) => {
    const activity = args.activity;
    const window = activity.getWindow();

    // Maintain your custom layout transparent styling values
    window.setStatusBarColor(0x00000000);
    window.setNavigationBarColor(0x00000000);

    // CRITICAL WAKEUP MERGE: Force hardware screen on and dismiss keyguard locks
    if (android.os.Build.VERSION.SDK_INT >= 27) {
      // Modern Android API 27+ explicit configuration calls
      activity.setTurnScreenOn(true);
      activity.setShowWhenLocked(true);

      const keyguardManager = activity.getSystemService(
        android.content.Context.KEYGUARD_SERVICE,
      );
      if (keyguardManager) {
        keyguardManager.requestDismissKeyguard(activity, null);
      }
    } else {
      // Legacy Android parameters fallback matrix configuration
      window.addFlags(
        android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
          android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON |
          android.view.WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD |
          android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
      );
    }
    console.log("--- Hardware Blocker Screen Interceptors Armed ---");
  });
}

@Component({
  selector: "ns-app",
  standalone: true,
  templateUrl: "./app.component.html",
  imports: [PageRouterOutlet, TopActionBarComponent],
  schemas: [NO_ERRORS_SCHEMA],
})
export class AppComponent implements OnInit, OnDestroy {
  activeButton: string = "home";
  currentTitle: string = "Home";
  private pageSub!: Subscription;

  constructor(
    private router: Router,
    private sharedService: SharedService,
    @Optional() private modalService: ModalDialogService,
    private vcRef: ViewContainerRef,
  ) {}

  showFocusModal() {
    const options = {
      viewContainerRef: this.vcRef,
      context: {},
      fullscreen: false,
      animated: true,
    };

    this.modalService.showModal(FocusModalComponent, options).then((result) => {
      console.log("Modal closed with:", result);
    });
  }

  ngOnInit() {
    this.pageSub = this.sharedService.currentPage.subscribe((page) => {
      this.activeButton = page;
    });
  }

  setActive(buttonName: string) {
    this.activeButton = buttonName;
  }

  setCurrentTitle(titleName: string) {
    this.currentTitle = titleName;
  }

  onHomeClick = () => {
    this.setActive("home");
    this.setCurrentTitle("Home");
    this.router.navigate(["/home"]);
  };

  onSettingsClick = () => {
    this.setActive("settings");
    this.setCurrentTitle("Settings");
    this.router.navigate(["/settings"]);
  };

  onShieldClick = () => {
    this.setActive("shield");
    this.setCurrentTitle("Shield");
    this.router.navigate(["/shield"]);
  };

  ngOnDestroy() {
    if (this.pageSub) {
      this.pageSub.unsubscribe();
    }
  }
}
