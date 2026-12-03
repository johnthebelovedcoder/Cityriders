import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'crypto';

import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { authenticator } from 'otplib';
import { toDataURL } from 'qrcode';

@Injectable()
export class TwoFactorService {
  private readonly encryptionKey: Buffer;
  private readonly totp = authenticator.clone({ window: 1 });

  constructor(configService: ConfigService) {
    const jwtSecret = configService.getOrThrow<string>('JWT_SECRET');
    this.encryptionKey = Buffer.from(
      hkdfSync('sha256', jwtSecret, 'cityrider-mfa-secret-v1', 'totp-secret-encryption', 32),
    );
  }

  async createSetup(email: string) {
    const secret = this.totp.generateSecret();
    const uri = this.totp.keyuri(email, 'CityRider', secret);
    const qrCodeDataUrl = await toDataURL(uri);
    return { secret, qrCodeDataUrl };
  }

  async verifyCode(secret: string, code: string) {
    if (!/^\d{6}$/.test(code)) return false;
    return this.totp.check(code, secret);
  }

  encryptSecret(secret: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return [
      'v1',
      iv.toString('base64'),
      cipher.getAuthTag().toString('base64'),
      encrypted.toString('base64'),
    ].join(':');
  }

  decryptSecret(value: string) {
    const [version, encodedIv, encodedTag, encodedData] = value.split(':');
    if (version !== 'v1' || !encodedIv || !encodedTag || !encodedData) {
      throw new InternalServerErrorException('Stored MFA secret is invalid');
    }

    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.encryptionKey,
      Buffer.from(encodedIv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(encodedTag, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(encodedData, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  }

  generateRecoveryCodes() {
    return Array.from({ length: 10 }, () => {
      const value = randomBytes(8).toString('hex').toUpperCase();
      return `${value.slice(0, 4)}-${value.slice(4, 8)}-${value.slice(8, 12)}-${value.slice(12)}`;
    });
  }

  hashRecoveryCode(code: string) {
    const normalized = code.replace(/-/g, '').trim().toUpperCase();
    return createHash('sha256').update(normalized).digest('hex');
  }
}
