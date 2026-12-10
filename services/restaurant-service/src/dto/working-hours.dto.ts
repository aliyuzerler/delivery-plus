import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsInt, IsString, Matches, Max, Min, ValidateNested } from 'class-validator';

/** One day's rule: HH:mm strings, wall-clock Istanbul (Faz 5.2). */
class WorkingDayDto {
  @ApiProperty({ minimum: 0, maximum: 6, description: '0 = Monday … 6 = Sunday.' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(6)
  day!: number;

  @ApiProperty({ pattern: '^([01]\\d|2[0-3]):([0-5]\\d)$', example: '09:00' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'opens must be HH:mm' })
  opens!: string;

  @ApiProperty({ pattern: '^([01]\\d|2[0-3]):([0-5]\\d)$', example: '23:00', description: 'Earlier than opens = the overnight shift.' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'closes must be HH:mm' })
  closes!: string;

  @ApiProperty({ description: 'false = closed that day.' })
  @IsBoolean()
  isOpen!: boolean;
}

/**
 * Faz 5.2: replace the restaurant's whole week at once. 7 rows, Monday-first; an owner
 * clearing the week sends 7 isOpen:false rows (the rule exists but never opens).
 */
export class UpdateWorkingHoursDto {
  @ApiProperty({ type: [WorkingDayDto], minItems: 7, maxItems: 7, description: 'The full week, Monday first.' })
  @IsArray()
  @ArrayMinSize(7)
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => WorkingDayDto)
  week!: WorkingDayDto[];
}
