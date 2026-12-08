import { plainToInstance } from 'class-transformer';
import { IsOptional, validate } from 'class-validator';
import { TurkishMobile, normalizeTurkishMobile } from './turkish-mobile';

/**
 * The shared Turkish case table, mirroring #152's Egyptian one. The customer, driver and restaurant
 * apps copy this table into their own phone tests, so frontend and backend agree on every input.
 */
export const TURKISH_MOBILE_CASES: [input: string, expected: string | null][] = [
  // Accepted forms of the same number, all stored identically.
  ['05321234567', '+905321234567'],
  ['+90 532 123 4567', '+905321234567'],
  ['+905321234567', '+905321234567'],
  ['0090-532-123-4567', '+905321234567'],
  ['905321234567', '+905321234567'],
  ['+90 05321234567', '+905321234567'],
  [' 0532 1234 567 ', '+905321234567'],
  ['(0532) 123-4567', '+905321234567'],
  // Every mobile network group.
  ['05012345678', '+905012345678'], // Türk Telekom 50x
  ['05512345678', '+905512345678'], // Türk Telekom 55x
  ['05441234567', '+905441234567'], // Vodafone 54x
  // Rejected.
  ['0412345678', null], // starts with 4, not a mobile
  ['0212 123 4567', null], // Istanbul landline
  ['0501', null], // too short
  ['053212345678', null], // too long
  ['+1 555 010 2030', null], // another country
  ['+20 109 278 4342', null], // Egypt, not Turkey
  ['5321234567', null], // no country code and no leading 0
  ['0532I234567', null], // letter I instead of one
  ['', null],
];

describe('normalizeTurkishMobile', () => {
  it.each(TURKISH_MOBILE_CASES)('%j → %j', (input, expected) => {
    expect(normalizeTurkishMobile(input)).toBe(expected);
  });

  it('rejects non-strings', () => {
    expect(normalizeTurkishMobile(5321234567)).toBeNull();
    expect(normalizeTurkishMobile(null)).toBeNull();
  });
});

class Profile {
  @IsOptional()
  @TurkishMobile()
  phone?: string;
}

describe('@TurkishMobile()', () => {
  it('stores valid numbers normalized', async () => {
    const dto = plainToInstance(Profile, { phone: '0090-532-123-4567' });
    expect(await validate(dto)).toEqual([]);
    expect(dto.phone).toBe('+905321234567');
  });

  it('keeps invalid input as sent for the 400 to report', async () => {
    const dto = plainToInstance(Profile, { phone: '0212 123 4567' });
    const errors = await validate(dto);
    expect(errors).toHaveLength(1);
    expect(Object.values(errors[0].constraints ?? {})[0]).toContain('Turkish mobile number');
    expect(dto.phone).toBe('0212 123 4567');
  });

  it('treats a blank value as no phone', async () => {
    const dto = plainToInstance(Profile, { phone: '  ' });
    expect(await validate(dto)).toEqual([]);
    expect(dto.phone).toBeNull();
  });

  it('leaves the field optional', async () => {
    expect(await validate(plainToInstance(Profile, {}))).toEqual([]);
  });
});
