/**
 * The native menu (UIMenu / Material dropdown). Web has its own in `MenuView.web.tsx`, with the
 * same props, because `@expo/ui` renders only the trigger there.
 */
export {
  type MenuAction,
  type MenuComponentProps,
  MenuView,
  type NativeActionEvent,
} from '@expo/ui/community/menu';
