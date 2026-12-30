// Maps each user type to its own address, e.g. admin.cityriders.ng.
// Active only when NEXT_PUBLIC_ROOT_DOMAIN is set (production); localhost and
// preview URLs keep the single-host behaviour.

export type PortalArea = 'staff' | 'rider' | 'customer';

export const ROOT_DOMAIN = process.env.NEXT_PUBLIC_ROOT_DOMAIN?.trim().toLowerCase() || '';

export const SUBDOMAIN: Record<PortalArea, string> = {
  staff: 'admin',
  rider: 'riders',
  customer: 'customer',
};

export const AREA_HOME: Record<PortalArea, string> = {
  staff: '/dashboard',
  rider: '/deliveries',
  customer: '/portal',
};

export function roleToArea(role?: string): PortalArea {
  if (role === 'RIDER') return 'rider';
  if (role === 'CUSTOMER') return 'customer';
  return 'staff';
}

/** Which address the request came in on: a portal, the main domain, or neither. */
export function hostToArea(hostHeader: string): PortalArea | 'main' | null {
  if (!ROOT_DOMAIN) return null;
  const host = (hostHeader.split(':')[0] ?? '').toLowerCase();
  if (host === ROOT_DOMAIN || host === `www.${ROOT_DOMAIN}`) return 'main';
  const match = (Object.keys(SUBDOMAIN) as PortalArea[]).find((a) => host === `${SUBDOMAIN[a]}.${ROOT_DOMAIN}`);
  return match ?? null;
}

export function portalUrl(area: PortalArea, path: string): string {
  return `https://${SUBDOMAIN[area]}.${ROOT_DOMAIN}${path}`;
}
