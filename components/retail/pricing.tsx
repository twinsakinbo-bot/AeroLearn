"use client";
import { useState } from "react";
import Link from "next/link";
import { Check, ArrowRight, BookOpen, School } from "lucide-react";
import { naira, type RetailPlan } from "@/lib/retail/contracts";

export function RetailPricing({
  plans,
  showComparison = true,
  checkoutEnabled = false,
}: {
  plans: RetailPlan[];
  showComparison?: boolean;
  checkoutEnabled?: boolean;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const rows: [string, (p: RetailPlan) => string][] = [
    ["Total price", (p) => naira(p.amount)],
    ["Access duration", (p) => (p.days ? `${p.days} days` : "Free forever")],
    [
      "Approved lessons",
      (p) =>
        p.id === "basic"
          ? "Published samples across available subjects"
          : "Full approved published library",
    ],
    [
      "New bank questions",
      (p) =>
        `${p.questionLimit} / WAT day${p.id !== "basic" ? " · preview ceiling" : ""}`,
    ],
    [
      "Full timed mock starts",
      (p) =>
        `${p.mockLimit} / WAT ${p.mockPeriod}${p.id !== "basic" ? " · preview ceiling" : ""}`,
    ],
    ["Saved review & eligible resumes", () => "No additional allowance"],
    ["Worked explanations", () => "Available after authorized release"],
    ["Progress & learning history", () => "Retained on expiry"],
    [
      "JAMB, WAEC & NECO pathways",
      (p) =>
        p.id === "basic"
          ? "Samples where approved content exists"
          : "Full available approved resources",
    ],
    ["Performance insights", () => "Verified completed formative results"],
    ["Teaching quality", () => "Same reviewed content & explanations"],
    ["Automatic charges", () => "None"],
  ];
  return (
    <div className="space-y-12" data-testid="retail-pricing">
      <div
        className="rounded-xl border border-accent/30 bg-accent/5 p-4 text-body-sm"
        role="note"
      >
        <strong>Private development preview.</strong> {checkoutEnabled ? "Synthetic bank-transfer checkout is available to assigned test accounts only. Do not make a real transfer." : "Purchases are unavailable."}
        Proposed Pro ceilings are enforced here for synthetic testing and
        require release approval. Existing purchased rights are preserved.
      </div>
      <div>
        <p id="pricing-scroll-help" className="mb-3 text-body-sm text-muted">
          One core Pro entitlement. Choose the duration that suits you. Scroll
          sideways or focus this area and use the arrow keys to compare.
        </p>
        <div
          tabIndex={0}
          role="region"
          aria-label="Personal pricing options"
          aria-describedby="pricing-scroll-help"
          className="flex snap-x snap-mandatory gap-4 overflow-x-auto rounded-xl pb-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          {plans.map((p) => (
            <article
              key={p.id}
              className={`relative flex min-h-[440px] w-[270px] shrink-0 snap-start flex-col rounded-2xl border bg-surface p-6 sm:w-[285px] ${p.recommended ? "border-accent shadow-sm ring-1 ring-accent" : "border-hairline"}`}
            >
              <div className="mb-5 h-6">
                {p.recommended && (
                  <span className="badge-accent">Recommended</span>
                )}
              </div>
              <h2 className="text-h3 font-semibold text-foreground">
                {p.name}
              </h2>
              <p className="mt-5 text-[2rem] font-bold tracking-tight text-foreground">
                {naira(p.amount)}
              </p>
              <p className="mt-1 text-body-sm text-muted">
                {p.days
                  ? `${p.days} days · one payment`
                  : "Forever · no payment needed"}
              </p>
              <p className="mt-5 min-h-12 text-body-sm text-muted">
                {p.id === "basic"
                  ? "A useful place to learn every school week."
                  : p.recommended
                    ? "Steady revision through a school term."
                    : "The same core Pro learning, on your schedule."}
              </p>
              <ul className="my-6 space-y-3 text-body-sm">
                {[
                  p.id === "basic"
                    ? "Approved sample lessons"
                    : "Full approved published lessons",
                  `${p.questionLimit} new bank questions / WAT day`,
                  `${p.mockLimit} full mock${p.mockLimit > 1 ? "s" : ""} / WAT ${p.mockPeriod}`,
                  "Saved progress & available worked review",
                ].map((t) => (
                  <li className="flex gap-2" key={t}>
                    <Check
                      size={17}
                      className="mt-0.5 shrink-0 text-accent"
                      aria-hidden="true"
                    />
                    {t}
                  </li>
                ))}
              </ul>
              {p.id === "basic" ? (
                <Link href="/app" className="btn-secondary mt-auto">
                  Continue learning <ArrowRight size={15} aria-hidden="true" />
                </Link>
              ) : checkoutEnabled ? (
                <Link href={`/app/checkout?plan=${p.id}`} className={`${p.recommended ? "btn-primary" : "btn-secondary"} mt-auto`}>Choose {p.name} <ArrowRight size={15} aria-hidden="true" /></Link>
              ) : (
                <button
                  type="button"
                  aria-pressed={selected === p.id}
                  className={`${p.recommended ? "btn-primary" : "btn-secondary"} mt-auto`}
                  onClick={() => setSelected(p.id)}
                >
                  Preview {p.name}
                </button>
              )}
            </article>
          ))}
        </div>
        <p className="mt-2 min-h-6 text-body-sm text-muted" role="status">
          {selected
            ? `${plans.find((p) => p.id === selected)?.name} selected. Checkout is not available in this preview.`
            : checkoutEnabled ? "Choose a duration to create a synthetic order. Do not send real funds." : "No card details, bank transfer or automatic renewal in this preview."}
        </p>
      </div>
      {showComparison && (
        <section aria-labelledby="comparison-title">
          <h2 id="comparison-title" className="text-h2 font-semibold">
            Every plan, clearly compared
          </h2>
          <p className="mt-3 text-muted">
            Practice and full mocks have separate allowances. Reviewing saved
            questions and resuming the same eligible attempt are free. WAT weeks
            begin Monday at 00:00.
          </p>
          <div
            tabIndex={0}
            role="region"
            aria-label="Detailed plan comparison"
            className="mt-6 max-h-[650px] overflow-auto rounded-xl border border-hairline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            <table className="w-full min-w-[1100px] border-collapse text-left text-body-sm">
              <caption className="sr-only">
                All five personal plans and their learning allowances
              </caption>
              <thead className="sticky top-0 z-10 bg-surface-sunken">
                <tr>
                  <th scope="col" className="p-5">
                    Included learning
                  </th>
                  {plans.map((p) => (
                    <th scope="col" className="min-w-[165px] p-5" key={p.id}>
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(([label, value]) => (
                  <tr className="border-t border-hairline" key={label}>
                    <th scope="row" className="p-5 font-medium">
                      {label}
                    </th>
                    {plans.map((p) => (
                      <td className="p-5 text-muted" key={p.id}>
                        {value(p)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <div className="grid gap-5 md:grid-cols-2">
        <section className="card p-6">
          <BookOpen className="text-accent" aria-hidden="true" />
          <h2 className="mt-4 text-h3 font-semibold">
            Study towards your exam
          </h2>
          <p className="mt-3 text-muted">
            JAMB, WAEC and NECO are learning pathways, rather than separate
            packages to buy. Availability follows approved content; gaps are
            shown honestly.
          </p>
          <Link href="/app/pathways" className="link-inline mt-4 inline-block">
            Explore available pathways
          </Link>
        </section>
        <section className="card p-6">
          <School className="text-accent" aria-hidden="true" />
          <h2 className="mt-4 text-h3 font-semibold">
            Learning with a school?
          </h2>
          <p className="mt-3 text-muted">
            Personal plans are separate from school licences and assigned
            activities. Your school’s seats, term and permissions are managed
            independently.
          </p>
          <Link
            href="/app/institutional"
            className="link-inline mt-4 inline-block"
          >
            View school access
          </Link>
        </section>
      </div>
      <p className="text-body-sm text-muted">
        Existing Lifetime, exam-season and legacy grants, valid access codes and
        legitimate pending orders remain recognized. They are not offered for
        new purchase in this preview. History stays available when time-limited
        access ends. No new AI capability or trusted cohort assessment is
        included.
      </p>
    </div>
  );
}
