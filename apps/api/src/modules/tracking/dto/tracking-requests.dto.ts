import { IsDateString, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class RescheduleRequestDto {
  @IsDateString()
  preferredDate!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class TrackingDisputeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  reason!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  description!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  contact?: string;
}
