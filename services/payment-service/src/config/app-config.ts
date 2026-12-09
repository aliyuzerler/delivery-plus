import { loadSystemJwtSecret } from '@food-delivery/shared';
export const APP_CONFIG = Symbol('APP_CONFIG');

export interface AppConfig {
  serviceName: string;
  port: number;
  nodeEnv: string;
  databaseUrl: string;
  jwtSecret: string;
  /** #202: signs/verifies service-to-service SYSTEM tokens; required in production (see loadSystemJwtSecret). */
  systemJwtSecret: string;
  orderServiceUrl: string;
  /** Faz 3.3 (#220): the finance views read the courier payouts from delivery-service. */
  deliveryServiceUrl: string;
  /** Faz 2.3: user-service, for the buyer record a PSP charge needs. */
  userServiceUrl: string;
  /** Faz 2.4: restaurant-service, for the restaurant's sub-merchant settlement. */
  restaurantServiceUrl: string;
  /**
   * Faz 2.4: the platform's marketplace commission, as a fraction of each order's payment
   * (0.10 = 10%). The restaurant's sub-merchant price is the payment minus this; a deployment
   * decision, documented in production.md.
   */
  commissionRate: number;
  /**
   * Faz 2.3: the externally reachable base of this service's routes, as the customer's browser
   * sees it (gateway prefix included), used to build 3DS callback URLs. Required for iyzipico.
   */
  paymentPublicBaseUrl: string;
  /**
   * Faz 2 / ADR-003 (#223): the provider that moves money. 'simulator' only in test/dev (or a
   * closed demo with PAYMENT_SIMULATOR_IN_PRODUCTION=true); production defaults to 'iyzico'.
   */
  paymentProvider: 'simulator' | 'iyzico';
  /** iyzipico (iyzico) REST credentials; required when the provider is 'iyzico'. */
  iyzicoApiKey?: string;
  iyzicoSecretKey?: string;
  iyzicoBaseUrl: string;
  /** Share of simulated payments that succeed. Always 1 unless test hooks are on (#201). */
  paymentSuccessRate: number;
  /** #201: accept the `simulateFailure` test hook on POST /payments/:id/process. Test stacks only. */
  paymentTestHooks: boolean;
  /** #201: production is running the simulated provider on purpose (closed demo); startup warns loudly. */
  simulatorInProduction: boolean;
  /** How often owed payment side effects (events, order updates) are finished; 0 turns the sweep off (#56). */
  sideEffectsSweepMs: number;
  /** #18: how long a PROCESSING claim protects itself; after that a retry may take it over. */
  processingTimeoutMs: number;
  /** #18: after this long in PROCESSING the sweep settles the payment as not charged (simulated gateway). */
  processingAbandonMs: number;
}

const isTrue = (value: string | undefined): boolean => (value ?? '').trim().toLowerCase() === 'true';

/**
 * #201 + Faz 2 (#223): the simulator is one selectable provider now. Production defaults to a
 * real one (iyzipico, ADR-003) and only starts with the simulator when that is an explicit
 * closed-demo decision (PAYMENT_SIMULATOR_IN_PRODUCTION=true). The `simulateFailure` hook and
 * random declines (PAYMENT_SUCCESS_RATE < 1) still need PAYMENT_TEST_HOOKS=true, which only the
 * test and E2E Compose stacks set, and never production.
 */
