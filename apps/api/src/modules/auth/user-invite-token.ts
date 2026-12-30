import { createHash } from 'crypto';

import { readInviteToken, signInviteToken } from './customer-invite-token';

/** Invitation for a staff member or rider: identifies an existing user who has not chosen a password yet. */
export interface UserInvitePayload {
  userId: string;
  email: string;
  name: string;
  /** Fingerprint of the placeholder password. Once the user sets a real one it no longer matches, so a link works once. */
  fp: string;
  exp: number;
}

export function passwordFingerprint(passwordHash: string): string {
  return createHash('sha256').update(passwordHash).digest('hex').slice(0, 24);
}

export function signUserInvite(payload: UserInvitePayload, secret: string) {
  return signInviteToken(payload, secret);
}

export function verifyUserInvite(token: string, secret: string): UserInvitePayload | null {
  const payload = readInviteToken(token, secret) as Partial<UserInvitePayload> | null;
  if (
    !payload
    || typeof payload.userId !== 'string'
    || !payload.userId
    || typeof payload.email !== 'string'
    || !payload.email
    || typeof payload.name !== 'string'
    || typeof payload.fp !== 'string'
    || !payload.fp
    || typeof payload.exp !== 'number'
    || payload.exp <= Date.now()
  ) return null;
  return payload as UserInvitePayload;
}
