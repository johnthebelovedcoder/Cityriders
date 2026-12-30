import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { PortalChooser } from '@/components/PortalChooser';
import { hostToArea } from '@/lib/portal-hosts';

// Main domain: let people pick their portal. Everywhere else: straight to login.
export default async function RootPage() {
  const host = (await headers()).get('host') ?? '';
  if (hostToArea(host) === 'main') return <PortalChooser />;
  redirect('/login');
}