export function loadSimulatorConfig(
  nodeEnv: string,
  env: NodeJS.ProcessEnv = process.env,
): Pick<AppConfig, 'paymentProvider' | 'iyzicoApiKey' | 'iyzicoSecretKey' | 'iyzicoBaseUrl' | 'paymentSuccessRate' | 'paymentTestHooks' | 'simulatorInProduction'> {
  const paymentTestHooks = isTrue(env.PAYMENT_TEST_HOOKS);
  const simulatorAllowed = isTrue(env.PAYMENT_SIMULATOR_IN_PRODUCTION);

  const rawProvider = env.PAYMENT_PROVIDER?.trim();
  const paymentProvider = (rawProvider as AppConfig['paymentProvider'] | undefined) ?? (nodeEnv === 'production' ? 'iyzico' : 'simulator');
  if (paymentProvider !== 'simulator' && paymentProvider !== 'iyzico') {
    throw new Error(`PAYMENT_PROVIDER must be "simulator" or "iyzico", got "${rawProvider}"`);
  }
  const iyzicoBaseUrl = env.IYZICO_BASE_URL?.trim() || (nodeEnv === 'production' ? 'https://api.iyzipay.com' : 'https://sandbox-api.iyzipay.com');
  if (paymentProvider === 'iyzico') {
    const iyzicoApiKey = env.IYZICO_API_KEY?.trim();
    const iyzicoSecretKey = env.IYZICO_SECRET_KEY?.trim();
    if (!iyzicoApiKey || !iyzicoSecretKey) {
      throw new Error('PAYMENT_PROVIDER=iyzico needs IYZICO_API_KEY and IYZICO_SECRET_KEY');
    }
    if (nodeEnv !== 'production' && iyzicoBaseUrl === 'https://api.iyzipay.com') {
      throw new Error('Refusing the live iyzipico base URL outside production: set IYZICO_BASE_URL to the sandbox');
    }
    if (nodeEnv === 'production' && iyzicoBaseUrl !== 'https://api.iyzipay.com') {
      throw new Error('IYZICO_BASE_URL must be https://api.iyzipay.com in production');
    }
    if (paymentTestHooks) {
      throw new Error('PAYMENT_TEST_HOOKS=true is for isolated test environments and cannot run in production');
    }
    return { paymentProvider, iyzicoApiKey, iyzicoSecretKey, iyzicoBaseUrl, paymentSuccessRate: 1, paymentTestHooks, simulatorInProduction: false };
  }

  if (nodeEnv === 'production') {
    if (paymentTestHooks) {
      throw new Error('PAYMENT_TEST_HOOKS=true is for isolated test environments and cannot run in production');
    }
    if (!simulatorAllowed) {
      throw new Error(
        'PAYMENT_PROVIDER=simulator moves no money and is not allowed in production. ' +
          'Use the real provider (PAYMENT_PROVIDER=iyzico) or set PAYMENT_SIMULATOR_IN_PRODUCTION=true only for a closed demo.',
      );
    }
  }

  const rawRate = env.PAYMENT_SUCCESS_RATE?.trim();
  const paymentSuccessRate = rawRate ? Number(rawRate) : 1;
  if (!Number.isFinite(paymentSuccessRate) || paymentSuccessRate < 0 || paymentSuccessRate > 1) {
    throw new Error(`PAYMENT_SUCCESS_RATE must be a number from 0 to 1, got "${rawRate}"`);
  }
  if (paymentSuccessRate !== 1 && !paymentTestHooks) {
    throw new Error(
      'PAYMENT_SUCCESS_RATE below 1 declines payments at random, which is a test setting: ' +
        'leave it unset, or set PAYMENT_TEST_HOOKS=true on a test stack',
    );
  }

  return {
    paymentProvider,
    iyzicoBaseUrl,
    paymentSuccessRate,
    paymentTestHooks,
    simulatorInProduction: nodeEnv === 'production' && simulatorAllowed,
  };
}

/** PAYMENT_COMMISSION_RATE: a fraction in [0, 1); the default matches the marketplace plan (10%). */
function parseCommissionRate(raw: string | undefined): number {
  const rate = raw === undefined ? 0.1 : Number(raw);
  if (!Number.isFinite(rate) || rate < 0 || rate >= 1) {
    throw new Error('PAYMENT_COMMISSION_RATE must be a fraction in [0, 1), e.g. 0.10 for 10%');
  }
  return rate;
}

export function loadConfig(): AppConfig {
  const required = ['DATABASE_URL', 'JWT_SECRET'];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  const nodeEnv = process.env.NODE_ENV || 'development';
  return {
    serviceName: process.env.SERVICE_NAME || 'payment-service',
    port: parseInt(process.env.PORT || '3007', 10),
    nodeEnv,
    databaseUrl: process.env.DATABASE_URL as string,
    jwtSecret: process.env.JWT_SECRET as string,
    systemJwtSecret: loadSystemJwtSecret(process.env.NODE_ENV || 'development'),
    orderServiceUrl: process.env.ORDER_SERVICE_URL || 'http://localhost:3006',
    deliveryServiceUrl: process.env.DELIVERY_SERVICE_URL || 'http://localhost:3008',
    userServiceUrl: process.env.USER_SERVICE_URL || 'http://localhost:3002',
    restaurantServiceUrl: process.env.RESTAURANT_SERVICE_URL || 'http://localhost:3003',
    commissionRate: parseCommissionRate(process.env.PAYMENT_COMMISSION_RATE),
    paymentPublicBaseUrl: (process.env.PAYMENT_PUBLIC_BASE_URL || 'http://localhost:3000/api').replace(/\/$/, ''),
    ...loadSimulatorConfig(nodeEnv),
    sideEffectsSweepMs: parseInt(process.env.PAYMENT_SIDE_EFFECTS_SWEEP_MS || '30000', 10),
    processingTimeoutMs: parseInt(process.env.PAYMENT_PROCESSING_TIMEOUT_MS || '60000', 10),
    processingAbandonMs: parseInt(process.env.PAYMENT_PROCESSING_ABANDON_MS || '900000', 10),
  };
}
