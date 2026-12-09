import { createHmac, randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../config/app-config';
import {
  ChargeRequest,
  ChargeResult,
  PaymentProvider,
  RefundRequest,
  RefundResult,
  SubMerchantOnboardingRequest,
  SubMerchantOnboardingResult,
  ThreeDsInitializeRequest,
  ThreeDsInitializeResult,
  ThreeDsCompletionRequest,
  WebhookPayload,
} from './payment-provider';

/** iyzipay responses are `status: 'success' | 'failure'` plus error fields on failure. */
interface IyzipayResponse {
  status?: 'success' | 'failure';
  paymentId?: string;
  threeDSHtmlContent?: string;
  subMerchantKey?: string;
  errorCode?: string;
  errorMessage?: string;
  [key: string]: unknown;
}

/**
 * The real provider (ADR-003: iyzipico/iyzico REST, IYZWSv2 authentication). Every request is
 * signed `HMAC-SHA256(secretKey, randomKey + uriPath + body)` as hex, sent as
 * `Authorization: IYZWSv2 base64("apiKey:<key>&randomKey:<rnd>&signature:<hex>")` with the random
 * key repeated in the `x-iyzi-rnd` header (docs.iyzico.com, HMACSHA256 Auth).
 *
 * Endpoints (docs.iyzico.com API reference): direct marketplace charge `POST /payment/auth`,
 * 3D Secure `POST /payment/3dsecure/initialize` (+ `POST /payment/3dsecure/auth` to complete),
 * refunds `POST /payment/refund` (item based) or `POST /v2/payment/refund` (payment based),
 * webhooks verified via `X-IYZ-SIGNATURE-V3`.
 */
@Injectable()
export class IyzipicoProvider implements PaymentProvider {
  readonly name = 'iyzico' as const;
  private readonly logger = new Logger(IyzipicoProvider.name);

  private readonly apiKey: string;
  private readonly secretKey: string;
  private readonly baseUrl: string;

  constructor(config: Pick<AppConfig, 'iyzicoApiKey' | 'iyzicoSecretKey' | 'iyzicoBaseUrl'>) {
    if (!config.iyzicoApiKey || !config.iyzicoSecretKey) {
      throw new Error('IyzipicoProvider needs iyzicoApiKey and iyzicoSecretKey (app-config already validates this)');
    }
    this.apiKey = config.iyzicoApiKey;
    this.secretKey = config.iyzicoSecretKey;
    this.baseUrl = config.iyzicoBaseUrl.replace(/\/$/, '');
  }

  /** `IYZWSv2 base64(apiKey:<key>&randomKey:<rnd>&signature:<hex hmac(secret, rnd+path+body)>)`. */
  authorizationHeader(path: string, body: string, randomKey: string = randomUUID()): { header: string; randomKey: string } {
    const signature = createHmac('sha256', this.secretKey).update(randomKey + path + body).digest('hex');
    const token = Buffer.from(`apiKey:${this.apiKey}&randomKey:${randomKey}&signature:${signature}`, 'utf8').toString('base64');
    return { header: `IYZWSv2 ${token}`, randomKey };
  }

  /**
   * The webhook signature (docs.iyzico.com/en/advanced/webhook): `X-IYZ-SIGNATURE-V3` is
   * HMAC-SHA256 with the secret as the KEY over the message that starts with the secret:
   * `secret + iyziEventType + paymentId + paymentConversationId + status`, compared as hex.
   */
  verifyWebhook(payload: WebhookPayload, signature: string | undefined): boolean {
    if (!signature) return false;
    const message =
      this.secretKey + payload.iyziEventType + payload.paymentId + payload.paymentConversationId + payload.status;
    const expected = createHmac('sha256', this.secretKey).update(message).digest('hex');
    return expected === signature.trim().toLowerCase();
  }

  /**
   * Faz 2.4: registers a restaurant as the marketplace's sub-merchant
   * (`POST /onboarding/submerchant`; docs.iyzico.com marketplace). The platform's restaurant id is
   * `subMerchantExternalId`, so a re-submit that already holds a `subMerchantKey` updates the same
   * registration (`PUT /onboarding/submerchant` — the update form sends no `subMerchantType`).
   *
   * Restaurants on this platform registered with a VKN, i.e. the LIMITED_OR_JOINT_STOCK_COMPANY
   * form: `legalCompanyTitle`, `taxNumber` and `taxOffice` are required; PERSONAL sole-proprietor
   * onboarding (TCKN + contact surname) is a future addition when such restaurants exist.
   * A decisive refusal (e.g. IBAN/title mismatch) is a result, never a throw.
   */
  async onboardSubMerchant(request: SubMerchantOnboardingRequest): Promise<SubMerchantOnboardingResult> {
    const shared = {
      locale: 'tr' as const,
      conversationId: request.restaurantId,
      subMerchantExternalId: request.restaurantId,
      name: request.legalName,
      email: request.email,
      gsmNumber: request.gsmNumber,
      iban: request.iban,
      address: request.address,
      city: request.city,
      country: 'Türkiye',
      contactName: request.contactName,
      taxNumber: request.taxNumber,
      taxOffice: request.taxOffice,
      legalCompanyTitle: request.legalName,
    };
    // Update form: PUT with the existing key, without subMerchantType (docs).
    if (request.subMerchantKey) {
      const body = JSON.stringify({ ...shared, subMerchantKey: request.subMerchantKey });
      const response = await this.put('/onboarding/submerchant', body);
      if (response.status === 'success') return { succeeded: true, subMerchantKey: request.subMerchantKey };
      return { succeeded: false, refusalReason: `${response.errorCode ?? 'unknown'}: ${response.errorMessage ?? 'onboarding update failed'}` };
    }
    const body = JSON.stringify({ ...shared, subMerchantType: 'LIMITED_OR_JOINT_STOCK_COMPANY' });
    const response = await this.post('/onboarding/submerchant', body);
    if (response.status === 'success' && response.subMerchantKey) {
      return { succeeded: true, subMerchantKey: String(response.subMerchantKey) };
    }
    return { succeeded: false, refusalReason: `${response.errorCode ?? 'unknown'}: ${response.errorMessage ?? 'onboarding failed'}` };
  }

  /**
   * Direct marketplace charge (`POST /payment/auth`). Needs the buyer's card, so the platform
   * only uses it where card data is held; the default customer flow is `initialize3ds` + the
   * customer's bank page (mandatory 3DS in Türkiye).
   */
  async charge(request: ChargeRequest): Promise<ChargeResult> {
    if (!request.paymentCard) {
      throw new Error('IyzipicoProvider.charge needs paymentCard; use initialize3ds for the customer flow');
    }
    if (!request.buyer || !request.basketItems?.length) {
      throw new Error('IyzipicoProvider.charge needs buyer and basketItems (composed by the service)');
    }
    const body = JSON.stringify({
      locale: 'tr',
      conversationId: request.paymentId,
      basketId: request.orderId,
      currency: request.currency,
      price: request.amount,
      paidPrice: request.amount,
      paymentGroup: 'PRODUCT',
      paymentCard: request.paymentCard,
      buyer: request.buyer,
      billingAddress: request.billingAddress,
      shippingAddress: request.shippingAddress,
      basketItems: request.basketItems,
    });
    const response = await this.post('/payment/auth', body);
    if (response.status === 'success') return { succeeded: true, providerPaymentId: String(response.paymentId) };
    return { succeeded: false, refusalReason: `${response.errorCode ?? 'unknown'}: ${response.errorMessage ?? 'declined'}` };
  }

  /**
   * Starts the mandatory 3D Secure flow (`POST /payment/3dsecure/initialize`): the response's
   * `threeDSHtmlContent` is the bank's verification screen, decoded and rendered for the customer,
   * and `paymentId` completes the flow at `complete3ds` after the callback.
   */
  async initialize3ds(request: ThreeDsInitializeRequest): Promise<ThreeDsInitializeResult> {
    const body = JSON.stringify({
      locale: 'tr',
      conversationId: request.paymentId,
      basketId: request.orderId,
      currency: request.currency,
      price: request.amount,
      paidPrice: request.amount,
      callbackUrl: request.callbackUrl,
      paymentGroup: 'PRODUCT',
      buyer: request.buyer,
      billingAddress: request.billingAddress,
      shippingAddress: request.shippingAddress,
      basketItems: request.basketItems,
    });
    const response = await this.post('/payment/3dsecure/initialize', body);
    if (response.status === 'success' && response.paymentId && response.threeDSHtmlContent) {
      return {
        succeeded: true,
        providerPaymentId: String(response.paymentId),
        threeDSHtmlContent: response.threeDSHtmlContent,
      };
    }
    return { succeeded: false, refusalReason: `${response.errorCode ?? 'unknown'}: ${response.errorMessage ?? 'initialize failed'}` };
  }

  /** Completes the 3DS charge (`POST /payment/3dsecure/auth`) after the customer's bank page. */
  async complete3ds(request: ThreeDsCompletionRequest): Promise<ChargeResult> {
    const body = JSON.stringify({ locale: 'tr', conversationId: request.paymentId, paymentId: request.providerPaymentId });
    const response = await this.post('/payment/3dsecure/auth', body);
    if (response.status === 'success') return { succeeded: true, providerPaymentId: String(response.paymentId ?? request.providerPaymentId) };
    return { succeeded: false, refusalReason: `${response.errorCode ?? 'unknown'}: ${response.errorMessage ?? '3DS auth failed'}` };
  }

  /**
   * Whole-payment refund. Item based when the charge response's item transactions were stored
   * (`POST /payment/refund` per item, the recommended form), otherwise payment based
   * (`POST /v2/payment/refund`). Both are idempotent by the payment id: a repeated refund for an
   * already refunded amount is refused by the PSP, which we treat as success (already refunded).
   */
  async refund(request: RefundRequest): Promise<RefundResult> {
    if (request.transactions?.length) {
      for (const transaction of request.transactions) {
        const body = JSON.stringify({
          locale: 'tr',
          conversationId: request.paymentId,
          paymentTransactionId: transaction.paymentTransactionId,
          price: transaction.price,
          currency: request.currency,
          ip: request.ip,
        });
        const response = await this.post('/payment/refund', body);
        const refused = response.status !== 'success' && !this.alreadyRefunded(response);
        if (refused) {
          return {
            succeeded: false,
            refusalReason: `${response.errorCode ?? 'unknown'}: ${response.errorMessage ?? 'refund failed'}`,
          };
        }
      }
      return { succeeded: true, providerRefundId: request.paymentId };
    }
    const body = JSON.stringify({
      locale: 'tr',
      conversationId: request.paymentId,
      paymentId: request.paymentId,
      amount: request.amount,
      currency: request.currency,
    });
    const response = await this.post('/v2/payment/refund', body);
    if (response.status === 'success' || this.alreadyRefunded(response)) {
      return { succeeded: true, providerRefundId: request.paymentId };
    }
    return { succeeded: false, refusalReason: `${response.errorCode ?? 'unknown'}: ${response.errorMessage ?? 'refund failed'}` };
  }

  /** The PSP answering "already refunded" for an idempotent retry is a success, not a refusal. */
  private alreadyRefunded(response: IyzipayResponse): boolean {
    return (
      typeof response.errorMessage === 'string' &&
      (/already refund/i.test(response.errorMessage) || /zaten iade/i.test(response.errorMessage))
    );
  }

  private async put(path: string, body: string): Promise<IyzipayResponse> {
    const { header, randomKey } = this.authorizationHeader(path, body);
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'PUT',
      headers: {
        Authorization: header,
        'Content-Type': 'application/json',
        'x-iyzi-rnd': randomKey,
      },
      body,
    });
    if (!response.ok) throw new Error(`iyzipico ${path} answered HTTP ${response.status}`);
    return (await response.json()) as IyzipayResponse;
  }

  private async post(path: string, body: string): Promise<IyzipayResponse> {
    const { header, randomKey } = this.authorizationHeader(path, body);
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        Authorization: header,
        'Content-Type': 'application/json',
        'x-iyzi-rnd': randomKey,
      },
      body,
    });
    if (!response.ok) {
      // A transport-level failure throws: the payment stays PROCESSING and is retried (#18).
      throw new Error(`iyzipico ${path} answered HTTP ${response.status}`);
    }
    return (await response.json()) as IyzipayResponse;
  }
}
