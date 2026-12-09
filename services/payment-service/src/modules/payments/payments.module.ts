import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Payment } from '../../entities/payment.entity';
import { Refund } from '../../entities/refund.entity';
import { RefundWorkerService } from '../../services/refund-worker.service';
import { PaymentsRepository } from '../../repositories/payments.repository';
import { PaymentsService } from '../../services/payments.service';
import { PaymentsController } from '../../controllers/payments.controller';
import { OrderServiceClient } from '../../common/order-service.client';
import { SystemTokenService } from '../../common/system-token.service';
import { APP_CONFIG, AppConfig } from '../../config/app-config';
import { PAYMENT_PROVIDER, PaymentProvider } from '../../providers/payment-provider';
import { SimulatedPaymentProvider } from '../../providers/simulated.provider';
import { IyzipicoProvider } from '../../providers/iyzipico.provider';

@Module({
  imports: [
    TypeOrmModule.forFeature([Payment, Refund]),
    JwtModule.registerAsync({
      useFactory: (config: AppConfig) => ({ secret: config.jwtSecret }),
      inject: [APP_CONFIG],
    }),
  ],
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    RefundWorkerService,
    PaymentsRepository,
    OrderServiceClient,
    SystemTokenService,
    {
      // Faz 2 (#223): the selected provider behind one port; selection rules live in app-config.
      provide: PAYMENT_PROVIDER,
      useFactory: (config: AppConfig): PaymentProvider => {
        if (config.paymentProvider === 'iyzico') return new IyzipicoProvider(config);
        return new SimulatedPaymentProvider(config.paymentSuccessRate);
      },
      inject: [APP_CONFIG],
    },
  ],
})
export class PaymentsModule {}
