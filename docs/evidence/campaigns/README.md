# P2-C synthetic campaign evidence

These are engineering verification artifacts, not independent acceptance or production approval. All accounts use reserved synthetic domains. The app runs on loopback 4340 against disposable local Supabase 59321. No outreach, provider calls, real payments or spending occurs.

`results.json` lists authenticated integration/browser groups, network assertions and preserved open gates. `invitation-{360,1280}-{light,dark}.png`, `account-{360,1280}-{light,dark}.png` and `administrator-{360,1280}-{light,dark}.png` provide the responsive theme matrix. `welcome-1280-light.png` shows the server-confirmed welcome; `expired-360-dark.png` shows Basic fallback and retained campaign history. Invitation inputs are masked; raw invitation tokens and contact details are not published.

Unit, migration, deterministic concurrency and original regression evidence is in the associated exact-commit GitHub Actions runs. Run commands and acceptance criteria are in [`../../p2-c-promotional-campaigns.md`](../../p2-c-promotional-campaigns.md).

Dan/OpenBot independent review remains pending. P2-A R38/L01/L09/L10, P2-B's ten partial criteria and its three production-security gates remain open, unchanged.
