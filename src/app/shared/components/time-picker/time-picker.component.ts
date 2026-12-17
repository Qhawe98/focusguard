import {
  Component,
  NO_ERRORS_SCHEMA,
  Output,
  Input,
  EventEmitter,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import { NativeScriptDateTimePickerModule } from "@nativescript/datetimepicker/angular";
import { Device } from "@nativescript/core";

@Component({
  selector: "ns-time-picker-modal",
  templateUrl: "./time-picker.component.html",
  styleUrl: "./time-picker.component.css",
  schemas: [NO_ERRORS_SCHEMA],
  standalone: true,
  imports: [CommonModule, NativeScriptDateTimePickerModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimePickerComponent {
  public internalDate: Date = new Date();
  public systemLocale: string = "en_US";

  constructor(private cdr: ChangeDetectorRef) {
    this.systemLocale = Device.language || "en_US";
  }

  @Input() set timeValue(value: any) {
    if (!value) return;

    let targetDate: Date;
    if (value instanceof Date) {
      targetDate = value;
    } else {
      targetDate = new Date(value);
    }

    if (
      !isNaN(targetDate.getTime()) &&
      targetDate.getTime() !== this.internalDate.getTime()
    ) {
      this.internalDate = targetDate;
      this.cdr.markForCheck(); // Clean view update cycle
    }
  }

  @Output() timeChanged = new EventEmitter<number>();

  onTimeFieldChange(args: any) {

    const pickerField = args?.object;
    if (!pickerField) {
      return;
    }

    const selectedTime: Date = pickerField.time;

    if (!selectedTime || !(selectedTime instanceof Date)) {
      return;
    }

    const localTargetDate = new Date();
    localTargetDate.setHours(
      selectedTime.getHours(),
      selectedTime.getMinutes(),
      0,
      0,
    );

    const timestamp = localTargetDate.getTime();
    this.timeChanged.emit(timestamp);
  }
}
