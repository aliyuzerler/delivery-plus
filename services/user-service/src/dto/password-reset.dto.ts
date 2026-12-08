import { TurkishMobile } from '@food-delivery/shared';
import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export class PasswordResetSendDto {
  @ApiProperty({
    description: 'Turkish mobile (050x/053x/054x/055x), any common form; normalized to E.164.',
    example: '05321234567',
  })
  @TurkishMobile()
  phone!: string;
}

export class PasswordResetVerifyDto {
  @ApiProperty({
    description: 'Turkish mobile (050x/053x/054x/055x), any common form; normalized to E.164.',
    example: '05321234567',
  })
  @TurkishMobile()
  phone!: string;

  @ApiProperty({ description: 'The 6-digit code from the text message.', example: '123456' })
  @IsString()
  @Matches(/^\d{6}$/, { message: 'code must be the 6 digits from the text message' })
  code!: string;
}