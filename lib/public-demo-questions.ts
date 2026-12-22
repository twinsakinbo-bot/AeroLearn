// These intentionally public practice samples are not linked to the student question bank.
export interface DemoQuestion {
  id: string
  subject: string
  question: string
  options: string[]
  correct: number
  explanation: string
}

export const DEMO_QUESTIONS: DemoQuestion[] = [
  {
    id: "demo-1",
    subject: "JAMB-style practice · Mathematics",
    question: "If a polynomial p(x) is divided by (x − a), the remainder is…",
    options: ["p(a)", "−p(a)", "a", "0"],
    correct: 0,
    explanation: "By the Remainder Theorem, dividing p(x) by (x − a) leaves p(a).",
  },
  {
    id: "demo-2",
    subject: "WAEC-style practice · Chemistry",
    question: "Which of the following is an inert gas?",
    options: ["Chlorine", "Nitrogen", "Argon", "Oxygen"],
    correct: 2,
    explanation: "Argon is a noble gas — a full outer shell makes it chemically inert.",
  },
]
