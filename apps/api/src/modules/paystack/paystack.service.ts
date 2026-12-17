import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { createHmac, timingSafeEqual } from 'node:crypto';
import axios from 'axios';
import { PrismaService } from '../../prisma/prisma.service';

const PAYSTACK_BASE = 'https://api.paystack.co';

@Injectable()
export class PaystackService {
  private readonly secretKey: string;

  constructor(private readonly config: ConfigService, private readonly prisma: PrismaService) {
    this.secretKey = config.get<string>('PAYSTACK_SECRET_KEY', '');
  }

  private get headers() {
    return { Authorization: `Bearer ${this.secretKey}`, 'Content-Type': 'application/json' };
  }

  isValidWebhookSignature(rawBody: Buffer | undefined, signature: string | undefined) {
    if (!rawBody || !signature || !this.secretKey || !/^[a-f\d]{128}$/i.test(signature)) return false;
    const expected = createHmac('sha512', this.secretKey).update(rawBody).digest();
    const received = Buffer.from(signature, 'hex');
    return received.length === expected.length && timingSafeEqual(received, expected);
  }

  /** Initialize a transaction and return the authorization_url */
  async initialize(email: string, amountKobo: number, reference: string, metadata?: object) {
    if (!this.secretKey) throw new BadRequestException('Paystack not configured');
    const { data } = await axios.post(
      `${PAYSTACK_BASE}/transaction/initialize`,
      { email, amount: amountKobo, reference, metadata },
      { headers: this.headers, timeout: 15_000 },
    );
    if (!data.status) throw new BadRequestException(data.message);
    return data.data as { authorization_url: string; access_code: string; reference: string };
  }

  /** Verify a transaction by reference */
  async verify(reference: string) {
    if (!this.secretKey) throw new BadRequestException('Paystack not configured');
    const { data } = await axios.get(`${PAYSTACK_BASE}/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: this.headers,
      timeout: 15_000,
    });
    if (!data.status) throw new BadRequestException(data.message);
    return data.data as {
      status: string;
      amount: number;
      currency: string;
      reference: string;
      gateway_response: string;
      paid_at?: string;
    };
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async expireAbandonedPayments() {
    await this.prisma.payment.updateMany({
      where: {
        method: 'ONLINE',
        status: 'PENDING',
        paymentDate: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      },
      data: { status: 'CANCELLED', notes: 'Paystack checkout expired without confirmation' },
    });
  }
}
