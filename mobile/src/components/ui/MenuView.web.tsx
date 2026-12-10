import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet } from 'react-native';

import { colors, spacing } from '@/theme/tokens';

import type { MenuComponentProps } from './MenuView';
import { type Rect, type WebMenuItem, nextEnabledIndex, placeMenu, toMenuGroups } from './webMenu';

export type { MenuAction, MenuComponentProps, NativeActionEvent } from './MenuView';

const MENU_WIDTH = 250;
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

const rectOf = (node: unknown): Rect => {
  const { x, y, width, height } = (node as HTMLElement).getBoundingClientRect();
  return { x, y, width, height };
};

const itemStyle = (item: WebMenuItem, focused: boolean): React.CSSProperties => ({
  display: 'flex',
  alignItems: 'center',
  gap: spacing[2],
  width: '100%',
  minHeight: 44,
  padding: `0 ${spacing[4]}px`,
  border: 'none',
  outline: 'none',
  background: focused ? String(colors.highlight) : 'transparent',
  color: String(item.destructive ? colors.destructive : colors.label),
  opacity: item.disabled ? 0.4 : 1,
  font: `17px ${FONT}`,
  textAlign: 'left',
  cursor: item.disabled ? 'default' : 'pointer',
});

const MenuList: React.FC<{
  title?: string;
  actions: MenuComponentProps['actions'];
  anchor: Rect;
  onSelect: (event: string) => void;
}> = ({ title, actions, anchor, onSelect }) => {
  const groups = useMemo(() => toMenuGroups(actions), [actions]);
  const items = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  // Like iOS, the checkmark column is there only when some item can be checked.
  const hasStates = items.some((item) => undefined !== item.checked);
  const listRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const [focused, setFocused] = useState(() => nextEnabledIndex(items, -1, 1));

  useEffect(() => {
    const list = listRef.current;
    if (list) {
      setPosition(
        placeMenu(anchor, list.getBoundingClientRect(), {
          width: window.innerWidth,
          height: window.innerHeight,
        }),
      );
    }
  }, [anchor]);

  useEffect(() => {
    listRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]')[focused]?.focus();
  }, [focused, position]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const moves: Record<string, () => number> = {
      ArrowDown: () => nextEnabledIndex(items, focused, 1),
      ArrowUp: () => nextEnabledIndex(items, focused, -1),
      Home: () => nextEnabledIndex(items, -1, 1),
      End: () => nextEnabledIndex(items, items.length, -1),
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      setFocused(move());
    }
  };

  return (
    <div
      ref={listRef}
      role="menu"
      aria-label={title}
      onKeyDown={onKeyDown}
      style={{
        position: 'fixed',
        top: position?.top ?? anchor.y,
        left: position?.left ?? anchor.x,
        visibility: position ? 'visible' : 'hidden',
        width: MENU_WIDTH,
        maxHeight: '70vh',
        overflowY: 'auto',
        borderRadius: 13,
        background: String(colors.secondaryGroupedBackground),
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)',
        padding: `${spacing[1]}px 0`,
      }}
    >
      {title ? (
        <div
          style={{
            padding: `${spacing[2]}px ${spacing[4]}px`,
            color: String(colors.secondaryLabel),
            font: `13px ${FONT}`,
          }}
        >
          {title}
        </div>
      ) : null}
      {groups.map((group, groupIndex) => (
        <div
          key={`${groupIndex}-${group.title ?? ''}`}
          role="group"
          aria-label={group.title}
          style={
            groupIndex > 0 ? { borderTop: `6px solid ${String(colors.tertiaryFill)}` } : undefined
          }
        >
          {group.title ? (
            <div
              aria-hidden
              style={{
                padding: `${spacing[2]}px ${spacing[4]}px 0`,
                color: String(colors.secondaryLabel),
                font: `13px ${FONT}`,
              }}
            >
              {group.title}
            </div>
          ) : null}
          {group.items.map((item) => {
            const itemIndex = items.indexOf(item);
            return (
              <button
                key={item.event}
                type="button"
                role={undefined === item.checked ? 'menuitem' : 'menuitemradio'}
                aria-checked={item.checked}
                aria-disabled={item.disabled}
                tabIndex={itemIndex === focused ? 0 : -1}
                onMouseEnter={() => !item.disabled && setFocused(itemIndex)}
                onClick={() => !item.disabled && onSelect(item.event)}
                style={itemStyle(item, itemIndex === focused)}
              >
                {hasStates ? (
                  <span aria-hidden style={{ width: 16, color: String(colors.tint) }}>
                    {item.checked ? '✓' : ''}
                  </span>
                ) : null}
                <span style={{ flex: 1 }}>{item.title}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
};

/**
 * The web's menu, with `@expo/ui`'s `MenuView` props: a button around the children that opens a
 * popup menu next to it. Arrow keys, Home and End move between items, Escape or a click outside
 * closes it, and focus goes back to the button.
 */
export const MenuView: React.FC<MenuComponentProps> = ({
  title,
  actions,
  onPressAction,
  onOpenMenu,
  onCloseMenu,
  style,
  testID,
  children,
}) => {
  const triggerRef = useRef<React.ComponentRef<typeof Pressable>>(null);
  const [anchor, setAnchor] = useState<Rect | null>(null);

  const close = () => {
    setAnchor(null);
    onCloseMenu?.();
    (triggerRef.current as unknown as HTMLElement | null)?.focus();
  };

  return (
    <>
      <Pressable
        ref={triggerRef}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={title}
        aria-expanded={!!anchor}
        onPress={() => {
          setAnchor(rectOf(triggerRef.current));
          onOpenMenu?.();
        }}
        style={style}
      >
        {children}
      </Pressable>
      <Modal transparent visible={!!anchor} onRequestClose={close}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
        {anchor ? (
          <MenuList
            title={title}
            actions={actions}
            anchor={anchor}
            onSelect={(event) => {
              close();
              onPressAction?.({ nativeEvent: { event } });
            }}
          />
        ) : null}
      </Modal>
    </>
  );
};
