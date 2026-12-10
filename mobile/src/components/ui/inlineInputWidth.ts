import { Platform, type TextStyle } from 'react-native';

/**
 * Width for a short value field beside a label in a row (amounts, percents). Native sizes the
 * field to its text, at least `minWidth`; a web <input> is about 20 characters wide by default and
 * squeezes the label to an ellipsis, so on web it gets a fixed `webWidth` that fits an amount.
 */
export const inlineInputWidth = (minWidth: number, webWidth = minWidth): TextStyle =>
  'web' === Platform.OS ? { width: webWidth } : { minWidth };
