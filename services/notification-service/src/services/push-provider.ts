import { Logger } from '@nestjs/common';

/** The DI token behind the PUSH_PROVIDER env switch. */
export const PUSH_PROVIDER = Symbol('PUSH_PROVIDER');

/**
 * Faz 5.5 (#229): what a notification push needs — what it says and where it deep-links
 * (the notification id, so the app opens the right screen).
 */
export interface PushMessage {
  to: string;
  title: string;
  body: string;
  /** The app routes on this (`expo-router`); the notification's own id. */
  data: Record<string, string>;
}

/** The verdict for one sent push. */
export type PushResult = { delivered: true } | { delivered: false; reason: 'device_not_registered' | 'error' };

/** A push channel: Expo's push service in production, a logger in dev/test. */
export interface PushProvider {
  readonly name: string;
  send(message: PushMessage): Promise<PushResult>;
}

/**
 * The dev/test stand-in (#223 PaymentProvider pattern): no network, no credentials — it logs
 * what would be pushed, so the pipeline is exercisable end to end before the Expo project
 * exists (EAS credentials) on the Turkey stack.
 */
export class SimulatorPushProvider implements PushProvider {
  readonly name = 'simulator';
  private readonly logger = new Logger(SimulatorPushProvider.name);

  async send(message: PushMessage): Promise<PushResult> {
    this.logger.log(`[push] ${message.title} → ${message.to.slice(0, 24)}…: ${message.body}`);
    return { delivered: true };
  }
}

/**
 * Expo's push service (https://exp.host/--/api/v2/push/send). One POST per push — the batch
 * endpoint saves round trips only past thousands of devices, which a marketplace restaurant's
 * owner devices are not. `DeviceNotRegistered` (an uninstalled app) comes back per-message and
 * is returned so the caller can drop the token; everything else fails that message only.
 */
export class ExpoPushProvider implements PushProvider {
  readonly name = 'expo';

  constructor(
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly endpoint = 'https://exp.host/--/api/v2/push/send',
  ) {}

  async send(message: PushMessage): Promise<PushResult> {
    let response: Response;
    try {
      response = await this.fetchImpl(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Expo's schema: to / title / body / data; `sound: default` or the device may stay silent.
        body: JSON.stringify({ ...message, sound: 'default' }),
      });
    } catch {
      return { delivered: false, reason: 'error' };
    }
    if (!response.ok) return { delivered: false, reason: 'error' };
    const body = (await response.json().catch(() => null)) as { data?: { status?: string; message?: string }[] | null } | null;
    // Expo answers 200 with a per-message status; anything but "ok" is a per-token verdict.
    const status = body?.data?.[0]?.status;
    if (status === 'ok') return { delivered: true };
    if (status === 'DeviceNotRegistered') return { delivered: false, reason: 'device_not_registered' };
    return { delivered: false, reason: 'error' };
  }
}
