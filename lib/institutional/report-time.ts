/** Always WAT, independent of the teacher device's timezone. */
export function reportTime(raw: string | null): string {
  if (!raw) return "No submission";
  const date = new Date(raw);
  if (!Number.isFinite(date.getTime())) return "Time unavailable";
  return (
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Lagos",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).format(date) + " WAT"
  );
}
