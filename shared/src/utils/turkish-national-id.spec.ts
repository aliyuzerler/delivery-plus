import { plainToInstance } from 'class-transformer';
import { IsOptional, validate } from 'class-validator';
import { TurkishNationalId, isValidTurkishNationalId } from './turkish-national-id';

/**
 * The shared Turkish national ID case table. The customer, driver and restaurant apps copy this
 * table into their own tests, so frontend and backend agree on every input.
 */
export const TURKISH_NATIONAL_ID_CASES: [input: string, expected: boolean][] = [
  // Checksum-valid IDs (computed, not invented).
  ['10000000078', true],
  ['34000000074', true],
  ['10000000146', true],
  // Rejected.
  ['01000000078', false], // leading zero
  ['10000000077', false], // wrong digit-11 checksum
  ['10000000088', false], // wrong digit-10 checksum
  ['1000000007', false], // too short
  ['100000000789', false], // too long
  ['A0000000078', false], // not a digit
  ['', false],
];

describe('isValidTurkishNationalId', () => {
  it.each(TURKISH_NATIONAL_ID_CASES)('%j → %j', (input, expected) => {
    expect(isValidTurkishNationalId(input)).toBe(expected);
  });

  it('rejects non-strings', () => {
    expect(isValidTurkishNationalId(10000000078)).toBe(false);
    expect(isValidTurkishNationalId(null)).toBe(false);
  });
});

class Application {
  @IsOptional()
  @TurkishNationalId()
  nationalIdNumber?: string;
}

describe('@TurkishNationalId()', () => {
  it('accepts a valid ID', async () => {
    const dto = plainToInstance(Application, { nationalIdNumber: '34000000074' });
    expect(await validate(dto)).toEqual([]);
  });

  it('keeps an invalid ID as sent for the 400 to report', async () => {
    const dto = plainToInstance(Application, { nationalIdNumber: '10000000077' });
    const errors = await validate(dto);
    expect(errors).toHaveLength(1);
    expect(Object.values(errors[0].constraints ?? {})[0]).toContain('Turkish national ID');
    expect(dto.nationalIdNumber).toBe('10000000077');
  });

  it('trims surrounding spaces', async () => {
    const dto = plainToInstance(Application, { nationalIdNumber: ' 34000000074 ' });
    expect(await validate(dto)).toEqual([]);
    expect(dto.nationalIdNumber).toBe('34000000074');
  });

  it('leaves the field optional', async () => {
    expect(await validate(plainToInstance(Application, {}))).toEqual([]);
  });
});
