import { Pipe, PipeTransform } from '@angular/core';
import * as format from './format';

@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(amount: number | null | undefined): string {
    return format.money(amount);
  }
}

@Pipe({ name: 'dateTime' })
export class DateTimePipe implements PipeTransform {
  transform(when: string | number | Date | null | undefined, style: 'short' | 'long' | 'time' = 'short'): string {
    return style === 'long' ? format.dateTimeLong(when) : style === 'time' ? format.time(when) : format.dateTime(when);
  }
}

@Pipe({ name: 'duration' })
export class DurationPipe implements PipeTransform {
  transform(seconds: number | null | undefined): string {
    return format.duration(seconds);
  }
}
