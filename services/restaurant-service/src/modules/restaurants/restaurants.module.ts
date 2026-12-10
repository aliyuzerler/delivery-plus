import { AdminRestaurantActionsController } from '../../controllers/admin-restaurant-actions.controller';
import { AdminRestaurantActionsService } from '../../services/admin-restaurant-actions.service';
import { AdminRestaurantsController } from '../../controllers/admin-restaurants.controller';
import { InternalRestaurantsController } from '../../controllers/internal-restaurants.controller';
import { AdminRestaurantsService } from '../../services/admin-restaurants.service';
import { StaffLookupsClient } from '../../common/staff-lookups.client';
import { SystemTokenService } from '../../common/system-token.service';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Restaurant } from '../../entities/restaurant.entity';
import { RestaurantReview } from '../../entities/restaurant-review.entity';
import { RestaurantPayoutProfile } from '../../entities/restaurant-payout-profile.entity';
import { DeliveryZone, RestaurantDeliveryZone } from '../../entities/delivery-zone.entity';
import { RestaurantWorkingHours } from '../../entities/restaurant-working-hours.entity';
import { RestaurantsRepository } from '../../repositories/restaurants.repository';
import { PayoutProfilesRepository } from '../../repositories/payout-profiles.repository';
import { ZonesRepository } from '../../repositories/zones.repository';
import { WorkingHoursRepository } from '../../repositories/working-hours.repository';
import { AdminZonesService } from '../../services/admin-zones.service';
import { AdminZonesController, AdminRestaurantZonesController } from '../../controllers/admin-zones.controller';
import { RestaurantsService } from '../../services/restaurants.service';
import { PayoutProfilesService } from '../../services/payout-profiles.service';
import { RestaurantsController } from '../../controllers/restaurants.controller';
import { PayoutProfilesController } from '../../controllers/payout-profiles.controller';
import { APP_CONFIG, AppConfig } from '../../config/app-config';
import { S3StorageService } from '@food-delivery/shared';
import { InternalAuthGuard } from '../../guards/internal-auth.guard';
import { MenuServiceClient } from '../../common/menu-service.client';
import { PaymentOnboardingClient } from '../../common/payment-onboarding.client';

@Module({
  imports: [
    TypeOrmModule.forFeature([Restaurant, RestaurantReview, RestaurantPayoutProfile, DeliveryZone, RestaurantDeliveryZone, RestaurantWorkingHours]),
    JwtModule.registerAsync({
      useFactory: (config: AppConfig) => ({ secret: config.jwtSecret }),
      inject: [APP_CONFIG],
    }),
  ],
  controllers: [RestaurantsController, PayoutProfilesController, AdminRestaurantsController, AdminRestaurantActionsController, InternalRestaurantsController, AdminZonesController, AdminRestaurantZonesController],
  providers: [
    RestaurantsService,
    RestaurantsRepository,
    S3StorageService,
    InternalAuthGuard,
    MenuServiceClient,
    AdminRestaurantsService,
    AdminRestaurantActionsService,
    StaffLookupsClient,
    SystemTokenService,
    PayoutProfilesRepository,
    PayoutProfilesService,
    ZonesRepository,
    WorkingHoursRepository,
    AdminZonesService,
    ZonesRepository,
    WorkingHoursRepository,
    AdminZonesService,
    PaymentOnboardingClient,
  ],
})
export class RestaurantsModule {}
