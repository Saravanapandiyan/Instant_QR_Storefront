import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { STAFF_ROLES } from '../role-presets';
import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, IsArray, IsObject, MinLength, Matches } from 'class-validator';

export class CreateStaffDto {
  @ApiProperty({ example: 'Ramesh Kumar', description: 'Staff member full name' })
  @IsString()
  @IsNotEmpty({ message: 'Name is required' })
  name!: string;

  @ApiProperty({ example: 'ramesh@ananda.com', description: 'Staff email address' })
  @IsEmail({}, { message: 'Valid email is required' })
  email!: string;

  @ApiPropertyOptional({ example: '+91', description: 'Country code' })
  @IsString()
  @IsOptional()
  countryCode?: string;

  @ApiPropertyOptional({ example: '9840123456', description: 'Phone number' })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ example: 'StaffPass123!', description: 'Password (min 8 characters). Required for a new account.' })
  @IsString()
  @IsOptional()
  @MinLength(8, { message: 'Password must be at least 8 characters' })
  password?: string;

  @ApiPropertyOptional({ example: '1234', description: 'Optional 4-digit quick POS PIN' })
  @IsString()
  @IsOptional()
  @Matches(/^(\d{4,6})?$/, { message: 'PIN must be 4 to 6 digits' })
  pinCode?: string;

  @ApiProperty({ example: 'CASHIER', description: 'Role preset (MANAGER, CASHIER, KITCHEN, CUSTOM)' })
  @IsIn(STAFF_ROLES as unknown as string[], { message: 'Role must be MANAGER, CASHIER, KITCHEN or CUSTOM' })
  role!: string;

  @ApiProperty({ example: ['ALL'], description: 'Assigned branch IDs or ["ALL"]' })
  @IsArray()
  @IsString({ each: true })
  assignedBranches!: string[];

  @ApiPropertyOptional({ description: 'Granular permissions. Taken from the role when left out.' })
  @IsObject()
  @IsOptional()
  permissions?: Record<string, any>;
}

