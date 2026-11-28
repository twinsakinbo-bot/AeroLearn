/** Shared field validation; no provider, email, identity or database imports. */
export const STAFF_ROLES = {
  principal: "Principal / school leader",
  administrator: "School administrator",
  teacher: "Teacher / subject lead",
  other_staff: "Other adult school staff",
} as const;
export type StaffRole = keyof typeof STAFF_ROLES;
export type DemoFields = {
  school: string;
  role: StaffRole;
  email: string;
  preferred_time: string;
  adult_staff: true;
};
export type DemoSubmission = DemoFields & {
  request_id: string;
  website: string;
};
export type FieldErrors = Partial<Record<keyof DemoFields, string>>;
export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PERSONAL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.uk",
  "ymail.com",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "aol.com",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
  "mail.com",
]);
export function validateDemoFields(
  raw: Record<string, unknown>,
  now = Date.now(),
): { fields?: DemoFields; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const school =
    typeof raw.school === "string" ? raw.school.trim().replace(/ +/g, " ") : "";
  const email =
    typeof raw.email === "string" ? raw.email.trim().toLowerCase() : "";
  const preferred =
    typeof raw.preferred_time === "string" ? raw.preferred_time : "";
  if (school.length < 2 || school.length > 160 || /[\p{C}<>]/u.test(school))
    errors.school =
      "Enter a school name between 2 and 160 characters, without markup or line breaks.";
  if (
    typeof raw.role !== "string" ||
    !Object.prototype.hasOwnProperty.call(STAFF_ROLES, raw.role)
  )
    errors.role = "Choose your adult staff role.";
  const domain = email.split("@")[1];
  if (
    email.length > 200 ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(
      email,
    ) ||
    PERSONAL_DOMAINS.has(domain)
  )
    errors.email =
      "Use your institutional email address, rather than a personal mailbox.";
  if (
    raw.preferred_time !== undefined &&
    raw.preferred_time !== "" &&
    typeof raw.preferred_time !== "string"
  )
    errors.preferred_time =
      "Choose a preferred date and time, or leave it blank.";
  if (preferred) {
    const stamp = Date.parse(preferred + ":00+01:00");
    // Round-trip validation rejects impossible calendar dates rather than rolling them forward.
    const local = Number.isFinite(stamp)
      ? new Date(stamp + 3600000).toISOString().slice(0, 16)
      : "";
    if (
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(preferred) ||
      local !== preferred ||
      stamp <= now ||
      stamp > now + 90 * 86400000
    )
      errors.preferred_time =
        "Choose a future time within 90 days, in West Africa Time (UTC+1).";
  }
  if (raw.adult_staff !== true)
    errors.adult_staff =
      "Confirm that you are adult school staff and have included no student information.";
  if (Object.keys(errors).length) return { errors };
  return {
    fields: {
      school,
      role: raw.role as StaffRole,
      email,
      preferred_time: preferred,
      adult_staff: true,
    },
    errors,
  };
}
export function parseDemoSubmission(
  raw: unknown,
  now = Date.now(),
): { submission?: DemoSubmission; errors: FieldErrors } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return { errors: {} };
  const body = raw as Record<string, unknown>;
  const keys = [
    "request_id",
    "school",
    "role",
    "email",
    "preferred_time",
    "adult_staff",
    "website",
  ];
  if (
    Object.keys(body).some((k) => !keys.includes(k)) ||
    typeof body.request_id !== "string" ||
    !UUID.test(body.request_id) ||
    typeof body.website !== "string" ||
    body.website.length > 200
  )
    return { errors: {} };
  const valid = validateDemoFields(body, now);
  return {
    errors: valid.errors,
    submission: valid.fields
      ? { ...valid.fields, request_id: body.request_id, website: body.website }
      : undefined,
  };
}
export type DemoQueueEntry = {
  id: string;
  school: string;
  role: StaffRole;
  email: string;
  preferred_time: string | null;
  created_at: string;
  expires_at: string;
  mode: "dry-run";
};
export type DemoQueue = {
  requests: DemoQueueEntry[];
  has_more: boolean;
  mode: "dry-run";
};
