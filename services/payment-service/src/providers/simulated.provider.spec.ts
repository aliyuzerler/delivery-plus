import { SimulatedPaymentProvider } from './simulated.provider';

describe('SimulatedPaymentProvider (Faz 2 portu)', () => {
  it('honors the forced test outcomes exactly (#201)', async () => {
    const provider = new SimulatedPaymentProvider(0);
    const base = { paymentId: 'p-1', orderId: 'o-1', customerId: 'c-1', amount: '50.98', currency: 'TRY' as const };
    await expect(provider.charge({ ...base, simulatedOutcome: 'succeed' })).resolves.toMatchObject({
      succeeded: true,
      providerPaymentId: 'sim_p-1',
    });
    await expect(provider.charge({ ...base, simulatedOutcome: 'fail' })).resolves.toMatchObject({
      succeeded: false,
      refusalReason: 'Simulated payment decline',
    });
  });

  it('follows the configured success rate', async () => {
    const always = new SimulatedPaymentProvider(1);
    const never = new SimulatedPaymentProvider(0);
    const base = { paymentId: 'p-2', orderId: 'o-2', customerId: 'c-2', amount: '1.00', currency: 'TRY' as const };
    for (let i = 0; i < 50; i++) {
      expect((await always.charge(base)).succeeded).toBe(true);
      expect((await never.charge(base)).succeeded).toBe(false);
    }
  });

  it('refunds whole payments, idempotent by payment id (#56)', async () => {
    const provider = new SimulatedPaymentProvider(1);
    const request = { paymentId: 'p-3', orderId: 'o-3', amount: '12.50', currency: 'TRY' as const, reason: 'test' };
    await expect(provider.refund(request)).resolves.toEqual({ succeeded: true, providerRefundId: 'simref_p-3' });
    await expect(provider.refund(request)).resolves.toEqual({ succeeded: true, providerRefundId: 'simref_p-3' });
  });
});
