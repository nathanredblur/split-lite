/**
 * Pure helpers for the web menu (`MenuView.web.tsx`). They take the same `actions` tree as the
 * native menu so the screens don't change.
 */

/** The fields of `@expo/ui`'s `MenuAction` the web menu reads. */
export interface WebMenuAction {
  id?: string;
  title: string;
  state?: 'on' | 'off';
  attributes?: { destructive?: boolean; disabled?: boolean; hidden?: boolean };
  subactions?: WebMenuAction[];
  displayInline?: boolean;
}

export interface WebMenuItem {
  /** Sent back through `onPressAction`, like the native menu: `id`, else `title`. */
  event: string;
  title: string;
  destructive: boolean;
  disabled: boolean;
  /** `true` or `false` for items with a `state`, which then show a checkmark when on. */
  checked?: boolean;
}

export interface WebMenuGroup {
  title?: string;
  items: WebMenuItem[];
}

const toItem = (action: WebMenuAction): WebMenuItem => ({
  event: action.id ?? action.title,
  title: action.title,
  destructive: !!action.attributes?.destructive,
  disabled: !!action.attributes?.disabled,
  ...(action.state ? { checked: 'on' === action.state } : {}),
});

const isVisible = (action: WebMenuAction) => !action.attributes?.hidden;

/**
 * Splits the actions into the groups the menu draws between dividers: loose actions share a group,
 * and each action with `subactions` (inline section or submenu: web shows both inline) is its own
 * group with its title. Hidden actions and empty groups are left out.
 */
export const toMenuGroups = (actions: WebMenuAction[]): WebMenuGroup[] => {
  const groups: WebMenuGroup[] = [];
  let loose: WebMenuItem[] = [];

  const flushLoose = () => {
    if (loose.length) {
      groups.push({ items: loose });
      loose = [];
    }
  };

  for (const action of actions.filter(isVisible)) {
    if (!action.subactions) {
      loose.push(toItem(action));
      continue;
    }

    flushLoose();
    const items = action.subactions.filter(isVisible).map(toItem);
    if (items.length) {
      groups.push(action.title ? { title: action.title, items } : { items });
    }
  }

  flushLoose();
  return groups;
};

/**
 * The item focus moves to from `from` (`-1` for none) when stepping by `step`, skipping disabled
 * items and wrapping around. `-1` when every item is disabled.
 */
export const nextEnabledIndex = (items: WebMenuItem[], from: number, step: 1 | -1) => {
  for (let offset = 1; offset <= items.length; offset += 1) {
    const index = (((from + step * offset) % items.length) + items.length) % items.length;
    if (!items[index]?.disabled) {
      return index;
    }
  }
  return -1;
};

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MARGIN = 8;

/**
 * Where to put a menu of `menu` size for a trigger at `trigger`, inside a `viewport` window: below
 * the trigger, or above when there's more room there; lined up with the trigger's left edge, or its
 * right edge when the trigger is in the right half; always inside the window.
 */
export const placeMenu = (
  trigger: Rect,
  menu: { width: number; height: number },
  viewport: { width: number; height: number },
) => {
  const below = viewport.height - (trigger.y + trigger.height);
  const above = trigger.y;
  const top =
    below >= menu.height + MARGIN || below >= above
      ? trigger.y + trigger.height + 4
      : trigger.y - menu.height - 4;
  const left =
    trigger.x + trigger.width / 2 > viewport.width / 2
      ? trigger.x + trigger.width - menu.width
      : trigger.x;

  const clamp = (value: number, size: number, max: number) =>
    Math.max(MARGIN, Math.min(value, max - size - MARGIN));

  return {
    top: clamp(top, menu.height, viewport.height),
    left: clamp(left, menu.width, viewport.width),
  };
};
