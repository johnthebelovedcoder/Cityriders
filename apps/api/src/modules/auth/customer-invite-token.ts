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

/** Signs any JSON payload as `<payload>.<signature>`. Shared by customer and staff invites. */
export function signInviteToken(payload: object, secret: string) {
  const encodedPayload = encode(JSON.stringify(payload));
  return `${encodedPayload}.${signature(encodedPayload, secret)}`;
}

/** Checks the signature and returns the raw payload, or null. Callers validate the fields. */
export function readInviteToken(token: string, secret: string): Record<string, unknown> | null {
  const [encodedPayload, providedSignature, ...extra] = token.split('.');
  if (!encodedPayload || !providedSignature || extra.length > 0) return null;

  const expectedSignature = signature(encodedPayload, secret);
  const provided = Buffer.from(providedSignature);
  const expected = Buffer.from(expectedSignature);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function signCustomerInvite(payload: CustomerInvitePayload, secret: string) {
  return signInviteToken(payload, secret);
}

export function verifyCustomerInvite(token: string, secret: string): CustomerInvitePayload | null {
  const payload = readInviteToken(token, secret) as Partial<CustomerInvitePayload> | null;
  if (
    !payload
    || typeof payload.customerId !== 'string'
    || !payload.customerId
    || typeof payload.email !== 'string'
    || !payload.email
    || typeof payload.name !== 'string'
    || typeof payload.exp !== 'number'
    || payload.exp <= Date.now()
  ) return null;
  return payload as CustomerInvitePayload;
}
