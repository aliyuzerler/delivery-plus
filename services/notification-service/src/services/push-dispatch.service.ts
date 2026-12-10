import { Injectable, Logger } from '@nestjs/common';
import { DeviceTokensRepository } from '../repositories/device-tokens.repository';
import { PushProvider } from './push-provider';

/**
 * Faz 5.5 (#229): sends a stored notification to the user's registered devices. Fire-and-forget
 * from the caller's view — the in-app notification is already the record; a push is best-effort
 * delivery, so a provider outage delays nothing else. A `DeviceNotRegistered` verdict (the app
 * was uninstalled) drops the token lazily; the next registration brings it back.
 */
@Injectable()
export class PushDispatchService {
  private readonly logger = new Logger(PushDispatchService.name);

  constructor(
    private readonly tokens: DeviceTokensRepository,
    private readonly provider: PushProvider,
  ) {}

  /** Pushes one notification to every device of the user; one dead device never blocks the rest. */
  async dispatch(notification: { id: string; userId: string; title: string; message: string }): Promise<number> {
    const devices = await this.tokens.findByUserId(notification.userId);
    if (devices.length === 0) return 0;
    let delivered = 0;
    for (const device of devices) {
      const result = await this.provider.send({
        to: device.token,
        title: notification.title,
        body: notification.message,
        data: { notificationId: notification.id },
      });
      if (result.delivered) {
        delivered += 1;
        continue;
      }
      if (result.reason === 'device_not_registered') {
        await this.tokens.deleteByTokenOnly(device.token);
        this.logger.log(`Dropped dead device token ${device.token.slice(0, 24)}… of user ${notification.userId}`);
      } else {
        // One device failing to receive is exactly that: the in-app notification still exists.
        this.logger.warn(`Push to ${device.token.slice(0, 24)}… of user ${notification.userId} failed; notification ${notification.id} stays in-app`);
      }
    }
    return delivered;
  }
}
