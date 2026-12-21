/** Describe the last saved ALOC result without inferring current job state. */
export function describeAlocAutomation(last: Record<string, unknown>) {
  if (typeof last.status !== "string" || !last.status.trim()) return "No saved ALOC refresh result."
  const time = typeof last.at === "string" ? Date.parse(last.at) : NaN
  const at = Number.isFinite(time) ? new Date(time).toISOString() : "time unavailable"
  const status = last.status === "done" ? "completed" : last.status === "failed" ? "failed" : "status unavailable"
  const paper = [last.examType, last.subject, last.year]
    .filter((part) => (typeof part === "string" && part.trim()) || (typeof part === "number" && Number.isInteger(part)))
    .join(" ")
  const count = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0
  return `Last saved attempt (${at})${paper ? " for " + paper : ""}: ${status}; ${count(last.imported)} imported, ${count(last.removedByReview)} removed by review.`
}
