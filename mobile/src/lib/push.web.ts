/**
 * Web has no Expo push: these keep the app's push calls working without loading
 * `expo-notifications`, whose web build warns in the console. Web Push replaces this file (§1.4).
 */
import type { EnablePushResult, PushState } from './push';

export const getPushState = async (): Promise<PushState> => 'unsupported';

export const enablePush = async (_sessionToken: string): Promise<EnablePushResult> => 'unsupported';

export const disablePush = async (_sessionToken: string) => {};

export const shouldOfferPush = async () => false;

export const markPushOffered = async () => {};
