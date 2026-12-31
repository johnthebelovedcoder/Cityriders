import Link from 'next/link';

/** Shown in place of a page whose data the signed-in role is not allowed to see. */
export function NoAccess() {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <h2 className="text-lg font-semibold">You don&apos;t have access to this page</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Your role doesn&apos;t include this area. If you think it should, ask an administrator.
      </p>
      <Link
        href="/dashboard"
        className="mt-5 inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        Back to dashboard
      </Link>
    </div>
  );
}
