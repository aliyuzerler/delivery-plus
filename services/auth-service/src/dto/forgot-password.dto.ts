import { TurkishMobile } from '@food-delivery/shared';
import { ApiProperty } from '@nestjs/swagger';

export class ForgotPasswordDto {
  @ApiProperty({ description: 'Turkish mobile of the account, any common form.', example: '05321234567' })
  @TurkishMobile()
  phone!: string;
}