# Contributing to AeroLearn

Thank you for helping maintain AeroLearn. The maintainers welcome useful, reproducible bug reports, documentation corrections and focused pull requests.

## Before making a change

1. Search [existing issues](https://github.com/twinsakinbo-bot/AeroLearn/issues) and [pull requests](https://github.com/twinsakinbo-bot/AeroLearn/pulls) for related work. For a substantial feature, discuss the scope in an issue first.
2. Fork the repository and create a branch from `main`; use a focused change and descriptive commits.
3. Read the [README](README.md), [security policy](SECURITY.md), [community standards](CODE_OF_CONDUCT.md), and [license scope](LICENSE-SCOPE.md).

Useful starting areas:

- Accessibility, mobile usability and performance on low-spec devices.
- Reliable practice, progress tracking, scoring and local-first desktop behavior.
- Regression tests for authorization, database policies, license redemption and AI limits.
- Setup documentation, error messages, and synthetic test fixtures.

## Local development and verification

Use Node.js 22 or newer and npm 10 or newer, as documented in [README.md](README.md). Follow [SUPABASE_SETUP.md](SUPABASE_SETUP.md) with disposable Auth, Storage and PostgreSQL resources. Copy `.env.example` to `.env.local` with development-only configuration; never commit credentials. Use synthetic learners, classes, payments, exam attempts and question fixtures. Do not connect to production or trigger real emails, payment or AI requests.

Run applicable checks before submitting:

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npm run test:http
npm run desktop:check
```
For database work, run `npm run test:db:local` with Docker against the isolated PostgreSQL fixture and follow the README for disposable Supabase policy checks. The existing CI also builds the desktop UI. Do not use a live database for tests.

If a check cannot be run, say which check and why, and provide relevant alternative evidence. Do not claim a test passed unless it actually ran successfully.

For learner-facing work, use original synthetic question fixtures: never upload real student records, credentials, payment receipts or copied WAEC/NECO/JAMB questions. For changes to auth, payments, AI controls, or database policies, explain the trust boundaries and test them with disposable resources.

## Pull request checklist

- Describe the problem, change, and how to reproduce or verify it.
- Include tests when behavior changes. Update relevant docs and configuration examples.
- Keep change sets focused; do not commit generated build output, secrets, user data, or unrelated changes.
- Confirm you have the right to submit your contribution under the project's [Apache 2.0 code license](LICENSE), or clearly identify any separately licensed material and its provenance. Do not add content whose distribution rights you cannot establish.
- Review dependency additions for license compatibility, maintenance, and security. Avoid copying answer material, assets, or code from sources without the necessary permissions.
- Disclose AI-assisted changes when useful for review; contributors remain accountable for correctness, security and provenance. Automated or repetitive activity without substantive value is not welcome.

## Maintainer and review process

The primary maintainer is [@twinsakinbo-bot](https://github.com/twinsakinbo-bot). Maintainers review and triage issues, assess correctness/security/provenance, request changes, and decide what to merge. Passing CI is helpful but does not replace review. Release and production deployment decisions are separate from contribution review. No response time or merge is guaranteed.

Contributions and changes in behavior should reflect actual needs; repository popularity and engagement metrics must not be artificially inflated.
