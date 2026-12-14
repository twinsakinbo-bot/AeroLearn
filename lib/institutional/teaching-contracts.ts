import { isUuid } from "./contracts";
export interface TeachingChoice {
  id: string;
  name: string;
}
export interface TeachingProgram {
  id: string;
  cohort_id: string;
  term_id: string;
  opens_at: string;
  closes_at: string;
}
export interface TeachingContext {
  operator: boolean;
  role?: "school_admin" | "teacher" | "learner" | null;
  institutions?: TeachingChoice[];
  cohorts?: TeachingChoice[];
  programs?: TeachingProgram[];
  terms?: {
    id: string;
    cohort_id: string;
    starts_at: string;
    ends_at: string;
  }[];
}
export interface ReportActivity {
  id: string;
  slot: number;
  title: string;
  version: number;
  subject: string;
  exam: string;
  kind: "formative";
  question_count: number;
}
export interface Completion {
  activity_id: string;
  slot: number;
  completed: boolean;
  submitted_at: string | null;
  score: number | null;
  total: number | null;
}
export interface LearnerProgress {
  id: string;
  alias: string;
  enrolled_at: string;
  current_enrollment: boolean;
  invited: boolean;
  activated: boolean;
  currently_activated: boolean;
  active: boolean;
  completed_count: number;
  last_submission_at: string | null;
  activities: Completion[];
}
export interface CohortReport {
  last_submission_at: string | null;
  program: TeachingProgram & { created_at: string };
  kind: "formative";
  trusted_performance: null;
  timezone: "Africa/Lagos";
  period: { day: string | null; starts_at: string; ends_at: string };
  counts: {
    enrolled: number;
    currently_enrolled: number;
    withdrawn: number;
    invited: number;
    invitation_not_recorded: number;
    activated: number;
    currently_activated: number;
    active: number;
    completed_at_least_one: number;
    completed_exactly_one: number;
    completed_both: number;
    completed_both_current: number;
    completed_both_active: number;
    completed_none: number;
    pending_all: number;
    pending_current: number;
  };
  activities: ReportActivity[];
  subjects: {
    subject: string;
    submissions: number;
    learners: number;
    correct: number;
    items: number;
    percentage: number | null;
  }[];
  learners: LearnerProgress[];
  offset: number;
  limit: number;
  total: number;
}
export interface AssignedActivity {
  id: string;
  program_id: string;
  slot: number;
  version: number;
  title: string;
  exam: string;
  subject: string;
  kind: "formative";
  question_count: number;
  opens_at: string;
  closes_at: string;
  attempt_id: string | null;
  submitted_at: string | null;
  score: number | null;
  total: number | null;
  status: "assigned" | "started" | "completed" | "closed";
  can_start: boolean;
}
export interface ActivityQuestion {
  id: string;
  question: string;
  exam: string;
  subject: string;
  source: string;
  options: Record<"A" | "B" | "C" | "D", string>;
  correctAnswer?: string;
  explanation?: string;
}
export interface ActivityReview {
  attempt_id: string;
  activity_id: string;
  title: string;
  version: number;
  subject: string;
  kind: "formative";
  score: number;
  total: number;
  submitted_at: string;
  questions: ActivityQuestion[];
  answers: Record<string, string>;
}
export interface ActivityStart {
  id: string;
  completed: boolean;
  result?: ActivityReview;
  title?: string;
  version?: number;
  kind?: "formative";
  subject?: string;
  closes_at?: string;
  questions?: ActivityQuestion[];
}
export interface EligibleQuestion {
  id: string;
  question: string;
  subject: string;
  source: string;
  exam: string;
}
export type TeachingCommand =
  | {
      institution_id: string;
      action: "create_program";
      payload: {
        id: string;
        term_id: string;
        opens_at: string;
        closes_at: string;
        activities: { title: string; question_ids: string[] }[];
      };
    }
  | {
      institution_id: string;
      action: "record_invitation";
      payload: { program_id: string; alias: string };
    }
  | {
      institution_id: string;
      action: "start";
      payload: { activity_id: string; request_id: string };
    }
  | {
      institution_id: string;
      action: "submit";
      payload: {
        attempt_id: string;
        answers: Record<string, "A" | "B" | "C" | "D">;
      };
    }
  | {
      institution_id: string;
      action: "review";
      payload: { attempt_id: string };
    };
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: Record<string, unknown>, keys: string[]) =>
  Object.keys(v).length === keys.length &&
  keys.every((k) => Object.prototype.hasOwnProperty.call(v, k));
const text = (v: unknown, max: number) =>
  typeof v === "string" &&
  v.trim().length > 0 &&
  v.length <= max &&
  !/[\x00-\x1f]/.test(v);
const date = (v: unknown) =>
  typeof v === "string" &&
  /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(v) &&
  Number.isFinite(Date.parse(v));
export function parseTeachingCommand(v: unknown): TeachingCommand | null {
  if (
    !object(v) ||
    !exact(v, ["institution_id", "action", "payload"]) ||
    !isUuid(v.institution_id) ||
    !object(v.payload)
  )
    return null;
  const p = v.payload;
  let valid = false;
  switch (v.action) {
    case "create_program":
      valid =
        exact(p, ["id", "term_id", "opens_at", "closes_at", "activities"]) &&
        isUuid(p.id) &&
        isUuid(p.term_id) &&
        date(p.opens_at) &&
        date(p.closes_at) &&
        Array.isArray(p.activities) &&
        p.activities.length === 2 &&
        p.activities.every(
          (a) =>
            object(a) &&
            exact(a, ["title", "question_ids"]) &&
            text(a.title, 100) &&
            Array.isArray(a.question_ids) &&
            a.question_ids.length >= 5 &&
            a.question_ids.length <= 8 &&
            a.question_ids.every((id) => text(id, 200)) &&
            new Set(a.question_ids).size === a.question_ids.length,
        );
      break;
    case "record_invitation":
      valid =
        exact(p, ["program_id", "alias"]) &&
        isUuid(p.program_id) &&
        typeof p.alias === "string" &&
        /^[A-Za-z0-9_-]{2,40}$/.test(p.alias);
      break;
    case "start":
      valid =
        exact(p, ["activity_id", "request_id"]) &&
        isUuid(p.activity_id) &&
        isUuid(p.request_id);
      break;
    case "review":
      valid = exact(p, ["attempt_id"]) && isUuid(p.attempt_id);
      break;
    case "submit":
      valid =
        exact(p, ["attempt_id", "answers"]) &&
        isUuid(p.attempt_id) &&
        object(p.answers) &&
        Object.keys(p.answers).length <= 8 &&
        Object.entries(p.answers).every(
          ([k, a]) =>
            text(k, 200) &&
            ["A", "B", "C", "D"].includes(String(a)) &&
            typeof a === "string",
        );
      break;
  }
  return valid ? (v as TeachingCommand) : null;
}
