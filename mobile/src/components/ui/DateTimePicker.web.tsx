import { format } from 'date-fns';
import React from 'react';
import { Appearance } from 'react-native';

import { colors, spacing } from '@/theme/tokens';

import type { DateTimePickerProps } from './DateTimePicker';

const toInputValue = (date: Date | undefined) => (date ? format(date, 'yyyy-MM-dd') : undefined);

/** A `yyyy-MM-dd` day at local noon, so no time zone moves it to another day. */
const fromInputValue = (value: string) => {
  const [year, month, day] = value.split('-').map(Number);
  return year && month && day ? new Date(year, month - 1, day, 12) : null;
};

/**
 * The web's date picker, with `@expo/ui`'s `DateTimePicker` props: the browser's own date field
 * (a calendar popup on desktop, the system wheel on iPhone), drawn like the compact iOS picker.
 * Only `mode="date"`, the one the app uses.
 */
export const DateTimePicker: React.FC<DateTimePickerProps> = ({
  value,
  onChange,
  onValueChange,
  mode = 'date',
  minimumDate,
  maximumDate,
  disabled,
  accessibilityLabel,
  testID,
}) => {
  if ('date' !== mode) {
    throw new Error(`DateTimePicker on web only supports mode="date", got "${mode}".`);
  }

  return (
    <input
      type="date"
      value={toInputValue(value)}
      min={toInputValue(minimumDate)}
      max={toInputValue(maximumDate)}
      disabled={disabled}
      aria-label={accessibilityLabel}
      data-testid={testID}
      onChange={(event) => {
        const date = fromInputValue(event.target.value);
        // Cleared with the field's reset button: the date stays as it was.
        if (!date) {
          return;
        }
        const nativeEvent = { timestamp: date.getTime(), utcOffset: -date.getTimezoneOffset() };
        onValueChange?.({ nativeEvent }, date);
        onChange?.({ type: 'set', nativeEvent }, date);
      }}
      style={{
        colorScheme: Appearance.getColorScheme() ?? 'light',
        minHeight: 34,
        padding: `${spacing[1]}px ${spacing[3]}px`,
        border: 'none',
        borderRadius: 8,
        background: String(colors.tertiaryFill),
        color: String(colors.tint),
        font: '17px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      }}
    />
  );
};
