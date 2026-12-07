import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CreateTableDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  tableNumber!: string;

  @IsString()
  @IsOptional()
  @MaxLength(60)
  section?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  capacity?: number;
}

export class BulkCreateTablesDto {
  @IsString()
  @IsOptional()
  @MaxLength(60)
  section?: string;

  @IsString()
  @IsOptional()
  @MaxLength(30)
  prefix?: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100000)
  startNumber!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  count!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  capacity?: number;
}

export class UpdateTableDto {
  @IsString()
  @IsOptional()
  @MaxLength(40)
  tableNumber?: string;

  @IsString()
  @IsOptional()
  @MaxLength(60)
  section?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  capacity?: number;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class QrTokensDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  branchSlug!: string;

  @IsArray()
  @ArrayMaxSize(500)
  @IsOptional()
  tableNumbers?: (string | number)[];
}
