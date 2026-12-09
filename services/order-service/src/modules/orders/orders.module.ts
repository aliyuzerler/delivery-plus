import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from '../../entities/order.entity';
import { OrderItem } from '../../entities/order-item.entity';
import { OrderStatusHistory } from '../../entities/order-status-history.entity';
import { OrdersRepository } from '../../repositories/orders.repository';
import { OrderStatusHistoryRepository } from '../../repositories/order-status-history.repository';
import { OrdersService } from '../../services/orders.service';
import { AdminOrderSupportService } from '../../services/admin-order-support.service';
import { OrdersController } from '../../controllers/orders.controller';
import { InternalOrdersController } from '../../controllers/internal-orders.controller';
import { AdminOrdersController } from '../../controllers/admin-orders.controller';
import { AdminOrderActionsController } from '../../controllers/admin-order-actions.controller';
import { CartServiceClient } from '../../common/cart-service.client';
import { RestaurantServiceClient } from '../../common/restaurant-service.client';
import { UserServiceClient } from '../../common/user-service.client';
import { OutboxRelayService } from '../../common/outbox-relay.service';
import { SystemTokenService } from '../../common/system-token.service';
import { DeliveryServiceClient } from '../../common/delivery-service.client';
import { APP_CONFIG, AppConfig } from '../../config/app-config';
import { RolesGuard } from '@food-delivery/shared';

@Module({
  imports: [
    TypeOrmModule.forFeature([Order, OrderItem, OrderStatusHistory]),
    JwtModule.registerAsync({
      useFactory: (config: AppConfig) => ({ secret: config.jwtSecret }),
      inject: [APP_CONFIG],
    }),
  ],
  controllers: [OrdersController, AdminOrdersController, AdminOrderActionsController, InternalOrdersController],
  providers: [
    OrdersService,
    OrdersRepository,
    OutboxRelayService,
    CartServiceClient,
    RestaurantServiceClient,
    UserServiceClient,
    RolesGuard,
    SystemTokenService,
    DeliveryServiceClient,
    OrderStatusHistoryRepository,
    AdminOrderSupportService,
  ],
})
export class OrdersModule {}
