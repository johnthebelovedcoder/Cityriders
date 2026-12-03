import { createHmac, timingSafeEqual } from 'crypto';

export interface CustomerInvitePayload {
  customerId: string;
  email: string;
  name: string;
  exp: number;
}

function encode(value: string) {
  return Buffer.from(value).toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function signature(payload: string, secret: string) {
  return createHmac('sha256', secret).update(payload).digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export function signCustomerInvite(payload: CustomerInvitePayload, secret: string) {
  const encodedPayload = encode(JSON.stringify(payload));
  return `${encodedPayload}.${signature(encodedPayload, secret)}`;
}

export function verifyCustomerInvite(token: string, secret: string): CustomerInvitePayload | null {
  const [encodedPayload, providedSignature, ...extra] = token.split('.');
  if (!encodedPayload || !providedSignature || extra.length > 0) return null;

  const expectedSignature = signature(encodedPayload, secret);
  const provided = Buffer.from(providedSignature);
  const expected = Buffer.from(expectedSignature);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as Partial<CustomerInvitePayload>;
    if (
      typeof payload.customerId !== 'string'
      || !payload.customerId
      || typeof payload.email !== 'string'
      || !payload.email
      || typeof payload.name !== 'string'
      || typeof payload.exp !== 'number'
      || payload.exp <= Date.now()
    ) return null;
    return payload as CustomerInvitePayload;
  } catch {
    return null;
  }
}
