/** A profile row (or a saved class) does not mean learning setup is finished. */
const VALID_EXAM_BOARDS = new Set(["JAMB", "WAEC", "NECO"])

export function needsLearningSetup(profile: Record<string, unknown> | null | undefined): boolean {
  if (profile?.role === "admin") return false
  if (profile?.onboardingCompleted !== true) return true
  if (!["school", "exam", "self_learning"].includes(String(profile.learningMode))) return true
  if (!Array.isArray(profile.subjects) || !profile.subjects.some(s => typeof s === "string" && s.trim())) return true
  if (profile.learningMode === "school" && !profile.classLevel) return true
  if (profile.learningMode === "exam") {
    const hasExamType = typeof profile.examType === "string" && profile.examType.trim().length > 0
    const hasExamBoards =
      Array.isArray(profile.examBoards) &&
      profile.examBoards.some((b) => typeof b === "string" && VALID_EXAM_BOARDS.has(b))
    if (!hasExamType && !hasExamBoards) return true
  }
  return false
}
