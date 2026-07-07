import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { loadSkillsFrom, findSkill, buildSkillInput } from "../src/skills.js";

test("parses frontmatter; later dir overrides same-name skill", async () => {
  const d1 = await fs.mkdtemp(path.join(os.tmpdir(), "agent-sk1-"));
  const d2 = await fs.mkdtemp(path.join(os.tmpdir(), "agent-sk2-"));
  try {
    await fs.writeFile(path.join(d1, "foo.md"), "---\nname: foo\ndescription: 原始\n---\n做 foo 的事");
    await fs.writeFile(path.join(d2, "foo.md"), "---\nname: foo\ndescription: 覆盖\n---\n新的 foo 指令");
    const skills = await loadSkillsFrom([d1, d2]);

    const foo = findSkill(skills, "FOO"); // 大小写不敏感
    assert.ok(foo);
    assert.equal(foo!.description, "覆盖");
    assert.ok(foo!.instructions.includes("新的 foo 指令"));

    const input = buildSkillInput(foo!, "补充信息X");
    assert.ok(input.includes("新的 foo 指令"));
    assert.ok(input.includes("补充信息X"));
  } finally {
    await fs.rm(d1, { recursive: true, force: true });
    await fs.rm(d2, { recursive: true, force: true });
  }
});

test("missing skill returns undefined; empty dir yields no skills", async () => {
  const skills = await loadSkillsFrom(["/nonexistent-dir-xyz"]);
  assert.equal(skills.length, 0);
  assert.equal(findSkill(skills, "foo"), undefined);
});
