This is Dan's original provider fixture from `twinsakinbo-bot/AeroLearn` commit `f2ffbeaf303e123e99a2a29186b9430d6a08d619`, path `tests/qa/provider-contract.mjs`, for failed run 46184004972/job 141099976546.

`provider-contract-original.mjs.txt` is byte-for-byte preserved (SHA-256 `ac992c95a50de6c871420737c244f38bb29582e6534829e4a88ecf86672adad9`). It is provenance, not a runnable current-contract mock.

The runnable fixture at `tests/qa/provider-contract.mjs` changes only mock reservation acknowledgements and observation/correlation handling to support the new finance protocol. Provider inputs, response cases, one-send/one-event assertions and prices are unchanged. `tests/qa/provider-regressions.mjs` copies X01/X02/X07/X03/X04/D18 assertions and expected values from the same commit's `tests/qa/p0d-finance.mjs` without weakening them. In particular X01 must retain the header-only ID and X04 must reject/hold the substitution without a requested-price settlement.

No actual provider transport is permitted: `fetch` is replaced entirely with in-memory responses and no original fetch reference is kept. Fake API keys are fixture strings only. Final independent review must repeat the complete acceptance suite against the revised PR head.

Negative control verified locally: the same adapted fixture against `3daae4f` provider/core sources still loses the header-only ID and accepts/settles the substituted model at 120,000. The preserved X01/X04 assertions fail there and pass on the patch.
