import { describe, it } from "node:test";
import assert from "node:assert";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const bp = require(path.join(__dirname, "..", "desktop", "blueprint-utils.js"));

describe("classifyIntent", () => {
  it("闲聊问候 → chat", () => {
    assert.strictEqual(bp.classifyIntent("你好"), "chat");
    assert.strictEqual(bp.classifyIntent("hi"), "chat");
    assert.strictEqual(bp.classifyIntent("hello"), "chat");
    assert.strictEqual(bp.classifyIntent("晚上好"), "chat");
  });

  it("确认/反馈 → chat", () => {
    assert.strictEqual(bp.classifyIntent("好的"), "chat");
    assert.strictEqual(bp.classifyIntent("ok"), "chat");
    assert.strictEqual(bp.classifyIntent("谢谢"), "chat");
    assert.strictEqual(bp.classifyIntent("知道了"), "chat");
  });

  it("身份询问 → chat", () => {
    assert.strictEqual(bp.classifyIntent("你是谁"), "chat");
    assert.strictEqual(bp.classifyIntent("你能做什么"), "chat");
  });

  it("开发任务 → dev", () => {
    assert.strictEqual(bp.classifyIntent("帮我写个登录页"), "dev");
    assert.strictEqual(bp.classifyIntent("创建一个 React 项目"), "dev");
    assert.strictEqual(bp.classifyIntent("优化一下首页性能"), "dev");
    assert.strictEqual(bp.classifyIntent("添加一个搜索功能"), "dev");
    assert.strictEqual(bp.classifyIntent("修复这个 bug"), "dev");
    assert.strictEqual(bp.classifyIntent("重构数据库层"), "dev");
    assert.strictEqual(bp.classifyIntent("build a login page"), "dev");
    assert.strictEqual(bp.classifyIntent("fix the authentication bug"), "dev");
    assert.strictEqual(bp.classifyIntent("implement dark mode"), "dev");
    assert.strictEqual(bp.classifyIntent("改一下按钮颜色"), "dev");
    assert.strictEqual(bp.classifyIntent("设计系统架构"), "dev");
    assert.strictEqual(bp.classifyIntent("部署到生产环境"), "dev");
  });

  it("问答/咨询 → qa", () => {
    assert.strictEqual(bp.classifyIntent("这个函数是什么意思"), "qa");
    assert.strictEqual(bp.classifyIntent("怎么用 React"), "qa");
    assert.strictEqual(bp.classifyIntent("为什么这段代码不工作"), "qa");
    assert.strictEqual(bp.classifyIntent("解释一下这个文件"), "qa");
    assert.strictEqual(bp.classifyIntent("what is this"), "qa");
    assert.strictEqual(bp.classifyIntent("how does this work"), "qa");
    assert.strictEqual(bp.classifyIntent("查找所有的 TODO"), "qa");
    assert.strictEqual(bp.classifyIntent("看看这个项目"), "qa");
    assert.strictEqual(bp.classifyIntent("review 这个 PR"), "qa");
  });

  it("空输入 → chat", () => {
    assert.strictEqual(bp.classifyIntent(""), "chat");
    assert.strictEqual(bp.classifyIntent("  "), "chat");
  });

  it("未分类 → unknown", () => {
    assert.strictEqual(bp.classifyIntent("继续"), "unknown");
    assert.strictEqual(bp.classifyIntent("emmm"), "unknown");
  });
});

describe("hasProjectContent", () => {
  it("空目录 → false", () => {
    assert.strictEqual(bp.hasProjectContent("/tmp/nonexistent-project-" + Date.now()), false);
  });

  it("当前项目（有 git 仓库）→ true", () => {
    // 当前 MOFAN 项目有 git 仓库
    assert.strictEqual(bp.hasProjectContent(path.join(__dirname, "..")), true);
  });
});

describe("countProjectFiles", () => {
  it("非 git 目录 → 0", () => {
    assert.strictEqual(bp.countProjectFiles("/tmp/nonexistent-" + Date.now()), 0);
  });

  it("有 git 的目录 → 返回正数", () => {
    const n = bp.countProjectFiles(path.join(__dirname, ".."));
    assert.ok(n > 0, "文件数应大于0，实际：" + n);
  });
});

