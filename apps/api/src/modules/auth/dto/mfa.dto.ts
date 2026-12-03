import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class MfaChallengeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2048)
  challengeToken!: string;
}

export class MfaCodeDto extends MfaChallengeDto {
  @IsString()
  @Matches(/^(?:\d{6}|[A-Za-z0-9-]{16,32})$/)
  code!: string;
}
