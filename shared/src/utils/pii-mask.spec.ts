import { maskEmail, maskPhone } from './pii-mask';

describe('PII masking (#317)', () => {
  it('masks a Turkish mobile to the country code, operator group and last three digits', () => {
    expect(maskPhone('+905321234123')).toBe('+90 53•• ••• 123');
    expect(maskPhone('+905012345678')).toBe('+90 50•• ••• 678');
  });

  it('masks other numbers to their last three digits, and nothing to null', () => {
    expect(maskPhone('+4915112345678')).toBe('••••••••••678');
    expect(maskPhone('12')).toBe('•••');
    expect(maskPhone(null)).toBeNull();
  });

  it('masks an email to its first character and domain', () => {
    expect(maskEmail('mona.ali@example.com')).toBe('m•••@example.com');
    expect(maskEmail('a@b.co')).toBe('a•••@b.co');
    expect(maskEmail('not-an-email')).toBe('•••');
    expect(maskEmail(undefined)).toBeNull();
  });

  it('never leaks more than the last three digits', () => {
    const masked = maskPhone('+905329876543') as string;
    expect(masked.replace(/\D/g, '')).toBe('9053543');
  });
});
