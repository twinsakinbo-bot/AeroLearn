"use client";
import Link from "next/link";
import { useTeachingSchools } from "@/lib/institutional/use-teaching";
import CohortProgress from "./cohort-report";
import OperatorSetup from "./operator-setup";
export default function TeacherPanel() {
  const { schools, school, setSchool, context, loading, error, refresh } =
    useTeachingSchools();
  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-6">
      <header>
        <h1 className="text-2xl font-bold">Cohort progress</h1>
        <p className="mt-2 text-muted">
          Assigned activities and server-recorded participation. No rankings, AI
          scoring or class exports.
        </p>
      </header>
      <section className="card space-y-3 p-4">
        <label htmlFor="teacher-school" className="field-label">
          School
        </label>
        <select
          id="teacher-school"
          className="select-premium"
          value={school}
          onChange={(e) => setSchool(e.target.value)}
        >
          <option value="">Select a school</option>
          {schools.map((s) => (
            <option value={s.id} key={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <button className="btn-secondary" onClick={refresh}>
          Refresh access
        </button>
      </section>
      {loading && (
        <p role="status" className="card p-4">
          Loading assigned school context…
        </p>
      )}
      {error && (
        <p role="alert" className="card border-danger p-4 text-danger">
          {error}
        </p>
      )}
      {!loading && !error && !schools.length && (
        <p className="card p-4">
          No active school membership or assigned cohort is available.
        </p>
      )}
      {context?.role === "learner" && (
        <section className="card space-y-3 p-4">
          <h2 className="font-semibold">Your assigned activities</h2>
          <p>
            Teacher reports are restricted to assigned staff. You can open your
            own activities and worked review.
          </p>
          <Link
            className="btn-primary"
            href={`/app/institutional/activities?institution=${school}`}
          >
            Open my activities
          </Link>
        </section>
      )}
      {context &&
        (context.role === "teacher" || context.role === "school_admin") && (
          <CohortProgress key={school} school={school} context={context} />
        )}
      {context?.operator && (
        <Link
          href="/app/institutional/ai-costs"
          className="btn-secondary inline-flex"
        >
          Internal AI costs
        </Link>
      )}
      {context?.operator && (
        <OperatorSetup
          key={school}
          school={school}
          context={context}
          onCreated={refresh}
        />
      )}
      {context && context.operator && !context.role && (
        <p className="text-sm text-muted">
          Operator access permits activity setup. Teacher progress requires a
          separate live staff membership and cohort assignment.
        </p>
      )}
    </div>
  );
}
