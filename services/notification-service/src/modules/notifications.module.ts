import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Notification } from '../entities/notification.entity';
import { DeviceToken } from '../entities/device-token.entity';
import { NotificationsRepository } from '../repositories/notifications.repository';
import { DeviceTokensRepository } from '../repositories/device-tokens.repository';
import { NotificationsService } from '../services/notifications.service';
import { NotificationsController } from '../controllers/notifications.controller';
import { PushDispatchService } from '../services/push-dispatch.service';
import { RestaurantOwnerClient } from '../services/restaurant-owner.client';
import { ConfigModule } from '../config/config.module';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { ExpoPushProvider, PUSH_PROVIDER, SimulatorPushProvider } from '../services/push-provider';

/**
 * Faz 5.5 (#229): the push provider is a single token switch — the simulator (log-only) until
 * the Expo project's credentials exist, Expo's push service in production. Same call shape
 * either way, like the payment provider (#223).
 */
@Module({
  imports: [TypeOrmModule.forFeature([Notification, DeviceToken]), ConfigModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsRepository,
    DeviceTokensRepository,
    RestaurantOwnerClient,
    {
      provide: PUSH_PROVIDER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        config.pushProvider === 'expo' ? new ExpoPushProvider() : new SimulatorPushProvider(),
    },
    PushDispatchService,
    NotificationsService,
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
