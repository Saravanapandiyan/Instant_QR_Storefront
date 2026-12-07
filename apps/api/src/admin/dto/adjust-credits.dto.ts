import { IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min, NotEquals } from 'class-validator';

/** Super admin: add or remove credits by hand */
export class AdjustCreditsDto {
  @IsInt({ message: 'Enter a whole number of credits' })
  @NotEquals(0, { message: 'Enter a number other than 0' })
  @Min(-100000)
  @Max(100000)
  delta!: number;

  @IsString()
  @IsNotEmpty({ message: 'Give a reason' })
  @MaxLength(200)
  reason!: string;

  @IsString()
  @IsOptional()
  @MaxLength(1000)
  notes?: string;
}
