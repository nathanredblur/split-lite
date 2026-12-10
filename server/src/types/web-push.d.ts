/** The part of web-push 4 that the server uses: the package ships no types of its own. */
declare module 'web-push' {
  export type PushSubscription = {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  };

  export type VapidDetails = { subject: string; publicKey: string; privateKey: string };

  export type SendResult = { statusCode: number; body: string; headers: Record<string, unknown> };

  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };

  export function sendNotification(
    subscription: PushSubscription,
    payload?: string | Buffer | null,
    options?: { vapidDetails?: VapidDetails; TTL?: number; timeout?: number },
  ): Promise<SendResult>;

  export class WebPushError extends Error {
    constructor(
      message: string,
      statusCode: number,
      headers: Record<string, unknown>,
      body: string,
      endpoint: string,
    );
    statusCode: number;
    headers: Record<string, unknown>;
    body: string;
    endpoint: string;
  }
}
