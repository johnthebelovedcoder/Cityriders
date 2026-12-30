import { portalUrl, type PortalArea } from '@/lib/portal-hosts';

const PORTALS: { area: PortalArea; title: string; text: string }[] = [
  { area: 'customer', title: 'Customers', text: 'Send packages, track deliveries and view invoices.' },
  { area: 'rider', title: 'Riders', text: 'See your assigned deliveries and update their status.' },
  { area: 'staff', title: 'Staff', text: 'Dispatch, accounting and management tools.' },
];

export function PortalChooser() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#EFE7DC] px-4 py-12">
      <h1 className="text-3xl font-bold text-[#AE1805]">CityRiders</h1>
      <p className="mt-2 text-sm text-gray-700">Choose where you want to sign in.</p>
      <div className="mt-8 grid w-full max-w-3xl gap-4 sm:grid-cols-3">
        {PORTALS.map(({ area, title, text }) => (
          <a
            key={area}
            href={portalUrl(area, '/login')}
            className="rounded-xl border-2 border-transparent bg-white p-5 shadow-sm transition hover:border-[#FFB217]"
          >
            <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
            <p className="mt-1 text-sm text-gray-600">{text}</p>
            <span className="mt-4 inline-block rounded-lg bg-[#FFB217] px-3 py-1.5 text-sm font-medium text-gray-900">
              Sign in
            </span>
          </a>
        ))}
      </div>
      <a href="/track" className="mt-8 text-sm text-[#AE1805] underline">
        Track a package
      </a>
    </main>
  );
}
