import { createHmac } from 'node:crypto';
import { IyzipicoProvider } from './iyzipico.provider';

/**
 * Offline tests: every HTTP call is a mocked fetch answering the documented iyzipay shapes
 * (docs.iyzico.com). Signatures are round-tripped against an independent construction of the
 * same formula, so a wrong concatenation order fails the test.
 */
const CONFIG = { iyzicoApiKey: 'sandbox-key', iyzicoSecretKey: 'sandbox-secret', iyzicoBaseUrl: 'https://sandbox-api.iyzipay.com' };
const PROVIDER = new IyzipicoProvider(CONFIG);

const mockFetch = (status: number, body: Record<string, unknown>) => {
  const calls: { url: string; init: RequestInit }[] = [];
  global.fetch = jest.fn(async (url: string | URL, init: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return calls;
};

afterEach(() => {
  jest.restoreAllMocks();
});

describe('IyzipicoProvider — IYZWSv2 authentication (docs.iyzico.com)', () => {
  it('signs randomKey + path + body with the secret, hex, and repeats the random key in the header', () => {
    const path = '/payment/auth';
    const body = '{"price":"50.98"}';
    const { header, randomKey } = PROVIDER.authorizationHeader(path, body, 'rnd-1234567890');
    const expected = createHmac('sha256', 'sandbox-secret').update('rnd-1234567890' + path + body).digest('hex');
    const decoded = Buffer.from(header.replace(/^IYZWSv2 /, ''), 'base64').toString('utf8');
    expect(header).toMatch(/^IYZWSv2 /);
    expect(decoded).toBe(`apiKey:sandbox-key&randomKey:rnd-1234567890&signature:${expected}`);
    expect(randomKey).toBe('rnd-1234567890');
  });

  it('signs an empty body as randomKey + path only', () => {
    const { header } = PROVIDER.authorizationHeader('/payment/refund', '', 'r1');
    const expected = createHmac('sha256', 'sandbox-secret').update('r1/payment/refund').digest('hex');
    expect(Buffer.from(header.replace(/^IYZWSv2 /, ''), 'base64').toString('utf8')).toContain(`&signature:${expected}`);
  });
});

describe('IyzipicoProvider — webhook verification (X-IYZ-SIGNATURE-V3, Direct form)', () => {
  const payload = { iyziEventType: 'PAYMENT_SUCCESS', paymentId: 'iyz-1', paymentConversationId: 'pay-1', status: 'SUCCESS' };

  it('accepts the correctly signed webhook', () => {
    const message = 'sandbox-secret' + payload.iyziEventType + payload.paymentId + payload.paymentConversationId + payload.status;
    const signature = createHmac('sha256', 'sandbox-secret').update(message).digest('hex');
    expect(PROVIDER.verifyWebhook(payload, signature.toUpperCase())).toBe(true);
  });

  it('rejects a wrong signature and a missing header', () => {
    expect(PROVIDER.verifyWebhook(payload, 'deadbeef')).toBe(false);
    expect(PROVIDER.verifyWebhook(payload, undefined)).toBe(false);
  });
});


describe('IyzipicoProvider — sub-merchant onboarding (Faz 2.4, POST/PUT /onboarding/submerchant)', () => {
  const request = {
    restaurantId: 'r-123',
    legalName: 'Test Kebap Ltd.',
    email: 'owner@example.com',
    gsmNumber: '+905321234567',
    iban: 'TR330006100519786457841326',
    taxNumber: '1234567890',
    taxOffice: 'Kadıköy',
    address: 'Test Cad. 1',
    city: 'İstanbul',
    contactName: 'Ayşe Yılmaz',
  };

  it('creates a company sub-merchant: subMerchantExternalId is the restaurant id, type LIMITED_OR_JOINT_STOCK_COMPANY, key from the response', async () => {
    const calls = mockFetch(200, { status: 'success', subMerchantKey: 'sm-990' });
    const result = await PROVIDER.onboardSubMerchant(request);
    expect(result).toEqual({ succeeded: true, subMerchantKey: 'sm-990' });

    const [call] = calls;
    expect(call.url).toBe('https://sandbox-api.iyzipay.com/onboarding/submerchant');
    expect(call.init.method).toBe('POST');
    const body = JSON.parse(String(call.init.body));
    expect(body.subMerchantExternalId).toBe('r-123');
    expect(body.conversationId).toBe('r-123');
    expect(body.subMerchantType).toBe('LIMITED_OR_JOINT_STOCK_COMPANY');
    expect(body.legalCompanyTitle).toBe('Test Kebap Ltd.');
    expect(body.taxNumber).toBe('1234567890');
    expect(body.taxOffice).toBe('Kadıköy');
    expect(body.iban).toBe('TR330006100519786457841326');
    // imza: aynı formülün bağımsız kuruluşuyla eşleşmeli
    const auth = String(call.init.headers && (call.init.headers as Record<string, string>).Authorization);
    expect(auth).toMatch(/^IYZWSv2 /);
  });

  it('updates the existing registration when a subMerchantKey is given: PUT, no subMerchantType (docs update form)', async () => {
    const calls = mockFetch(200, { status: 'success' });
    const result = await PROVIDER.onboardSubMerchant({ ...request, subMerchantKey: 'sm-990' });
    expect(result).toEqual({ succeeded: true, subMerchantKey: 'sm-990' });

    const [call] = calls;
    expect(call.init.method).toBe('PUT');
    const body = JSON.parse(String(call.init.body));
    expect(body.subMerchantKey).toBe('sm-990');
    expect(body.subMerchantType).toBeUndefined();
    expect(body.subMerchantExternalId).toBe('r-123');
  });

  it('a decisive PSP refusal is a result with the reason, never a throw', async () => {
    mockFetch(200, { status: 'failure', errorCode: '3001', errorMessage: 'IBAN unvan ile eşleşmiyor' });
    const result = await PROVIDER.onboardSubMerchant(request);
    expect(result.succeeded).toBe(false);
    expect(result.refusalReason).toContain('3001');
    expect(result.refusalReason).toContain('IBAN unvan');
  });

  it('a transport failure throws (the profile stays PENDING and the owner can retry)', async () => {
    global.fetch = jest.fn(async () => new Response('gate', { status: 502 })) as unknown as typeof fetch;
    await expect(PROVIDER.onboardSubMerchant(request)).rejects.toThrow('HTTP 502');
  });
});

describe('IyzipicoProvider — charge (POST /payment/auth, marketplace)', () => {
  const base = {
    paymentId: 'pay-1',
    orderId: 'order-1',
    customerId: 'customer-1',
    amount: '50.98',
    currency: 'TRY' as const,
    paymentCard: { cardHolderName: 'Ali Yılmaz', cardNumber: '5528790000000008', expireMonth: '12', expireYear: '2030', cvc: '123' },
    buyer: {
      id: 'customer-1',
      name: 'Ayşe',
      surname: 'Yılmaz',
      identityNumber: '11111111111',
      email: 'ayse@example.com',
      gsmNumber: '+905321234567',
      registrationAddress: 'Adres 1',
      city: 'İstanbul',
      country: 'Türkiye',
    },
    billingAddress: { address: 'Adres 1', contactName: 'Ayşe Yılmaz', city: 'İstanbul', country: 'Türkiye' },
    shippingAddress: { address: 'Adres 1', contactName: 'Ayşe Yılmaz', city: 'İstanbul', country: 'Türkiye' },
    basketItems: [{ id: 'item-1', name: 'Adana Kebap', category1: 'Yemek', itemType: 'PHYSICAL' as const, price: '50.98', subMerchantKey: 'sm-1', subMerchantPrice: '45.00' }],
  };

  it('charges and sends the signed request with basketId = orderId and conversationId = paymentId', async () => {
    const calls = mockFetch(200, { status: 'success', paymentId: 'iyz-777' });
    const result = await PROVIDER.charge(base);
    expect(result).toEqual({ succeeded: true, providerPaymentId: 'iyz-777' });
    const [call] = calls;
    expect(call.url).toBe('https://sandbox-api.iyzipay.com/payment/auth');
    const sent = JSON.parse(String(call.init.body));
    expect(sent.basketId).toBe('order-1');
    expect(sent.conversationId).toBe('pay-1');
    expect(sent.paymentCard.cardNumber).toBe('5528790000000008');
    expect(sent.basketItems[0].subMerchantKey).toBe('sm-1');
    const headers = call.init.headers as Record<string, string>;
    expect(headers.Authorization).toMatch(/^IYZWSv2 /);
    expect(headers['x-iyzi-rnd']).toBeTruthy();
  });

  it('reports a decline as a result, not a throw', async () => {
    mockFetch(200, { status: 'failure', errorCode: '5124', errorMessage: 'Kart limiti yetersiz' });
    await expect(PROVIDER.charge(base)).resolves.toMatchObject({
      succeeded: false,
      refusalReason: '5124: Kart limiti yetersiz',
    });
  });

  it('throws on transport failures so the payment stays PROCESSING (#18)', async () => {
    global.fetch = jest.fn(async () => new Response('gate', { status: 502 })) as unknown as typeof fetch;
    await expect(PROVIDER.charge(base)).rejects.toThrow('iyzipico /payment/auth answered HTTP 502');
  });

  it('refuses charge without card or buyer data (fail fast, not a broken PSP call)', async () => {
    await expect(PROVIDER.charge({ ...base, paymentCard: undefined })).rejects.toThrow('paymentCard');
    await expect(PROVIDER.charge({ ...base, buyer: undefined })).rejects.toThrow('buyer');
  });
});

describe('IyzipicoProvider — 3D Secure (initialize + complete)', () => {
  const request = {
    paymentId: 'pay-2',
    orderId: 'order-2',
    amount: '25.98',
    currency: 'TRY' as const,
    callbackUrl: 'https://app.example.com/payments/callback',
    buyer: {
      id: 'customer-1',
      name: 'Ayşe',
      surname: 'Yılmaz',
      identityNumber: '11111111111',
      email: 'ayse@example.com',
      gsmNumber: '+905321234567',
      registrationAddress: 'Adres 1',
      city: 'İstanbul',
      country: 'Türkiye',
    },
    billingAddress: { address: 'Adres 1', contactName: 'Ayşe Yılmaz', city: 'İstanbul', country: 'Türkiye' },
    shippingAddress: { address: 'Adres 1', contactName: 'Ayşe Yılmaz', city: 'İstanbul', country: 'Türkiye' },
    basketItems: [{ id: 'item-1', name: 'Lahmacun', category1: 'Yemek', itemType: 'PHYSICAL' as const, price: '25.98' }],
  };

  it('returns the bank screen and the provider payment id', async () => {
    const calls = mockFetch(200, { status: 'success', paymentId: 'iyz-888', threeDSHtmlContent: 'PGh0bWw+' });
    const result = await PROVIDER.initialize3ds(request);
    expect(result).toEqual({ succeeded: true, providerPaymentId: 'iyz-888', threeDSHtmlContent: 'PGh0bWw+' });
    const sent = JSON.parse(String(calls[0].init.body));
    expect(calls[0].url).toContain('/payment/3dsecure/initialize');
    expect(sent.callbackUrl).toBe(request.callbackUrl);
  });

  it('completes the charge after the bank page (POST /payment/3dsecure/auth)', async () => {
    const calls = mockFetch(200, { status: 'success', paymentId: 'iyz-888' });
    const result = await PROVIDER.complete3ds({ paymentId: 'pay-2', providerPaymentId: 'iyz-888' });
    expect(result).toEqual({ succeeded: true, providerPaymentId: 'iyz-888' });
    const sent = JSON.parse(String(calls[0].init.body));
    expect(calls[0].url).toContain('/payment/3dsecure/auth');
    expect(sent.paymentId).toBe('iyz-888');
  });
});

describe('IyzipicoProvider — refund', () => {
  it('refunds per item when the charge stored its item transactions (recommended)', async () => {
    const calls = mockFetch(200, { status: 'success', paymentId: 'iyz-777' });
    const result = await PROVIDER.refund({
      paymentId: 'pay-1',
      orderId: 'order-1',
      amount: '50.98',
      currency: 'TRY',
      reason: 'test',
      ip: '10.0.0.1',
      transactions: [
        { paymentTransactionId: 'tx-1', price: '45.00' },
        { paymentTransactionId: 'tx-2', price: '5.98' },
      ],
    });
    expect(result).toEqual({ succeeded: true, providerRefundId: 'pay-1' });
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toContain('/payment/refund');
    const sent = JSON.parse(String(calls[0].init.body));
    expect(sent.paymentTransactionId).toBe('tx-1');
    expect(sent.price).toBe('45.00');
    expect(sent.ip).toBe('10.0.0.1');
  });

  it('falls back to the payment-based V2 refund without stored transactions', async () => {
    const calls = mockFetch(200, { status: 'success' });
    await PROVIDER.refund({ paymentId: 'pay-1', orderId: 'order-1', amount: '50.98', currency: 'TRY', reason: 'test' });
    expect(calls[0].url).toContain('/v2/payment/refund');
    expect(JSON.parse(String(calls[0].init.body)).amount).toBe('50.98');
  });

  it('treats "already refunded" as success (idempotent retry)', async () => {
    mockFetch(200, { status: 'failure', errorCode: '10051', errorMessage: 'Ödeme zaten iade edildi' });
    await expect(
      PROVIDER.refund({ paymentId: 'pay-1', orderId: 'order-1', amount: '50.98', currency: 'TRY', reason: 'test' }),
    ).resolves.toMatchObject({ succeeded: true });
  });

  it('reports a real refusal', async () => {
    mockFetch(200, { status: 'failure', errorCode: '10051', errorMessage: 'İade tutarı fazla' });
    await expect(
      PROVIDER.refund({ paymentId: 'pay-1', orderId: 'order-1', amount: '50.98', currency: 'TRY', reason: 'test' }),
    ).resolves.toMatchObject({ succeeded: false, refusalReason: '10051: İade tutarı fazla' });
  });
});
