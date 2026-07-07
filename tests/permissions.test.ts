import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { Permissions, loadPermissions, savePermissions } from "../src/permissions.js";

test("deny > allow > ask; glob and tool-level matching", () => {
  const p = new Permissions({
    allow: ["executeCommand:npm *", "readFile", "editFile:src/*"],
    deny: ["executeCommand:rm *"],
  });
  assert.equal(p.check("executeCommand", { command: "npm test" }), "allow");
  assert.equal(p.check("executeCommand", { command: "rm -rf foo" }), "deny");
  assert.equal(p.check("executeCommand", { command: "git status" }), "ask");
  assert.equal(p.check("readFile", { path: "x" }), "allow"); // 工具级规则
  assert.equal(p.check("editFile", { path: "src/a.ts" }), "allow");
  assert.equal(p.check("editFile", { path: "other.ts" }), "ask");
});

test("deny wins even if also covered by allow", () => {
  const p = new Permissions({ allow: ["executeCommand:*"], deny: ["executeCommand:rm *"] });
  assert.equal(p.check("executeCommand", { command: "rm x" }), "deny");
  assert.equal(p.check("executeCommand", { command: "ls -la" }), "allow");
});

test("save + load round-trip via temp project dir", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-perm-"));
  try {
    await savePermissions(dir, { allow: ["gitInfo"], deny: ["executeCommand:sudo *"] });
    const p = await loadPermissions(dir);
    assert.equal(p.check("gitInfo", {}), "allow");
    assert.equal(p.check("executeCommand", { command: "sudo rm" }), "deny");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