describe("blueprintDecision", () => {
  // 蓝图路径函数
  const bpPath = (cwd: string) => path.join(cwd, "docs", ".mofan-blueprint.md");

  it("闲聊 + 无蓝图 → { generate:false, inject:false, refresh:false }", () => {
    const dec = bp.blueprintDecision("你好", "/tmp/no-project", bpPath);
    assert.deepStrictEqual(dec, { generate: false, inject: false, refresh: false });
  });

  it("开发 + 无蓝图 → { generate:true, inject:false, refresh:false }", () => {
    const dec = bp.blueprintDecision("帮我写个登录页", "/tmp/no-project", bpPath);
    assert.deepStrictEqual(dec, { generate: true, inject: false, refresh: false });
  });

  it("问答 + 无蓝图 → { generate:false, inject:false, refresh:false }", () => {
    const dec = bp.blueprintDecision("这个函数是什么意思", "/tmp/no-project", bpPath);
    assert.deepStrictEqual(dec, { generate: false, inject: false, refresh: false });
  });

  it("未知意图 + 空项目 + 短消息 → { generate:false, inject:false, refresh:false }", () => {
    const dec = bp.blueprintDecision("emmm", "/tmp/no-project", bpPath);
    assert.deepStrictEqual(dec, { generate: false, inject: false, refresh: false });
  });

  it("未知意图 + 有内容项目 → 需要蓝图", () => {
    const dec = bp.blueprintDecision("继续", path.join(__dirname, ".."), bpPath);
    // 当前项目有内容，应注入（如果蓝图存在）或生成（如果不存在）
    assert.ok(dec.generate || dec.inject, "未知意图 + 有内容项目应需要蓝图");
  });
});

describe("shouldRefreshBlueprint", () => {
  const { mkdtempSync, writeFileSync, mkdirSync, rmSync } = require("node:fs");
  const { join } = require("node:path");
  const { tmpdir } = require("node:os");
  const { execFileSync } = require("node:child_process");

  function makeTmpDir() { return mkdtempSync(join(tmpdir(), "bp-test-")); }
  function bpPathFn(cwd: string) { return join(cwd, "docs", ".mofan-blueprint.md"); }
  function initGitRepo(dir: string) {
    execFileSync("git", ["init", dir], { timeout: 5000, stdio: "ignore" });
  }
  function addFiles(dir: string, count: number) {
    for (let i = 0; i < count; i++) {
      writeFileSync(join(dir, "file" + i + ".txt"), "content " + i, "utf8");
    }
    execFileSync("git", ["-C", dir, "add", "."], { timeout: 5000, stdio: "ignore" });
    execFileSync("git", ["-C", dir, "commit", "-m", "init"], { timeout: 5000, stdio: "ignore" });
  }
  function writeBlueprint(dir: string, fileCount: number, ageHours: number) {
    mkdirSync(join(dir, "docs"), { recursive: true });
    const bpFile = bpPathFn(dir);
    writeFileSync(bpFile, "# 蓝图\n\n<!-- mofan-blueprint-meta: " + fileCount + " -->", "utf8");
    if (ageHours > 0) {
      const { utimesSync } = require("node:fs");
      const oldTime = new Date(Date.now() - ageHours * 3600 * 1000);
      utimesSync(bpFile, oldTime, oldTime);
    }
  }

  it("不存在的蓝图 → false", () => {
    const dir = makeTmpDir();
    try {
      assert.strictEqual(bp.shouldRefreshBlueprint(dir, bpPathFn), false);
    } finally { try { rmSync(dir, { recursive: true }); } catch (e) { /* ignore */ } }
  });

  it("新蓝图（不到 24 小时）→ false", () => {
    const dir = makeTmpDir();
    try {
      initGitRepo(dir);
      addFiles(dir, 10);
      writeBlueprint(dir, 10, 0); // 刚创建，不到 24 小时
      assert.strictEqual(bp.shouldRefreshBlueprint(dir, bpPathFn), false);
    } finally { try { rmSync(dir, { recursive: true }); } catch (e) { /* ignore */ } }
  });

  it("旧蓝图但文件增长不足 50% 且不足 20 个 → false", () => {
    const dir = makeTmpDir();
    try {
      initGitRepo(dir);
      addFiles(dir, 50);
      writeBlueprint(dir, 50, 48); // 48 小时前记录 50 个文件
      addFiles(dir, 60); // 增加到 60 个文件（增长 20%，不足 50%；增加 10 个，不足 20）
      assert.strictEqual(bp.shouldRefreshBlueprint(dir, bpPathFn), false);
    } finally { try { rmSync(dir, { recursive: true }); } catch (e) { /* ignore */ } }
  });

  it("旧蓝图 + 文件增长超过 50% → true", () => {
    const dir = makeTmpDir();
    try {
      initGitRepo(dir);
      addFiles(dir, 10);
      writeBlueprint(dir, 10, 48); // 48 小时前记录 10 个文件
      addFiles(dir, 30); // 增加到 30 个文件（增长 200%，超过 50%）
      assert.strictEqual(bp.shouldRefreshBlueprint(dir, bpPathFn), true);
    } finally { try { rmSync(dir, { recursive: true }); } catch (e) { /* ignore */ } }
  });

  it("旧蓝图 + 文件增加超过 20 个 → true", () => {
    const dir = makeTmpDir();
    try {
      initGitRepo(dir);
      addFiles(dir, 5);
      writeBlueprint(dir, 5, 48); // 48 小时前记录 5 个文件
      addFiles(dir, 50); // 增加到 50 个文件（增加 45 个，超过 20）
      assert.strictEqual(bp.shouldRefreshBlueprint(dir, bpPathFn), true);
    } finally { try { rmSync(dir, { recursive: true }); } catch (e) { /* ignore */ } }
  });
});