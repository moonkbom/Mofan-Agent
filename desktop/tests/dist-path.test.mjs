// 验证 desktop/main.js 中 DIST 路径判断逻辑的正确性。
// 覆盖场景：开发模式、打包模式（resourcesPath 存在/不存在）、模块可加载性。

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const DESKTOP = path.resolve(import.meta.dirname, "..");
const EXPECTED_DEV_DIST = path.join(ROOT, "dist");

// 复刻 main.js 中的 DIST 判断逻辑（保持与源码一致）
function resolveDist({ isPackaged, resourcesPath, dirname }) {
  const packaged = path.join(resourcesPath, "dist");
  const dev = path.join(dirname, "..", "dist");
  if (isPackaged && fs.existsSync(packaged)) return packaged;
  return dev;
}

describe("DIST 路径判断 - 开发模式", () => {
  test("app.isPackaged=false 时返回 __dirname/../dist", () => {
    const dist = resolveDist({
      isPackaged: false,
      resourcesPath: "/fake/resources",
      dirname: DESKTOP,
    });
    assert.equal(dist, EXPECTED_DEV_DIST);
  });

  test("开发模式不受 resourcesPath 影响", () => {
    const dist = resolveDist({
      isPackaged: false,
      resourcesPath: "/nonexistent/path",
      dirname: DESKTOP,
    });
    assert.equal(dist, EXPECTED_DEV_DIST);
  });
});

describe("DIST 路径判断 - 打包模式（修复核心）", () => {
  test("app.isPackaged=true 且 resourcesPath/dist 存在 → 用打包路径", () => {
    const fakeResources = path.join(import.meta.dirname, "fake-resources");
    const fakeDist = path.join(fakeResources, "dist");
    fs.mkdirSync(fakeDist, { recursive: true });
    try {
      const dist = resolveDist({
        isPackaged: true,
        resourcesPath: fakeResources,
        dirname: DESKTOP,
      });
      assert.equal(dist, fakeDist);
    } finally {
      fs.rmSync(fakeResources, { recursive: true, force: true });
    }
  });

  test("app.isPackaged=true 但 resourcesPath/dist 不存在 → 回退到开发路径（修复点）", () => {
    const dist = resolveDist({
      isPackaged: true,
      resourcesPath: "/Users/moon/MOFAN/desktop/node_modules/electron/dist/Electron.app/Contents/Resources",
      dirname: DESKTOP,
    });
    assert.equal(dist, EXPECTED_DEV_DIST, "应回退到 __dirname/../dist");
  });

  test("模拟 electron . 误判 isPackaged=true 的真实场景", () => {
    const electronResources = "/Users/moon/MOFAN/desktop/node_modules/electron/dist/Electron.app/Contents/Resources";
    const dist = resolveDist({
      isPackaged: true,
      resourcesPath: electronResources,
      dirname: DESKTOP,
    });
    assert.equal(dist, EXPECTED_DEV_DIST);
    assert.notEqual(dist, path.join(electronResources, "dist"));
  });
});

describe("后端 dist 目录完整性", () => {
  test("dist 目录存在", () => {
    assert.ok(fs.existsSync(EXPECTED_DEV_DIST), `dist 应存在于 ${EXPECTED_DEV_DIST}`);
  });

  test("loadCore 所需的 14 个模块全部存在", () => {
    const required = [
      "config.js", "llm.js", "agent.js", "tools/registry.js",
      "runtime.js", "project-config.js", "memory.js", "session.js",
      "skills.js", "optimizer.js", "mentions.js", "mcp.js",
      "agents.js", "hooks.js",
    ];
    for (const f of required) {
      const p = path.join(EXPECTED_DEV_DIST, f);
      assert.ok(fs.existsSync(p), `缺失模块：${f}`);
    }
  });

  test("loadCore 补充模块全部存在", () => {
    const extra = ["permissions.js", "background.js", "shell.js", "autoMemory.js", "sandbox.js"];
    for (const f of extra) {
      const p = path.join(EXPECTED_DEV_DIST, f);
      assert.ok(fs.existsSync(p), `缺失模块：${f}`);
    }
  });

  test("SKILLS_DIR 指向正确的 skills 目录", () => {
    const skillsDir = path.join(EXPECTED_DEV_DIST, "..", "skills");
    assert.ok(fs.existsSync(skillsDir), `skills 目录应存在：${skillsDir}`);
  });

  test("AGENTS_DIR 指向正确的 agents 目录", () => {
    const agentsDir = path.join(EXPECTED_DEV_DIST, "..", "agents");
    assert.ok(fs.existsSync(agentsDir), `agents 目录应存在：${agentsDir}`);
  });
});

describe("后端模块可加载性（ESM import）", () => {
  test("config.js 可被 import", async () => {
    const mod = await import(pathToFileURL(path.join(EXPECTED_DEV_DIST, "config.js")));
    assert.ok(mod, "config.js 应可导入");
  });

  test("agent.js 可被 import 且导出 Agent 类", async () => {
    const mod = await import(pathToFileURL(path.join(EXPECTED_DEV_DIST, "agent.js")));
    assert.ok(mod.Agent, "agent.js 应导出 Agent");
  });

  test("session.js 可被 import 且导出会话管理函数", async () => {
    const mod = await import(pathToFileURL(path.join(EXPECTED_DEV_DIST, "session.js")));
    assert.ok(typeof mod.saveSession === "function");
    assert.ok(typeof mod.loadSession === "function");
    assert.ok(typeof mod.listSessions === "function");
  });

  test("llm.js 可被 import", async () => {
    const mod = await import(pathToFileURL(path.join(EXPECTED_DEV_DIST, "llm.js")));
    assert.ok(mod, "llm.js 应可导入");
  });
});

function pathToFileURL(p) {
  return new URL("file://" + p).href;
}
