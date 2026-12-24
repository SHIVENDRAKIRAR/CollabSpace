import test from "node:test";
import assert from "node:assert/strict";
import { cyclic, visible } from "../shared.ts";
test("dependency graph detects direct and transitive cycles", () => {
  const tasks = [
    { id: "a", deps: ["b"] },
    { id: "b", deps: ["c"] },
  ];
  assert.ok(cyclic(tasks, "a", ["a"]));
  assert.ok(cyclic(tasks, "c", ["a"]));
  assert.ok(!cyclic(tasks, "d", ["a", "b"]));
});
test("private project membership and admin visibility", () => {
  const p = { private: true, members: ["a"] };
  assert.ok(visible(p, "a", "Member"));
  assert.ok(!visible(p, "b", "Manager"));
  assert.ok(visible(p, "b", "Owner"));
  assert.ok(visible({ ...p, private: false }, "b", "Member"));
});
