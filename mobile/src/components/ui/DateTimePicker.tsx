import {
  DateTimePicker as NativeDateTimePicker,
  type DateTimePickerProps as NativeDateTimePickerProps,
} from '@expo/ui/community/datetime-picker';
import React from 'react';

export interface DateTimePickerProps extends NativeDateTimePickerProps {
  /** Names the web's date field. Native pickers sit beside the row's title, which names them. */
  accessibilityLabel?: string;
}

/**
 * The native date picker. Web has its own in `DateTimePicker.web.tsx`, with the same props: the
 * browser's date field, which screens show inline like the compact iOS picker.
 */
export const DateTimePicker: React.FC<DateTimePickerProps> = ({
  accessibilityLabel: _label,
  ...props
}) => <NativeDateTimePicker {...props} />;
