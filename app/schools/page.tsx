import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  Check,
  ClipboardCheck,
  LockKeyhole,
  School,
  Users,
} from "lucide-react";
import { Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { schoolPreviewEnabled } from "@/lib/school-demo-http";
import { DemoForm } from "./demo-form";
import "./schools.css";

export const dynamic = "force-dynamic";
const description =
  "Teacher-led formative revision, worked explanations and private cohort progress reporting. Explore a staff demonstration and an optional, agreed school pilot.";
export const metadata: Metadata = {
  title: "Exam revision for Nigerian secondary schools",
  description,
  robots: { index: false, follow: false },
  alternates: { canonical: null },
  openGraph: { title: "AeroLearn for schools", description, images: [] },
  twitter: { title: "AeroLearn for schools", description, images: [] },
};
const benefits = [
  {
    number: "01",
    who: "For school leaders",
    title: "A clearly scoped start.",
    body: "Agree the subject, cohort, seat allocation and term before activation. School licensing uses manually approved terms, with visible seat usage and expiry.",
    icon: School,
  },
  {
    number: "02",
    who: "For teachers",
    title: "See the work that’s done.",
    body: "Review assigned formative activities, completion, pending work and latest submissions for your assigned cohorts. Progress uses submitted work and learner aliases.",
    icon: Users,
  },
  {
    number: "03",
    who: "For students",
    title: "Go back to the working.",
    body: "Complete a revision activity, submit answers and return to the result and worked explanations. Saved history makes the next conversation with a teacher more useful.",
    icon: BookOpen,
  },
];
export default function SchoolsPage() {
  if (!schoolPreviewEnabled()) notFound();
  return (
    <div className="schools-page bg-background text-foreground">
      <div className="border-b border-hairline bg-surface-sunken px-5 py-2.5 text-center text-caption text-muted">
        Partnership preview · Staff demonstrations and pilots are subject to
        approval
      </div>
      <header className="border-b border-hairline bg-surface">
        <div className="container-page flex min-h-20 items-center justify-between gap-3 py-3">
          <Link href="/" aria-label="AeroLearn home">
            <Logo />
          </Link>
          <nav
            aria-label="Schools"
            className="hidden items-center gap-8 text-body-sm font-semibold lg:flex"
          >
            <a href="#approach">Our approach</a>
            <a href="#walkthrough">Staff walkthrough</a>
            <a href="#questions">Questions</a>
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <a href="#demonstration" className="schools-small-cta">
              Staff demo <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </header>
      <main id="main">
        <section className="schools-hero" aria-labelledby="schools-heading">
          <div className="container-page grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.18fr_1fr] lg:gap-16 lg:py-24">
            <div>
              <p className="schools-eyebrow">
                <span aria-hidden="true" /> AeroLearn for schools
              </p>
              <h1
                id="schools-heading"
                className="mt-6 max-w-2xl font-display text-[2.625rem] font-extrabold leading-[1.07] tracking-[-0.035em] sm:text-[3.5rem] lg:text-[3.75rem]"
              >
                Exam revision for Nigerian secondary schools
                <span className="text-[#FFA176]">.</span>
              </h1>
              <p className="mt-6 max-w-xl text-body-lg text-[#C7D2EA]">
                Give revision a clear rhythm: assigned formative activities,
                worked explanations and a shared view of what learners have
                completed.
              </p>
              <a href="#demonstration" className="schools-hero-cta mt-8">
                Request a staff demonstration{" "}
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </a>
              <p className="mt-4 text-caption text-[#C7D2EA]">
                Start with a staff conversation. No student details needed.
              </p>
              <a
                href="#approach"
                className="mt-10 inline-flex items-center gap-2 text-body-sm text-[#E4EAF7] underline-offset-4 hover:underline"
              >
                A closer look at the approach{" "}
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
            <div className="schools-workflow">
              <div className="flex items-center justify-between gap-4 border-b border-[#DDE4F2] pb-5">
                <span className="text-caption font-semibold uppercase tracking-widest text-[#4A5570]">
                  A revision cycle
                </span>
                <BookOpen
                  aria-hidden="true"
                  className="h-5 w-5 text-[#1B3C8C]"
                />
              </div>
              <h2 className="mt-6 font-display text-[1.625rem] font-extrabold leading-tight tracking-tight text-[#101A33]">
                From assigned work
                <br />
                to a useful conversation.
              </h2>
              <ol className="mt-8 space-y-1">
                {[
                  [
                    "01",
                    "A focused activity",
                    "Teacher agrees the topic; an operator assigns the material.",
                  ],
                  [
                    "02",
                    "An explanation to revisit",
                    "Learner submits and reviews the working.",
                  ],
                  [
                    "03",
                    "A clearer next step",
                    "Teacher checks verified completion and progress.",
                  ],
                ].map(([n, title, body]) => (
                  <li key={n} className="flex gap-4 py-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#CBD5E8] font-mono text-caption text-[#1B3C8C]">
                      {n}
                    </span>
                    <div>
                      <h3 className="text-body font-bold text-[#101A33]">
                        {title}
                      </h3>
                      <p className="mt-1 text-body-sm text-[#4A5570]">{body}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <p className="mt-5 border-t border-[#DDE4F2] pt-5 text-caption text-[#4A5570]">
                Illustrative workflow · No learner data or performance claims
              </p>
            </div>
          </div>
          <div className="border-t border-white/15">
            <div className="container-page grid gap-4 py-6 text-body-sm font-medium text-[#E4EAF7] sm:grid-cols-3">
              {[
                "Teacher-led revision",
                "Fixed worked explanations",
                "Private cohort reporting",
              ].map((text) => (
                <p key={text} className="flex items-center gap-3">
                  <Check
                    className="h-4 w-4 shrink-0 text-[#FFA176]"
                    aria-hidden="true"
                  />
                  {text}
                </p>
              ))}
            </div>
          </div>
        </section>

        <section
          id="approach"
          className="container-page scroll-mt-8 py-16 sm:py-24"
          aria-labelledby="approach-heading"
        >
          <div className="grid gap-6 lg:grid-cols-2 lg:gap-16">
            <p className="eyebrow">A practical addition to revision</p>
            <div>
              <h2 id="approach-heading" className="text-h1 sm:text-display">
                Keep teaching at the centre.
              </h2>
              <p className="mt-5 text-body-lg text-muted">
                AeroLearn supports a focused revision routine alongside your
                existing teaching. The school chooses the topic; the work and
                the follow-up stay visible.
              </p>
            </div>
          </div>
          <div className="mt-12 grid gap-8 border-t border-hairline pt-10 md:grid-cols-3 md:gap-10">
            {benefits.map(({ number, who, title, body, icon: Icon }) => (
              <article key={number}>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-caption text-subtle">
                    {number} /
                  </span>
                  <Icon className="h-6 w-6 text-brand" aria-hidden="true" />
                </div>
                <p className="mt-7 text-caption font-semibold text-accent">
                  {who}
                </p>
                <h3 className="mt-2 text-h3">{title}</h3>
                <p className="mt-4 text-body-sm text-muted">{body}</p>
              </article>
            ))}
          </div>
        </section>

        <section
          className="border-y border-hairline bg-surface"
          aria-labelledby="scope-heading"
        >
          <div className="container-page grid gap-10 py-14 sm:py-20 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
            <div>
              <p className="eyebrow">Built around a clear scope</p>
              <h2 id="scope-heading" className="mt-4 text-h1">
                The essentials,
                <br />
                with clear boundaries.
              </h2>
              <p className="mt-5 text-body text-muted">
                School access and reporting have their own controls. Existing
                personal subscriptions remain separate.
              </p>
            </div>
            <dl className="space-y-7">
              {[
                [
                  "School licensing",
                  "School-specific seat pools, expiring single-use access codes and term expiry tracking. Payment approval and activation stay manual; renewal requires a new approval.",
                ],
                [
                  "Assigned formative activities",
                  "Cohort activities with server-validated submissions and completion records. Timed practice is formative revision, not a certified or shared trusted assessment.",
                ],
                [
                  "Worked review",
                  "Results, fixed explanations and saved learner history for supported question sets. The topic and available material are checked before the walkthrough.",
                ],
                [
                  "Teacher progress reporting",
                  "Assigned-cohort completion, pending activities and last submissions. Subject performance appears only where verified results support it; no public rankings.",
                ],
              ].map(([title, body]) => (
                <div
                  key={title}
                  className="border-b border-hairline pb-7 last:border-0 last:pb-0"
                >
                  <dt className="text-h4">{title}</dt>
                  <dd className="mt-2 text-body-sm text-muted">{body}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section
          id="walkthrough"
          className="container-page scroll-mt-8 py-16 sm:py-24"
          aria-labelledby="walkthrough-heading"
        >
          <div className="max-w-2xl">
            <p className="eyebrow">Start small. Decide together.</p>
            <h2
              id="walkthrough-heading"
              className="mt-4 text-h1 sm:text-display"
            >
              First, a staff walkthrough.
            </h2>
            <p className="mt-5 text-body-lg text-muted">
              A proposed 15-minute session around one subject. We check the
              available activity and device setup with your staff before
              involving students.
            </p>
          </div>
          <ol className="mt-10 grid gap-0 overflow-hidden rounded-2xl border border-hairline bg-surface md:grid-cols-3">
            {[
              [
                "01",
                "Choose the focus",
                "Tell us the revision topic and how you currently check completion. No learner list is needed.",
              ],
              [
                "02",
                "Walk through the work",
                "See a supported activity, submit a sample answer, open its worked explanation and review the saved result.",
              ],
              [
                "03",
                "Agree the next step",
                "Decide whether a small pilot fits. A demonstration request creates no purchase, booking or commitment.",
              ],
            ].map(([n, title, body]) => (
              <li
                key={n}
                className="border-b border-hairline p-7 last:border-0 md:border-b-0 md:border-r"
              >
                <span className="font-mono text-caption text-accent">{n}</span>
                <h3 className="mt-5 text-h3">{title}</h3>
                <p className="mt-3 text-body-sm text-muted">{body}</p>
              </li>
            ))}
          </ol>
          <aside className="mt-8 flex items-start gap-4 rounded-xl border border-hairline p-6 sm:p-8">
            <ClipboardCheck
              className="mt-1 h-6 w-6 shrink-0 text-brand"
              aria-hidden="true"
            />
            <div>
              <h3 className="text-h4">An optional, agreed school pilot</h3>
              <p className="mt-2 max-w-3xl text-body-sm text-muted">
                If there’s a fit, we agree one subject, cohort, dates, seat
                limit and support owner. School and AeroLearn approval, privacy
                arrangements and review of the exact learning material come
                before onboarding. There is no approved school price or
                automatic renewal.
              </p>
            </div>
          </aside>
        </section>

        <section
          id="questions"
          className="border-t border-hairline bg-surface-sunken"
          aria-labelledby="questions-heading"
        >
          <div className="container-page grid gap-8 py-14 sm:py-20 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
            <div>
              <p className="eyebrow">Before we meet</p>
              <h2 id="questions-heading" className="mt-4 text-h1">
                A few useful answers.
              </h2>
            </div>
            <div>
              {[
                [
                  "Is school AI part of the offer?",
                  "No. School AI and external AI execution remain disabled. The proposed school workflow uses fixed material and worked explanations. Shared trusted cohort assessments also remain disabled.",
                ],
                [
                  "Which subjects can we demonstrate?",
                  "We confirm a supported question set and its explanations before the session. Availability varies by subject and exam. Original Mathematics draft content stays unpublished until qualified teacher approval.",
                ],
                [
                  "Is this an official exam-board product?",
                  "No. AeroLearn is not affiliated with WAEC, NECO or JAMB. Exam names describe revision goals; there are no guarantees of marks or examination results.",
                ],
                [
                  "What devices or student details do we need?",
                  "The staff demonstration needs no student information. We check your intended browser, screen and connection before any pilot. Offline access and replacement of an existing CBT system are not part of this proposal.",
                ],
              ].map(([q, a]) => (
                <details
                  key={q}
                  className="group border-b border-hairline py-5 first:pt-0"
                >
                  <summary className="cursor-pointer text-body font-semibold marker:text-accent">
                    {q}
                  </summary>
                  <p className="mt-4 text-body-sm text-muted">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section
          id="demonstration"
          className="container-page scroll-mt-8 py-16 sm:py-24"
          aria-labelledby="demo-heading"
        >
          <div className="grid items-start gap-10 lg:grid-cols-2 lg:gap-20">
            <div>
              <p className="eyebrow">One subject. One conversation.</p>
              <h2 id="demo-heading" className="mt-4 text-h1 sm:text-display">
                Let’s find your
                <br />
                starting point.
              </h2>
              <p className="mt-5 max-w-md text-body-lg text-muted">
                For principals, school administrators and teachers exploring a
                more focused revision routine.
              </p>
              <div className="mt-8 flex items-start gap-3 text-body-sm text-muted">
                <LockKeyhole
                  className="mt-1 h-5 w-5 shrink-0 text-brand"
                  aria-hidden="true"
                />
                <p className="max-w-sm">
                  Only adult staff details belong here. Please don’t include
                  student names, contacts, work, photos or rosters.
                </p>
              </div>
              <div
                id="request-privacy"
                className="mt-10 scroll-mt-8 border-t border-hairline pt-6"
              >
                <h3 className="text-h4">How we handle this request</h3>
                <p className="mt-3 text-body-sm text-muted">
                  This dry-run preview saves test requests for private review by
                  AeroLearn’s authorized operators. It does not send email or
                  contact your school. Request details are excluded from review
                  after 30 days and deleted during operator maintenance;
                  deletion is also available sooner. No marketing list, student
                  record or new analytics is created.
                </p>
                <p className="mt-3 text-body-sm text-muted">
                  The owner must approve the inbox, follow-up process and
                  privacy arrangements before real requests open. For this
                  preview, use synthetic details only. See the{" "}
                  <Link
                    href="/legal/privacy"
                    className="underline underline-offset-2"
                  >
                    general privacy policy
                  </Link>{" "}
                  for the wider platform.
                </p>
              </div>
            </div>
            <DemoForm />
          </div>
        </section>
      </main>
      <footer className="border-t border-hairline bg-surface">
        <div className="container-page flex flex-col gap-6 py-8 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Logo size="sm" />
            <p className="mt-3 text-caption text-muted">
              Teacher-led revision. A considered next step.
            </p>
          </div>
          <nav
            aria-label="Schools footer"
            className="flex flex-wrap gap-5 text-body-sm text-muted"
          >
            <a href="#demonstration">Staff demonstration</a>
            <Link href="/legal/privacy">Privacy</Link>
            <Link href="/legal/terms">Terms</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
