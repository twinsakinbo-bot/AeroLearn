"use client";
import { useRef, useState } from "react";
import { ArrowRight, Check, LockKeyhole } from "lucide-react";
import {
  STAFF_ROLES,
  validateDemoFields,
  type FieldErrors,
} from "@/lib/school-demo-contract";

export function DemoForm() {
  const [state, setState] = useState<"idle" | "saving" | "error" | "success">(
    "idle",
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState("");
  const id = useRef("");
  const busy = useRef(false);
  const result = useRef<HTMLDivElement>(null);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const valid = validateDemoFields({
      ...data,
      adult_staff: data.adult_staff === "on",
    });
    setErrors(valid.errors);
    if (!valid.fields) {
      setState("error");
      setMessage("Check the highlighted fields.");
      const first = Object.keys(valid.errors)[0];
      (form.elements.namedItem(first) as HTMLElement | null)?.focus();
      return;
    }
    busy.current = true;
    setState("saving");
    setMessage("");
    id.current ||= crypto.randomUUID();
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch("/api/schools/demo-requests", {
        method: "POST",
        cache: "no-store",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...valid.fields,
          website: data.website || "",
          request_id: id.current,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setErrors(payload.fields || {});
        setState("error");
        setMessage(
          payload.error ||
            "We could not confirm the save. Please retry; no email has been sent.",
        );
        return;
      }
      if (payload.mode !== "dry-run" || payload.id !== id.current)
        throw Error("receipt");
      form.reset();
      setState("success");
      // The live region announces the change; focus also makes it easy to find after keyboard submission.
      requestAnimationFrame(() => result.current?.focus());
    } catch {
      setState("error");
      setMessage(
        "We could not confirm the save. Check your connection and retry with the same details. No email has been sent.",
      );
    } finally {
      window.clearTimeout(timeout);
      busy.current = false;
    }
  }
  const error = (field: keyof FieldErrors) =>
    errors[field] ? (
      <p id={`${field}-error`} className="mt-2 text-caption text-danger">
        {errors[field]}
      </p>
    ) : null;
  return (
    <div className="rounded-2xl border border-hairline bg-surface p-6 shadow-sm sm:p-8">
      {state === "success" ? (
        <div
          ref={result}
          tabIndex={-1}
          role="status"
          className="py-8 outline-none"
        >
          <span className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-full bg-brand/10 text-brand">
            <Check aria-hidden="true" />
          </span>
          <h3 className="text-h2">Preview request saved</h3>
          <p className="mt-4 text-body text-muted">
            Your test details are in the private operator queue. No email has
            been sent and no demonstration has been booked.
          </p>
          <p className="mt-3 text-body-sm text-muted">
            Live requests will open only after AeroLearn approves the inbox and
            communication process.
          </p>
          <button
            type="button"
            onClick={() => {
              id.current = "";
              setState("idle");
            }}
            className="btn-secondary mt-6"
          >
            Back to the form
          </button>
        </div>
      ) : (
        <form
          noValidate
          onSubmit={submit}
          onChange={() => {
            if (!busy.current) id.current = "";
          }}
          aria-label="Staff demonstration request"
          aria-describedby="demo-privacy demo-preview"
          aria-busy={state === "saving"}
        >
          <h3 className="text-h3">Request a staff demonstration</h3>
          <p id="demo-preview" className="mt-2 text-body-sm text-muted">
            Preview only. Use synthetic school and staff details to test this
            form.
          </p>
          <fieldset disabled={state === "saving"} className="mt-7 space-y-5">
            <legend className="sr-only">Adult school staff details</legend>
            <div>
              <label htmlFor="school" className="field-label">
                School name <span className="text-muted">(required)</span>
              </label>
              <input
                id="school"
                name="school"
                required
                minLength={2}
                maxLength={160}
                autoComplete="organization"
                className="input-premium"
                placeholder="Your school"
                aria-invalid={!!errors.school}
                aria-describedby={errors.school ? "school-error" : undefined}
              />
              {error("school")}
            </div>
            <div>
              <label htmlFor="role" className="field-label">
                Your staff role <span className="text-muted">(required)</span>
              </label>
              <select
                id="role"
                name="role"
                required
                className="input-premium"
                defaultValue=""
                aria-invalid={!!errors.role}
                aria-describedby={errors.role ? "role-error" : undefined}
              >
                <option value="" disabled>
                  Select your role
                </option>
                {Object.entries(STAFF_ROLES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              {error("role")}
            </div>
            <div>
              <label htmlFor="email" className="field-label">
                Institutional email{" "}
                <span className="text-muted">(required)</span>
              </label>
              <input
                id="email"
                name="email"
                type="email"
                required
                maxLength={200}
                autoComplete="email"
                className="input-premium"
                placeholder="staff@school.example.invalid"
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? "email-error" : "email-hint"}
              />
              <p id="email-hint" className="mt-2 text-caption text-muted">
                Your school’s work address, not a student or personal mailbox.
              </p>
              {error("email")}
            </div>
            <div>
              <label htmlFor="preferred_time" className="field-label">
                Preferred time{" "}
                <span className="font-normal text-muted">(optional)</span>
              </label>
              <input
                id="preferred_time"
                name="preferred_time"
                type="datetime-local"
                className="input-premium min-w-0"
                aria-invalid={!!errors.preferred_time}
                aria-describedby={
                  errors.preferred_time
                    ? "preferred_time-error time-hint"
                    : "time-hint"
                }
              />
              <p id="time-hint" className="mt-2 text-caption text-muted">
                West Africa Time (Lagos, UTC+1). A preference, not a booking.
              </p>
              {error("preferred_time")}
            </div>
            <div>
              <label className="flex items-start gap-3 text-body-sm text-muted">
                <input
                  name="adult_staff"
                  type="checkbox"
                  required
                  className="mt-1 h-5 w-5 shrink-0 accent-[rgb(var(--color-primary))]"
                  aria-invalid={!!errors.adult_staff}
                  aria-describedby={
                    errors.adult_staff ? "adult_staff-error" : undefined
                  }
                />
                <span>
                  I am adult school staff. I have included no student
                  information.
                </span>
              </label>
              {error("adult_staff")}
            </div>
            <div hidden aria-hidden="true">
              <label htmlFor="website">Website</label>
              <input
                id="website"
                name="website"
                tabIndex={-1}
                autoComplete="off"
              />
            </div>
            <div role="alert">
              {state === "error" && (
                <p className="text-body-sm text-danger">{message}</p>
              )}
            </div>
            <button
              type="submit"
              className="btn-primary w-full"
              disabled={state === "saving"}
            >
              {state === "saving"
                ? "Saving preview request…"
                : "Request a staff demonstration"}
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          </fieldset>
          <p
            id="demo-privacy"
            className="mt-5 flex items-start gap-2 text-caption text-muted"
          >
            <LockKeyhole
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>
              Private operator review only. No email, automatic reply, mailing
              list or account is created. Test details expire from review after
              30 days; operators can delete them sooner.{" "}
              <a
                href="#request-privacy"
                className="underline underline-offset-2"
              >
                How we handle this request
              </a>
              .
            </span>
          </p>
          <noscript>
            <p className="mt-4 text-body-sm text-muted">
              JavaScript is required for this preview form. Nothing is submitted
              without it.
            </p>
          </noscript>
        </form>
      )}
    </div>
  );
}
