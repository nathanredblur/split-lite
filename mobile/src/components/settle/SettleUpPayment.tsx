import React, { type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, TextInput, type TextInputInstance, View } from 'react-native';

import { Avatar, Icon, Section, Text, icons } from '@/components/ui';
import { colors, fontWeights, spacing, typography } from '@/theme/tokens';

import { PaymentDate } from './PaymentDate';

const AMOUNT_MIN_WIDTH = 80;
const AMOUNT_MAX_WIDTH = 240;

/**
 * Native sizes the amount field to its text. A web <input> keeps a fixed width that pushes the
 * currency away from a short amount, so on web the width follows the text (about 22 px per
 * large-title digit).
 */
const webAmountWidth = (amount: string) =>
  'web' === Platform.OS
    ? { width: Math.min(AMOUNT_MAX_WIDTH, Math.max(AMOUNT_MIN_WIDTH, amount.length * 22 + 16)) }
    : null;

type PaymentUser = { name?: string | null; username?: string | null };

export interface SettleUpPaymentProps {
  currentUser: PaymentUser;
  friend: PaymentUser;
  isCurrentUserPaying: boolean;
  currency: string;
  amount: string;
  onAmountChange: (amount: string) => void;
  /** Focused when Save finds the amount invalid. */
  amountRef?: RefObject<TextInputInstance | null>;
  /** Set when the amount can't be saved. */
  amountError?: string | null;
  date: string;
  onDateChange: (date: string) => void;
  /** Shown between the amount and the date, e.g. where the payment goes. */
  children?: React.ReactNode;
}

/**
 * Who pays whom and a big editable amount, like Apple Cash, then the day it was paid. Shared by
 * the friend and group settle-up flows, like the web's src/components/Friend/SettleUpPayment.tsx.
 */
export const SettleUpPayment: React.FC<SettleUpPaymentProps> = ({
  currentUser,
  friend,
  isCurrentUserPaying,
  currency,
  amount,
  onAmountChange,
  amountRef,
  amountError,
  date,
  onDateChange,
  children,
}) => {
  const { t } = useTranslation();
  const payer = isCurrentUserPaying ? currentUser : friend;
  const receiver = isCurrentUserPaying ? friend : currentUser;
  const friendName = friend.name ?? friend.username ?? '';

  return (
    <View>
      <View style={styles.hero}>
        <View style={styles.avatars}>
          <Avatar name={payer.name} username={payer.username} size={56} />
          <Icon name={icons.arrowRight} size={20} color={colors.tertiaryLabel} weight="semibold" />
          <Avatar name={receiver.name} username={receiver.username} size={56} />
        </View>
        <Text variant="subheadline" color="secondaryLabel" align="center">
          {isCurrentUserPaying
            ? t('balances.settle.you_are_paying', { name: friendName })
            : t('balances.settle.is_paying_you', { name: friendName })}
        </Text>
        <View style={styles.amountRow}>
          <Text variant="title2" color="secondaryLabel">
            {currency.toUpperCase()}
          </Text>
          <TextInput
            ref={amountRef}
            value={amount}
            onChangeText={onAmountChange}
            keyboardType="decimal-pad"
            inputMode="decimal"
            selectionColor={colors.tint}
            placeholder="0"
            placeholderTextColor={colors.placeholder}
            accessibilityLabel={t('balances.settle.amount')}
            style={[
              styles.amountInput,
              webAmountWidth(amount),
              amountError ? styles.amountInvalid : null,
            ]}
            selectTextOnFocus
          />
        </View>
        {amountError ? (
          <Text variant="footnote" color="destructive" align="center">
            {amountError}
          </Text>
        ) : null}
      </View>

      {children}

      <Section>
        <PaymentDate value={date} onChange={onDateChange} />
      </Section>
    </View>
  );
};

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    gap: spacing[2],
    paddingHorizontal: spacing[4],
    paddingTop: spacing[2],
    paddingBottom: spacing[6],
  },
  avatars: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[4],
    marginBottom: spacing[1],
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
  },
  amountInput: {
    ...typography.largeTitle,
    minWidth: AMOUNT_MIN_WIDTH,
    maxWidth: AMOUNT_MAX_WIDTH,
    paddingVertical: spacing[1],
    color: colors.label,
    fontWeight: fontWeights.bold,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  amountInvalid: {
    color: colors.destructive,
  },
});
