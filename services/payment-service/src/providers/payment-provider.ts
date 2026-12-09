/**
 * #223 (PaymentProvider portu, Faz 2 / ADR-003): the seam between the payment state machine and
 * whoever actually moves money. The service owns ids, claims, statuses and side effects; the
 * provider only charges and refunds, idempotently, by the platform's ids.
 *
 * Contract every implementation must hold:
 * - `charge` is idempotent by `paymentId`: a retried or taken-over claim must never charge twice.
 *   A provider that cannot look the charge up reports the known outcome instead of charging again.
 * - `refund` is idempotent by `paymentId` (whole-payment refunds only, #56).
 * - A network failure is thrown (the payment stays PROCESSING and is retried or taken over, #18);
 *   a decisive refusal is a result, never a throw.
 * - The simulator honors `simulatedOutcome` only because test stacks set it; production providers
 *   ignore the field entirely (#201).
 */

export interface ChargeRequest {
  /** The platform payment id: the provider's idempotency key and (for iyzipico) the basket id. */
  paymentId: string;
  orderId: string;
  customerId: string;
  /** TRY amount with two decimals, e.g. "50.98". */
  amount: string;
  currency: 'TRY';
  /**
   * Test hook (#201): forces the simulated outcome. PaymentsService only sets it after
   * PAYMENT_TEST_HOOKS accepted the request; real providers must not read it.
   */
  simulatedOutcome?: 'succeed' | 'fail';
  /**
   * Direct card payment only: the customer's card, PCI-scope data the platform deliberately does
   * not store. The default customer flow is initialize3ds: the card is entered on the bank page.
   */
  paymentCard?: CardDetails;
  /** The buyer as iyzipico requires it; composed by the service from the platform's profiles. */
  buyer?: BuyerDetails;
  billingAddress?: AddressDetails;
  shippingAddress?: AddressDetails;
  /** The order's items; for a marketplace, each carries the restaurant's sub-merchant key. */
  basketItems?: BasketItem[];
}

export interface CardDetails {
  cardHolderName: string;
  cardNumber: string;
  expireMonth: string;
  expireYear: string;
  cvc: string;
  registerCard?: 0 | 1;
}

export interface BuyerDetails {
  id: string;
  name: string;
  surname: string;
  /** TCKN for individuals; iyzico requires 11 digits ("11111111111" is the documented sandbox value). */
  identityNumber: string;
  email: string;
  /** Turkish mobile in E.164, e.g. +905321234567. */
  gsmNumber: string;
  registrationAddress: string;
  city: string;
  country: string;
  ip?: string;
}

export interface AddressDetails {
  address: string;
  contactName: string;
  city: string;
  country: string;
  zipCode?: string;
}

export interface BasketItem {
  id: string;
  name: string;
  category1: string;
  itemType: 'PHYSICAL' | 'VIRTUAL';
  price: string;
  /** Marketplace settlement: the restaurant's iyzico sub-merchant key and its share. */
  subMerchantKey?: string;
  subMerchantPrice?: string;
}

export interface ChargeResult {
  succeeded: boolean;
  /** The provider's own payment id, stored for reconciliation. */
  providerPaymentId?: string;
  /** A refusal reason for the customer, when the charge did not succeed. */
  refusalReason?: string;
  /** Faz 2.3: reconciliation data of the charge (e.g. iyzipico `itemTransactions`, for item refunds). */
  providerData?: Record<string, unknown>;
}

/** Faz 2.4 (ADR-003): what a restaurant needs to become the marketplace's payee. */
export interface SubMerchantOnboardingRequest {
  /**
   * The platform restaurant id — iyzipico's `subMerchantExternalId`, our idempotency link: the same
   * restaurant is registered once; a re-submit with a `subMerchantKey` updates that registration.
   */
  restaurantId: string;
  /** The company title; iyzipico requires it for the company sub-merchant types. */
  legalName: string;
  /** Contact email (the owner's) and Turkish mobile in E.164. */
  email: string;
  gsmNumber: string;
  /** Normalized Turkish IBAN (26 chars, no spaces). */
  iban: string;
  /** The restaurant's VKN. */
  taxNumber: string;
  /** Vergi dairesi; required for company sub-merchants. */
  taxOffice: string;
  address: string;
  city: string;
  contactName: string;
  /** Present when re-submitting: the provider updates (PUT) the existing registration. */
  subMerchantKey?: string;
}

export interface SubMerchantOnboardingResult {
  succeeded: boolean;
  /** The marketplace payee id, stored on the restaurant's payout profile. */
  subMerchantKey?: string;
  refusalReason?: string;
}

/** The customer-facing start of the mandatory (Türkiye) 3D Secure flow. */
export interface ThreeDsInitializeRequest {
  paymentId: string;
  orderId: string;
  amount: string;
  currency: 'TRY';
  /** Where the customer's bank page returns; must be a public payment-service route. */
  callbackUrl: string;
  buyer: BuyerDetails;
  billingAddress: AddressDetails;
  shippingAddress: AddressDetails;
  basketItems: BasketItem[];
}

export interface ThreeDsInitializeResult {
  succeeded: boolean;
  providerPaymentId?: string;
  /** The bank's verification screen (base64 HTML) to render for the customer. */
  threeDSHtmlContent?: string;
  refusalReason?: string;
}

/** Completing the charge after the bank page returned (the callback's providerPaymentId). */
export interface ThreeDsCompletionRequest {
  paymentId: string;
  providerPaymentId: string;
}

/** What the provider needs to refund: whole payments only (#56). */
export interface RefundRequest {
  /** The platform payment id: the provider's idempotency key. */
  paymentId: string;
  orderId: string;
  /** TRY amount with two decimals. */
  amount: string;
  currency: 'TRY';
  reason: string;
  /** The caller's IP, forwarded as iyzipico's refund audit field. */
  ip?: string;
  /** Per-item refunds (the recommended form): the charge response's item transactions. */
  transactions?: { paymentTransactionId: string; price: string }[];
}

export interface RefundResult {
  succeeded: boolean;
  providerRefundId?: string;
  refusalReason?: string;
}

/** A webhook's verifiable fields (the Direct form; docs.iyzico.com/en/advanced/webhook). */
export interface WebhookPayload {
  iyziEventType: string;
  paymentId: string;
  paymentConversationId: string;
  status: string;
}

export interface PaymentProvider {
  readonly name: 'simulator' | 'iyzico';
  /**
   * Faz 2.4: registers (or, with `subMerchantKey`, updates) a restaurant as the marketplace's
   * sub-merchant so its basket items can carry settlement. A decisive PSP refusal is a result,
   * never a throw — the caller records it with the reason and can re-submit.
   */
  onboardSubMerchant(request: SubMerchantOnboardingRequest): Promise<SubMerchantOnboardingResult>;
  charge(request: ChargeRequest): Promise<ChargeResult>;
  /** The default customer flow in Türkiye: 3DS is mandatory (ADR-003). */
  initialize3ds(request: ThreeDsInitializeRequest): Promise<ThreeDsInitializeResult>;
  complete3ds(request: ThreeDsCompletionRequest): Promise<ChargeResult>;
  refund(request: RefundRequest): Promise<RefundResult>;
  verifyWebhook(payload: WebhookPayload, signature: string | undefined): boolean;
}

/** The Nest injection token for the selected PaymentProvider. */
export const PAYMENT_PROVIDER = 'PAYMENT_PROVIDER';
