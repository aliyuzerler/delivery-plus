import { describe, expect, it, jest } from '@jest/globals';
import { ExpoPushProvider, SimulatorPushProvider, type PushMessage } from './push-provider';

/** Faz 5.5 (#229): the push channel port — Expo's verdict mapping and the simulator stand-in. */
const message: PushMessage = {
  to: 'ExponentPushToken[abc123]',
  title: 'Yeni Sipariş',
  body: 'Siparişiniz hazırda bekliyor.',
  data: { notificationId: 'n-1' },
};

describe('SimulatorPushProvider', () => {
  it('delivers by logging — no network, always a success verdict', async () => {
    const provider = new SimulatorPushProvider();
    await expect(provider.send(message)).resolves.toEqual({ delivered: true });
  });
});

describe('ExpoPushProvider', () => {
  const ok = new Response(JSON.stringify({ data: [{ status: 'ok' }] }), { status: 200 });
  const unregistered = new Response(JSON.stringify({ data: [{ status: 'DeviceNotRegistered' }] }), { status: 200 });

  it('maps an "ok" per-message status to delivered', async () => {
    const fetchImpl = jest.fn<typeof fetch>().mockResolvedValue(ok);
    await expect(new ExpoPushProvider(fetchImpl as unknown as typeof fetch).send(message)).resolves.toEqual({ delivered: true });
    expect(fetchImpl).toHaveBeenCalledWith('https://exp.host/--/api/v2/push/send', expect.objectContaining({ method: 'POST' }));
  });

  it("maps Expo's DeviceNotRegistered verdict so the caller drops the token", async () => {
    const fetchImpl = jest.fn<typeof fetch>().mockResolvedValue(unregistered);
    await expect(new ExpoPushProvider(fetchImpl as unknown as typeof fetch).send(message)).resolves.toEqual({
      delivered: false,
      reason: 'device_not_registered',
    });
  });

  it('a network failure or a non-200 answer fails that message only', async () => {
    const down = jest.fn<typeof fetch>().mockRejectedValue(new Error('network down'));
    await expect(new ExpoPushProvider(down as unknown as typeof fetch).send(message)).resolves.toEqual({ delivered: false, reason: 'error' });

    const http500 = jest.fn<typeof fetch>().mockResolvedValue(new Response('boom', { status: 500 }));
    await expect(new ExpoPushProvider(http500 as unknown as typeof fetch).send(message)).resolves.toEqual({ delivered: false, reason: 'error' });
  });
});
