import Link from "next/link";
/** Static closure: no authentication, account chrome, form or data dependencies. */
export function PartnershipUnavailable() {
  return (
    <main
      id="main"
      aria-labelledby="unavailable-heading"
      className="flex min-h-screen items-center justify-center px-5 py-12"
    >
      <div className="w-full max-w-lg rounded-2xl border border-hairline bg-surface p-7 sm:p-10">
        <p className="text-caption font-semibold text-muted">AeroLearn</p>
        <h1 id="unavailable-heading" className="mt-4 text-h1">
          Page unavailable
        </h1>
        <p className="mt-4 text-body text-muted">
          The school partnership preview is currently unavailable. No
          demonstration requests can be submitted from this page.
        </p>
        <Link href="/" prefetch={false} className="btn-secondary mt-7">
          Return to AeroLearn
        </Link>
      </div>
    </main>
  );
}
