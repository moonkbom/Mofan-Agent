import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { loadProjectConfig } from "../src/project-config.js";

test("loads AGENTS.md from a project dir", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-proj-"));
  try {
    await fs.writeFile(path.join(dir, "AGENTS.md"), "# 本项目\n构建：npm run build");
    const cfg = await loadProjectConfig(dir);
    assert.ok(cfg);
    assert.ok(cfg!.content.includes("npm run build"));
    assert.ok(cfg!.path.endsWith("AGENTS.md"));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("returns null when no config present", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-proj-none-"));
  try {
    assert.equal(await loadProjectConfig(dir), null);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("子目录 AGENTS.md 并入（带路径标头），重目录被跳过", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-nested-"));
  try {
    await fs.writeFile(path.join(dir, "AGENTS.md"), "# 根约定\n用 pnpm。");
    await fs.mkdir(path.join(dir, "packages", "web"), { recursive: true });
    await fs.writeFile(path.join(dir, "packages", "web", "AGENTS.md"), "web 子包：组件必须写测试。");
    await fs.mkdir(path.join(dir, "node_modules", "evil"), { recursive: true });
    await fs.writeFile(path.join(dir, "node_modules", "evil", "AGENTS.md"), "不应出现的内容");
    const cfg = await loadProjectConfig(dir);
    assert.ok(cfg);
    assert.match(cfg!.content, /根约定/);
    assert.match(cfg!.content, /子目录约定：packages\/web\//);
    assert.match(cfg!.content, /组件必须写测试/);
    assert.ok(!cfg!.content.includes("不应出现的内容"), "node_modules 里的必须跳过");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("没有根配置、只有子目录配置时也生效", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-nestonly-"));
  try {
    await fs.mkdir(path.join(dir, "api"), { recursive: true });
    await fs.writeFile(path.join(dir, "api", "AGENTS.md"), "api 模块：接口改动要更新 openapi.yaml。");
    const cfg = await loadProjectConfig(dir);
    assert.ok(cfg, "仅有子目录配置也应返回");
    assert.match(cfg!.content, /子目录约定：api\//);
    assert.match(cfg!.content, /openapi\.yaml/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
