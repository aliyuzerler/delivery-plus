import { Injectable, Logger } from '@nestjs/common';
import {
  ChargeRequest,
  ChargeResult,
  PaymentProvider,
  RefundRequest,
  RefundResult,
  SubMerchantOnboardingRequest,
  SubMerchantOnboardingResult,
  ThreeDsCompletionRequest,
  ThreeDsInitializeRequest,
  ThreeDsInitializeResult,
} from './payment-provider';

/**
 * The simulated provider (#201, Faz 2 port): moves no money. Keeps the pre-port behavior —
 * `PAYMENT_SUCCESS_RATE` of payments succeed, the `simulateFailure` hook forces an outcome on
 * test stacks — now behind the PaymentProvider seam. Allowed in test and dev profiles; production
 * selects a real provider or sets PAYMENT_SIMULATOR_IN_PRODUCTION=true and gets the loud warning
 * in app-config (the closed-demo escape hatch upstream documented).
 *
 * The 3D Secure flow collapses to the direct outcome: the simulator has no bank page, so
 * `initialize3ds` reports "content" the client treats as already completed and `complete3ds`
 * settles by the same dice as a direct charge.
 */
@Injectable()
export class SimulatedPaymentProvider implements PaymentProvider {
  readonly name = 'simulator' as const;
  private readonly logger = new Logger(SimulatedPaymentProvider.name);

  constructor(private readonly successRate: number) {}

  /** Faz 2.4: no real PSP in the simulator — the key is stable per restaurant so retries look idempotent. */
  onboardSubMerchant(request: SubMerchantOnboardingRequest): Promise<SubMerchantOnboardingResult> {
    this.logger.log(`Simulated sub-merchant onboarding: restaurant ${request.restaurantId} (${request.legalName})`);
    return Promise.resolve({ succeeded: true, subMerchantKey: `simsub_${request.restaurantId}` });
  }

  charge(request: ChargeRequest): Promise<ChargeResult> {
    const succeeded =
      request.simulatedOutcome === 'fail' ? false : request.simulatedOutcome === 'succeed' ? true : Math.random() < this.successRate;
    if (!succeeded) {
      this.logger.log(`Simulated decline: payment ${request.paymentId} of order ${request.orderId} (TRY ${request.amount})`);
      return Promise.resolve({ succeeded: false, refusalReason: 'Simulated payment decline' });
    }
    return Promise.resolve({ succeeded: true, providerPaymentId: `sim_${request.paymentId}` });
  }

  initialize3ds(request: ThreeDsInitializeRequest): Promise<ThreeDsInitializeResult> {
    return Promise.resolve({
      succeeded: true,
      providerPaymentId: `sim_${request.paymentId}`,
      threeDSHtmlContent: Buffer.from('<html><body>simulated 3DS</body></html>', 'utf8').toString('base64'),
    });
  }

  complete3ds(request: ThreeDsCompletionRequest): Promise<ChargeResult> {
    return this.charge({ paymentId: request.paymentId, orderId: '', customerId: '', amount: '0.00', currency: 'TRY' });
  }

  refund(request: RefundRequest): Promise<RefundResult> {
    this.logger.log(`Simulated refund: payment ${request.paymentId} of order ${request.orderId} (TRY ${request.amount})`);
    return Promise.resolve({ succeeded: true, providerRefundId: `simref_${request.paymentId}` });
  }

  verifyWebhook(): boolean {
    // The simulator has no signature to check; webhook endpoints are a real-provider concern.
    return true;
  }
}
