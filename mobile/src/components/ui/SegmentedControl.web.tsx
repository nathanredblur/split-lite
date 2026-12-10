import React, { useRef } from 'react';
import { Appearance } from 'react-native';

import { colors } from '@/theme/tokens';

import type { SegmentedControlProps } from './SegmentedControl';

/** The selected segment: white on light, a lighter gray on dark, like iOS. */
const SELECTED =
  'dark' === Appearance.getColorScheme() ? colors.highlight : colors.secondaryGroupedBackground;
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

/**
 * The web's segmented control, with `@expo/ui`'s `SegmentedControl` props: a radio group drawn
 * like the iOS control. Tab reaches the selected segment, arrow keys pick the next one.
 */
export const SegmentedControl: React.FC<SegmentedControlProps> = ({
  values = [],
  selectedIndex = -1,
  enabled = true,
  onChange,
  onValueChange,
  accessibilityLabel,
  testID,
}) => {
  const groupRef = useRef<HTMLDivElement>(null);

  const select = (index: number) => {
    const value = values[index];
    if (!enabled || undefined === value || index === selectedIndex) {
      return;
    }
    onChange?.({ nativeEvent: { selectedSegmentIndex: index, value } });
    onValueChange?.(value);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step || !values.length) {
      return;
    }
    event.preventDefault();
    const next = (Math.max(selectedIndex, 0) + step + values.length) % values.length;
    select(next);
    groupRef.current?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  };

  const focusable = selectedIndex >= 0 ? selectedIndex : 0;

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={accessibilityLabel}
      aria-disabled={!enabled}
      data-testid={testID}
      onKeyDown={onKeyDown}
      style={{
        display: 'flex',
        gap: 2,
        padding: 2,
        borderRadius: 9,
        background: String(colors.tertiaryFill),
        opacity: enabled ? 1 : 0.5,
      }}
    >
      {values.map((value, index) => {
        const selected = index === selectedIndex;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={!enabled}
            tabIndex={index === focusable ? 0 : -1}
            onClick={() => select(index)}
            style={{
              flex: 1,
              minHeight: 32,
              border: 'none',
              borderRadius: 7,
              background: selected ? String(SELECTED) : 'transparent',
              boxShadow: selected ? '0 2px 6px rgba(0, 0, 0, 0.12)' : 'none',
              color: String(colors.label),
              font: `${selected ? 600 : 400} 13px ${FONT}`,
              cursor: enabled ? 'pointer' : 'default',
            }}
          >
            {value}
          </button>
        );
      })}
    </div>
  );
};
