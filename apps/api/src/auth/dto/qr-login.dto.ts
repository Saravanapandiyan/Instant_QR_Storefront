import { IsString, Length } from 'class-validator';

export class RedeemQrLoginDto {
  @IsString()
  @Length(20, 128, { message: 'Invalid sign-in code' })
  token!: string;
}
