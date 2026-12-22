# AeroLearn AI Role, Boundaries, and Build Priority

> **Status:** Intended product split and engineering guardrail — **not** a claim that every capability below is currently live.

## Core Principle

For AeroLearn, the AI's main job is to **teach, explain mistakes, and help students know what to study next**. It **must not** run the exam or decide who gets access.

## For Students

- **Tutor:** Explain topics step by step at the student's level, using examples and follow-up questions. For JAMB, stick to the official syllabus and the subjects they selected.
- **Study coach:** Use practice history to spot weak topics, then suggest a short lesson and targeted questions. For WAEC and NECO, use recurring topics from past questions AeroLearn has permission to use.
- **Practice maker:** Create original quizzes, flashcards, and exam-style questions. Label them **AI-generated practice**, never official past questions.
- **Answer explainer:** After submission, explain why the correct option works and where the student went wrong. **Don't give hints during a timed mock.**
- **Essay coach (Pro):** Give feedback on structure, grammar, and argument using a rubric. Treat the score as **guidance, not an official grade**.

## Behind the Scenes

- **Lesson builder:** Turn syllabus objectives into draft lessons, worked examples, and quick checks.
- **Content reviewer:** Flag unclear explanations, duplicate questions, and possible wrong answers before new content goes live. **AI review isn't teacher approval.**
- **School and admin support:** Summarize common weak topics for authorized staff and flag failed content imports. **It doesn't grant access, contact schools, or handle payments.**

## What Stays in Normal (Deterministic) Code

- Subject eligibility
- Mock assembly from cleared question banks
- Timers
- Objective marking
- Saved results
- Plan limits and the target of **two free mocks per week**

**Availability rule:** Students must still be able to finish a mock if the AI goes down.

## Build Priority

Prioritize the core learning loop in this order before adding more AI features:

1. **Syllabus lessons**
2. **Practice**
3. **Worked review**
4. **Weak-topic recommendations**
