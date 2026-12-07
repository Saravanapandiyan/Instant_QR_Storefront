import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../prisma/prisma.service';
import { jwtSecret } from '../common/config/secrets';

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtSecret(),
    });
  }

  // Called automatically when a valid token is received
  async validate(payload: JwtPayload) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        staffProfiles: {
          where: { isActive: true },
          include: {
            restaurant: {
              select: { id: true, name: true, slug: true },
            },
          },
        },
      },
    });

    // Removed or disabled accounts lose access at once, not when their token runs out
    if (!user || user.isDeleted) {
      throw new UnauthorizedException('This account is no longer active');
    }

    // Never pass the password hash or staff PINs on (request.user is returned by /auth/me)
    const { passwordHash, ...sanitizedUser } = user;
    return {
      ...sanitizedUser,
      staffProfiles: sanitizedUser.staffProfiles.map(({ pinCode, ...sp }) => ({ ...sp, hasPin: Boolean(pinCode) })),
    };
  }
}
