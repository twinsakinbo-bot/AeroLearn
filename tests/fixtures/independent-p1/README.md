# Independent P1 S01 assertions

Source QA commit: `a6c36081977aea93eec0d742969730f843d05195`, branch `qa/independent-p1-pr8-final-s01`, pinned application `52e4dcc5f301f002ef3ca50424f59d9020ee5d58`.

Failed evidence: [run 46193341994/job 141128900787](https://github.com/twinsakinbo-bot/AeroLearn/actions/runs/46193341994/job/141128900787).

- `p1-closed-gate.original.mjs.txt` is the exact original `tests/qa/p1-closed-gate.mjs`. SHA-256: `9a557aa3109a23108450a26ce5b600a77eef8dc0141bfa1b7358dda17a002968`.
- `independent-acceptance.original.yml.txt` is the exact original independent workflow. SHA-256: `ab319a627fc3fb4fad37165580578c899e0a7f8949c8ad890575d55e5a4f2c53`.
- Runnable `tests/qa/p1-closed-gate.mjs` remains byte-identical to the archived script. No assertions, regexes, flags, timeouts or browser behavior have been changed.

`node tests/qa/p1-closed-gate.mjs` reproduces the failure on the pinned application and must pass on the fixed application. It starts Next **dev** on loopback, uses a backend spy, checks actual visible DOM, four original flag configurations, disabled APIs and zero P1 traffic. It is intentionally run after production-build checks because both use `.next`.

The additional `tests/e2e/p1-disabled-pages.mjs` checks the production build, both widths, JS-on/off and a synthetic cached session, reload stability and request isolation. Its `--dev` mode captures the same scenarios before the fix. Evidence stage `before`/`after` changes output filenames only: every failure still produces a nonzero exit. It does not weaken or replace Dan's independent checks.
