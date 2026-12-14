import assert from "node:assert/strict";
import { test } from "node:test";
import { identityReadScope } from "../lib/retail/read-scope";
test("a delayed previous learner response cannot replace the current learner's private history", async () => {
  const scope = identityReadScope();
  let resolveOld!: (s: string[]) => void;
  const oldResponse = new Promise<string[]>((r) => (resolveOld = r));
  const old = scope.begin("school-A-learner");
  let visible: string[] = [];
  const oldRead = oldResponse.then((history) => {
    if (old.current()) visible = history;
  });
  const next = scope.begin("school-B-learner");
  assert.equal(next.changed, true);
  visible = [];
  visible = ["B's verified result"];
  resolveOld(["A's private result"]);
  await oldRead;
  assert.deepEqual(visible, ["B's verified result"]);
  assert.equal(old.current(), false);
});
test("same-identity token refresh preserves active practice while rejecting out-of-order reads", () => {
  const scope = identityReadScope();
  const first = scope.begin("learner");
  const refresh = scope.begin("learner");
  assert.equal(first.changed, true);
  assert.equal(refresh.changed, false);
  assert.equal(first.current(), false);
  assert.equal(refresh.current(), true);
});
test("sign-out and unmount invalidate previously authorized in-flight reads", () => {
  const scope = identityReadScope();
  const before = scope.begin("learner");
  const logout = scope.begin(null);
  assert.equal(logout.changed, true);
  assert.equal(before.current(), false);
  const after = scope.begin("next-learner");
  scope.cancel();
  assert.equal(after.current(), false);
});
