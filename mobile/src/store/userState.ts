import { useAddExpenseStore } from '@/store/addExpenseStore';

/**
 * Forgets who was adding expenses and their default currency, so the next account starts from its
 * own currency. `resetState` prefers `preferredCurrency` over the current user's currency.
 */
export const clearAddExpenseUser = () =>
  useAddExpenseStore.setState({ preferredCurrency: undefined, currentUser: undefined });

/**
 * Whether the session an async call started in is still the current one. A call that finishes
 * after a sign-out or an account switch must not write into the next session. Compare something
 * each sign-in replaces, like the session's user object.
 */
export const isSameSession = <T>(startedWith: T | null, current: T | null) =>
  null !== startedWith && startedWith === current;
