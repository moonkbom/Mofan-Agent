import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { expandMentions } from "../src/mentions.js";

async function tmpProject(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-mentions-"));
  await fs.writeFile(path.join(dir, "a.txt"), "AAA内容标记");
  return dir;
}

test("attaches an existing @file", async () => {
  const dir = await tmpProject();
  try {
    const r = await expandMentions(dir, "看看 @a.txt");
    assert.ok(r.text.includes("AAA内容标记"));
    assert.ok(r.notes.some((n) => n.includes("已附加")));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("skips missing file, input unchanged", async () => {
  const dir = await tmpProject();
  try {
    const r = await expandMentions(dir, "看 @nope.txt");
    assert.ok(r.notes.some((n) => n.includes("未找到")));
    assert.equal(r.text, "看 @nope.txt");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("does not match emails / mid-word @", async () => {
  const r = await expandMentions(process.cwd(), "邮箱 a@b.com 不是文件");
  assert.equal(r.notes.length, 0);
  assert.equal(r.text, "邮箱 a@b.com 不是文件");
});

test("dedupes repeated mentions", async () => {
  const dir = await tmpProject();
  try {
    const r = await expandMentions(dir, "@a.txt 再看 @a.txt");
    const attached = r.notes.filter((n) => n.includes("已附加")).length;
    assert.equal(attached, 1);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("no mentions returns unchanged", async () => {
  const r = await expandMentions(process.cwd(), "普通消息没有引用");
  assert.equal(r.text, "普通消息没有引用");
  assert.equal(r.notes.length, 0);
});
