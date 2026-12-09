import { loadSimulatorConfig } from './app-config';

describe('payment simulator configuration (#201)', () => {
  describe('production (Faz 2: the real provider is the default)', () => {
    it('defaults to iyzipico and demands its credentials', () => {
      expect(() => loadSimulatorConfig('production', {})).toThrow(/IYZICO_API_KEY/);
      expect(loadSimulatorConfig('production', { IYZICO_API_KEY: 'key', IYZICO_SECRET_KEY: 'secret' })).toMatchObject({
        paymentProvider: 'iyzico',
        paymentTestHooks: false,
        simulatorInProduction: false,
      });
    });

    it('refuses the live base URL outside production, and anything but the live one in production', () => {
      expect(() =>
        loadSimulatorConfig('test', { PAYMENT_PROVIDER: 'iyzico', IYZICO_API_KEY: 'key', IYZICO_SECRET_KEY: 'secret', IYZICO_BASE_URL: 'https://api.iyzipay.com' }),
      ).toThrow(/sandbox/);
      expect(() =>
        loadSimulatorConfig('production', { IYZICO_API_KEY: 'key', IYZICO_SECRET_KEY: 'secret', IYZICO_BASE_URL: 'https://sandbox-api.iyzipay.com' }),
      ).toThrow(/api.iyzipay.com/);
    });

    it('refuses to start with the simulator unless the closed-demo override is set', () => {
      expect(() => loadSimulatorConfig('production', { PAYMENT_PROVIDER: 'simulator' })).toThrow(/moves no money/);
      expect(() => loadSimulatorConfig('production', { PAYMENT_PROVIDER: 'simulator', PAYMENT_SIMULATOR_IN_PRODUCTION: 'false' })).toThrow(/moves no money/);
    });

    it('starts with the explicit override, flagged so startup warns loudly', () => {
      expect(loadSimulatorConfig('production', { PAYMENT_PROVIDER: 'simulator', PAYMENT_SIMULATOR_IN_PRODUCTION: 'true' })).toEqual({
        paymentProvider: 'simulator',
        iyzicoBaseUrl: 'https://api.iyzipay.com',
        paymentSuccessRate: 1,
        paymentTestHooks: false,
        simulatorInProduction: true,
      });
    });

    it('never accepts the test hooks, even with the override', () => {
      expect(() =>
        loadSimulatorConfig('production', { PAYMENT_PROVIDER: 'simulator', PAYMENT_SIMULATOR_IN_PRODUCTION: 'true', PAYMENT_TEST_HOOKS: 'true' }),
      ).toThrow(/cannot run in production/);
    });
  });

  describe('test hooks and random declines', () => {
    it('defaults to the simulator, hooks off and every payment succeeding', () => {
      expect(loadSimulatorConfig('development', {})).toEqual({
        paymentProvider: 'simulator',
        iyzicoBaseUrl: 'https://sandbox-api.iyzipay.com',
        paymentSuccessRate: 1,
        paymentTestHooks: false,
        simulatorInProduction: false,
      });
    });

    it('accepts an explicitly configured iyzipico provider in non-production (sandbox)', () => {
      expect(
        loadSimulatorConfig('test', { PAYMENT_PROVIDER: 'iyzico', IYZICO_API_KEY: 'key', IYZICO_SECRET_KEY: 'secret' }),
      ).toMatchObject({ paymentProvider: 'iyzico', iyzicoBaseUrl: 'https://sandbox-api.iyzipay.com' });
    });

    it('rejects an unknown provider name', () => {
      expect(() => loadSimulatorConfig('development', { PAYMENT_PROVIDER: 'stripe' })).toThrow(/must be "simulator" or "iyzico"/);
    });

    it('turns the hooks on only for the exact value true', () => {
      expect(loadSimulatorConfig('test', { PAYMENT_TEST_HOOKS: 'true' }).paymentTestHooks).toBe(true);
      expect(loadSimulatorConfig('test', { PAYMENT_TEST_HOOKS: '1' }).paymentTestHooks).toBe(false);
      expect(loadSimulatorConfig('test', { PAYMENT_TEST_HOOKS: 'yes' }).paymentTestHooks).toBe(false);
    });

    it('refuses a success rate below 1 without the hooks (no random declines outside tests)', () => {
      expect(() => loadSimulatorConfig('development', { PAYMENT_SUCCESS_RATE: '0.9' })).toThrow(/test setting/);
      expect(loadSimulatorConfig('development', { PAYMENT_SUCCESS_RATE: '1' }).paymentSuccessRate).toBe(1);
    });

    it('allows a lower success rate on a test stack', () => {
      expect(loadSimulatorConfig('test', { PAYMENT_TEST_HOOKS: 'true', PAYMENT_SUCCESS_RATE: '0.9' }).paymentSuccessRate).toBe(0.9);
    });

    it.each(['abc', '-0.1', '1.5'])('rejects an invalid success rate %s', (rate) => {
      expect(() => loadSimulatorConfig('test', { PAYMENT_TEST_HOOKS: 'true', PAYMENT_SUCCESS_RATE: rate })).toThrow(/from 0 to 1/);
    });
  });
});
