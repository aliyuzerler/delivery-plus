import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length, MaxLength } from 'class-validator';

/**
 * Faz 5.5 (#229): registers the app install for pushes. The Expo push token is minted on the
 * device after the user granted permission — the app sends it here, and notification-service
 * pushes to it until it is unregistered (or the app is uninstalled).
 */
export class RegisterDeviceDto {
  @ApiProperty({ example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]', description: 'The Expo push token of this install.' })
  @IsString()
  @Length(16, 255)
  token!: string;

  @ApiProperty({ required: false, enum: ['ios', 'android', 'web'], description: 'The platform badge of the install.' })
  @IsOptional()
  @IsIn(['ios', 'android', 'web'])
  platform?: string | null;
}

/** Faz 5.5: unregisters on logout — the same token, now removed for the asking user. */
export class UnregisterDeviceDto {
  @ApiProperty({ example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]' })
  @IsString()
  @Length(16, 255)
  token!: string;

  @IsOptional()
  @MaxLength(200)
  reason?: string;
}
