// createPR 工具：推送当前分支并用 GitHub CLI（gh）创建合并请求（对标 Codex 的自动 PR 流）。
// 守卫顺序刻意稳定（repo → 分支 → 远端 → gh），便于测试与用户理解失败原因。

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Tool } from "../types.js";
import { CMD_TIMEOUT_MS, CMD_MAX_BUFFER } from "../shared/constants.js";

const execFileAsync = promisify(execFile);

const MAX_BODY = 20_000;

export const createPRTool: Tool = {
  name: "createPR",
  description:
    "推送当前分支到 origin 并用 GitHub CLI 创建 PR（需要 gh 已安装并登录）。必须先在特性分支上（用 gitBranch 创建）且已用 gitCommit 提交。返回 PR 链接。",
  parameters: {
    type: "OBJECT",
    properties: {
      title: { type: "STRING", description: "PR 标题（一句话概括）" },
      body: { type: "STRING", description: "PR 描述（Markdown：背景/主要变更/测试情况/注意事项）" },
      base: { type: "STRING", description: "目标分支，默认仓库默认分支" },
      draft: { type: "BOOLEAN", description: "是否创建为草稿 PR，默认 false" },
    },
    required: ["title", "body"],
  },
  async execute(args, ctx) {
    const title = typeof args.title === "string" ? args.title.trim() : "";
    const body = (typeof args.body === "string" ? args.body : "").slice(0, MAX_BODY);
    if (!title) return { ok: false, output: "参数 title 必须为非空字符串" };
    const base = typeof args.base === "string" ? args.base.trim() : "";
    const draft = args.draft === true;

    // 1) 是 git 仓库
    try {
      await execFileAsync("git", ["rev-parse", "--is-inside-work-tree"], { cwd: ctx.cwd });
    } catch {
      return { ok: false, output: "当前目录不是 git 仓库" };
    }
    // 2) 不在主分支上（PR 应从特性分支发起）
    let branch = "";
    try {
      const { stdout } = await execFileAsync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: ctx.cwd, timeout: CMD_TIMEOUT_MS });
      branch = stdout.trim();
    } catch {
      return { ok: false, output: "无法读取当前分支" };
    }
    if (branch === "main" || branch === "master" || branch === "HEAD") {
      return { ok: false, output: `当前在 ${branch} 上。请先用 gitBranch 新建一个特性分支，把改动提交到分支上再提 PR。` };
    }
    // 3) 有 origin 远端
    try {
      await execFileAsync("git", ["remote", "get-url", "origin"], { cwd: ctx.cwd, timeout: CMD_TIMEOUT_MS });
    } catch {
      return { ok: false, output: "仓库没有 origin 远端。先把仓库推到 GitHub（git remote add origin …）再提 PR。" };
    }
    // 4) gh 可用
    try {
      await execFileAsync("gh", ["--version"], { timeout: CMD_TIMEOUT_MS });
    } catch {
      return { ok: false, output: "未找到 GitHub CLI（gh）。安装并登录后重试：brew install gh && gh auth login" };
    }
    // 5) 推送 + 建 PR
    try {
      await execFileAsync("git", ["push", "-u", "origin", "HEAD"], { cwd: ctx.cwd, timeout: 120_000, maxBuffer: CMD_MAX_BUFFER });
    } catch (err) {
      const e = err as { stderr?: string; message?: string };
      return { ok: false, output: `推送失败：${(e.stderr || e.message || String(err)).trim().slice(0, 600)}` };
    }
    try {
      const ghArgs = ["pr", "create", "--title", title, "--body", body];
      if (base) ghArgs.push("--base", base);
      if (draft) ghArgs.push("--draft");
      const { stdout } = await execFileAsync("gh", ghArgs, { cwd: ctx.cwd, timeout: 120_000, maxBuffer: CMD_MAX_BUFFER });
      const url = stdout.trim().split("\n").pop() || stdout.trim();
      return { ok: true, output: `PR 已创建：${url}` };
    } catch (err) {
      const e = err as { stderr?: string; message?: string };
      return { ok: false, output: `创建 PR 失败：${(e.stderr || e.message || String(err)).trim().slice(0, 600)}` };
    }
  },
};
