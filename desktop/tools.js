"use strict";
// 工具定义模块：浏览器/GitHub/电脑操控工具定义。
// 导出工厂函数 setupTools(ctx)，接收共享上下文，返回工具定义函数。

function setupTools(ctx) {
  const { getBrowserView, showBrowserPanel, browserJS, truncate, logErr, store, dialog, win, shell, execFile, path, os, fs, app } = ctx;

  // ── 浏览器工具（5 个）──
  function browserToolDefs() {
    const P = { type: "OBJECT" };
    return [
      {
        name: "browserNavigate", parameters: P,
        description: "用内置浏览器打开一个网址（会弹出可见浏览器窗口）。返回页面标题和可见文本摘要。可用于查资料、或测试你自己开发的网页（如 http://localhost:3000）。",
        parametersJsonSchema: { type: "object", properties: { url: { type: "string", description: "要打开的完整网址" } }, required: ["url"] },
        async execute(args) {
          try {
            const wc = getBrowserView().webContents;
            let url = String(args.url || "").trim();
            if (url && !/^https?:\/\//i.test(url) && !/^file:/i.test(url)) url = "http://" + url;
            await wc.loadURL(url);
            showBrowserPanel(url);
            const title = wc.getTitle();
            const text = await browserJS("document.body ? document.body.innerText : ''");
            return { ok: true, output: "标题：" + title + "\n网址：" + wc.getURL() + "\n\n" + truncate(text, 4000) };
          } catch (e) { return { ok: false, output: "打开失败：" + String((e && e.message) || e) }; }
        },
      },
      {
        name: "browserReadText", parameters: P,
        description: "读取内置浏览器当前页面的可见文本（用于在导航或点击后查看页面内容）。",
        parametersJsonSchema: { type: "object", properties: {} },
        async execute() {
          try { return { ok: true, output: truncate(await browserJS("document.body ? document.body.innerText : ''"), 6000) }; }
          catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
        },
      },
      {
        name: "browserClick", parameters: P,
        description: "点击内置浏览器当前页面上的元素：优先按 CSS 选择器，找不到再按可见文字匹配链接/按钮。",
        parametersJsonSchema: { type: "object", properties: { selector: { type: "string", description: "CSS 选择器，或元素上的可见文字" } }, required: ["selector"] },
        async execute(args) {
          try {
            const sel = JSON.stringify(String(args.selector || ""));
            const js = "(function(){var s=" + sel + ";var el=null;try{el=document.querySelector(s);}catch(e){}" +
              "if(!el){el=[].slice.call(document.querySelectorAll('a,button,[role=button],input[type=submit],summary')).find(function(e){return ((e.innerText||e.value||'')).trim().indexOf(s)>=0;});}" +
              "if(el){el.click();return '已点击：'+((el.innerText||el.value||el.tagName)).slice(0,60);}return 'NOT_FOUND';})()";
            const r = await browserJS(js);
            return r === "NOT_FOUND" ? { ok: false, output: "没找到匹配的元素：" + args.selector } : { ok: true, output: String(r) };
          } catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
        },
      },
      {
        name: "browserFill", parameters: P,
        description: "在内置浏览器当前页面的输入框里填入文字（按 CSS 选择器定位）。",
        parametersJsonSchema: { type: "object", properties: { selector: { type: "string" }, value: { type: "string" } }, required: ["selector", "value"] },
        async execute(args) {
          try {
            const js = "(function(){var el=document.querySelector(" + JSON.stringify(String(args.selector || "")) + ");if(!el)return 'NOT_FOUND';el.focus();el.value=" + JSON.stringify(String(args.value || "")) + ";el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return 'OK';})()";
            const r = await browserJS(js);
            return r === "NOT_FOUND" ? { ok: false, output: "没找到输入框：" + args.selector } : { ok: true, output: "已填入" };
          } catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
        },
      },
      {
        name: "browserScreenshot", parameters: P,
        description: "把内置浏览器当前页面截图保存为 PNG，返回文件路径（供用户查看，也可用于验证网页外观）。",
        parametersJsonSchema: { type: "object", properties: {} },
        async execute() {
          try {
            const img = await getBrowserView().webContents.capturePage();
            const p = path.join(os.tmpdir(), "agent-shot-" + Date.now() + ".png");
            fs.writeFileSync(p, img.toPNG());
            return { ok: true, output: "截图已保存：" + p };
          } catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
        },
      },
    ];
  }

  // ── 电脑操控只读工具（3 个）──
  function computerToolDefs() {
    const run = (cmd, args, timeout) => new Promise((resolve) => {
      execFile(cmd, args, { timeout: timeout || 15000 }, (err, stdout, stderr) => resolve({ err, stdout: String(stdout || ""), stderr: String(stderr || "") }));
    });
    const P = { type: "OBJECT" };
    return [
      {
        name: "desktopScreenshot", parameters: P,
        description: "对整个屏幕截图保存为 PNG，返回文件路径（用于查看当前桌面/其他应用状态，或验证 GUI 操作结果）。",
        parametersJsonSchema: { type: "object", properties: {} },
        async execute() {
          try {
            const p = path.join(os.tmpdir(), "agent-desktop-" + Date.now() + ".png");
            const r = await run("screencapture", ["-x", p]);
            if (r.err || !fs.existsSync(p)) return { ok: false, output: "截图失败（可能缺少屏幕录制权限）：" + (r.stderr || (r.err && r.err.message) || "") };
            return { ok: true, output: "桌面截图已保存：" + p };
          } catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
        },
      },
      {
        name: "openApp", parameters: P,
        description: "打开一个 macOS 应用程序（等价于 open -a）。例如 Safari、备忘录、Visual Studio Code。",
        parametersJsonSchema: { type: "object", properties: { app: { type: "string", description: "应用显示名" } }, required: ["app"] },
        async execute(args) {
          const appName = String(args.app || "").trim();
          if (!appName) return { ok: false, output: "未提供应用名" };
          const r = await run("open", ["-a", appName]);
          return r.err ? { ok: false, output: "打开失败：" + (r.stderr || r.err.message) } : { ok: true, output: "已打开：" + appName };
        },
      },
      {
        name: "listApps", parameters: P,
        description: "列出当前正在运行的可见应用程序名称（用于了解桌面上开着哪些窗口）。",
        parametersJsonSchema: { type: "object", properties: {} },
        async execute() {
          const r = await run("osascript", ["-e", 'tell application "System Events" to get name of (every process whose background only is false)']);
          return r.err ? { ok: false, output: "读取失败：" + (r.stderr || r.err.message) } : { ok: true, output: r.stdout.trim() };
        },
      },
    ];
  }

  // ── 模拟鼠标助手（CGEvent 小程序编译）──
  let cgctlPath = null;
  function ensureCgctl() {
    if (cgctlPath && fs.existsSync(cgctlPath)) return cgctlPath;
    const { execFileSync } = require("child_process");
    const out = path.join(app.getPath("userData"), "agent-cgctl");
    if (fs.existsSync(out)) { cgctlPath = out; return out; }
    const src = path.join(app.getPath("userData"), "agent-cgctl.c");
    const C = [
      "#include <CoreGraphics/CoreGraphics.h>",
      "#include <stdlib.h>", "#include <string.h>", "#include <unistd.h>",
      "int main(int c,char**v){ if(c<2) return 1;",
      " if(!strcmp(v[1],\"move\")&&c>=4){ CGPoint p=CGPointMake(atof(v[2]),atof(v[3]));",
      "  CGEventPost(kCGHIDEventTap,CGEventCreateMouseEvent(NULL,kCGEventMouseMoved,p,kCGMouseButtonLeft)); return 0; }",
      " if(!strcmp(v[1],\"click\")&&c>=4){ CGPoint p=CGPointMake(atof(v[2]),atof(v[3]));",
      "  int right=(c>4&&!strcmp(v[4],\"right\")), dbl=(c>4&&!strcmp(v[4],\"double\"));",
      "  CGEventType dn=right?kCGEventRightMouseDown:kCGEventLeftMouseDown, up=right?kCGEventRightMouseUp:kCGEventLeftMouseUp;",
      "  CGMouseButton b=right?kCGMouseButtonRight:kCGMouseButtonLeft;",
      "  CGEventPost(kCGHIDEventTap,CGEventCreateMouseEvent(NULL,kCGEventMouseMoved,p,b)); usleep(60000);",
      "  for(int i=0;i<(dbl?2:1);i++){ CGEventRef d=CGEventCreateMouseEvent(NULL,dn,p,b); if(dbl)CGEventSetIntegerValueField(d,kCGMouseEventClickState,i+1); CGEventPost(kCGHIDEventTap,d); CFRelease(d); usleep(40000);",
      "   CGEventRef u=CGEventCreateMouseEvent(NULL,up,p,b); if(dbl)CGEventSetIntegerValueField(u,kCGMouseEventClickState,i+1); CGEventPost(kCGHIDEventTap,u); CFRelease(u); usleep(40000);} return 0; }",
      " return 1; }",
    ].join("\n");
    try {
      fs.writeFileSync(src, C);
      execFileSync("clang", [src, "-o", out, "-framework", "CoreGraphics", "-framework", "CoreFoundation"], { timeout: 30000 });
      cgctlPath = out; return out;
    } catch (e) { logErr("cgctl", e); return null; }
  }

  // ── 电脑操控控制工具（5 个）──
  function computerControlToolDefs() {
    const run = (cmd, args, timeout) => new Promise((resolve) => execFile(cmd, args, { timeout: timeout || 15000 }, (err, so, se) => resolve({ err, stdout: String(so || ""), stderr: String(se || "") })));
    const P = { type: "OBJECT" };
    const KEYCODE = { enter: 36, return: 36, tab: 48, space: 49, delete: 51, backspace: 51, escape: 53, esc: 53, left: 123, right: 124, down: 125, up: 126, "return\\n": 36 };
    return [
      {
        name: "computerClick", parameters: P,
        description: "模拟鼠标点击屏幕坐标（先用 desktopScreenshot 看清位置再点）。坐标为屏幕逻辑坐标（截图左上为原点）。高风险，每次执行前需你确认。",
        parametersJsonSchema: { type: "object", properties: { x: { type: "number" }, y: { type: "number" }, button: { type: "string", description: "left（默认）/ right" }, double: { type: "boolean", description: "是否双击" } }, required: ["x", "y"] },
        async execute(args) {
          const bin = ensureCgctl();
          if (!bin) return { ok: false, output: "无法模拟点击：本机缺少 clang（请安装 Xcode 命令行工具：xcode-select --install）。" };
          const extra = args.button === "right" ? "right" : args.double ? "double" : "";
          const r = await run(bin, ["click", String(args.x), String(args.y), ...(extra ? [extra] : [])]);
          return r.err ? { ok: false, output: "点击失败（可能缺少辅助功能权限：系统设置→隐私与安全性→辅助功能，勾选 Agent）：" + (r.stderr || r.err.message) } : { ok: true, output: "已在 (" + args.x + ", " + args.y + ") " + (extra || "点击") };
        },
      },
      {
        name: "computerType", parameters: P,
        description: "模拟键盘输入一段文字到当前聚焦的输入框（经剪贴板粘贴，兼容中文输入法）。高风险，执行前需你确认。",
        parametersJsonSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
        async execute(args) {
          const text = String(args.text || "");
          if (!text) return { ok: false, output: "未提供文字" };
          let old = ""; try { old = require("electron").clipboard.readText(); } catch (e) { logErr("cgctl", e); }
          try { require("electron").clipboard.writeText(text); } catch (e) { return { ok: false, output: "写剪贴板失败：" + String((e && e.message) || e) }; }
          const r = await run("osascript", ["-e", 'tell application "System Events" to keystroke "v" using command down']);
          setTimeout(() => { try { require("electron").clipboard.writeText(old); } catch (e) { logErr("cgctl", e); } }, 600);
          return r.err ? { ok: false, output: "输入失败（可能缺少辅助功能权限）：" + (r.stderr || r.err.message) } : { ok: true, output: "已输入：" + text.slice(0, 60) };
        },
      },
      {
        name: "computerKey", parameters: P,
        description: "模拟按键或快捷键。key 可为 enter/tab/escape/space/delete/up/down/left/right，或组合如 cmd+s、cmd+shift+t。高风险，执行前需你确认。",
        parametersJsonSchema: { type: "object", properties: { key: { type: "string" } }, required: ["key"] },
        async execute(args) {
          const key = String(args.key || "").trim().toLowerCase();
          if (!key) return { ok: false, output: "未提供按键" };
          if (key.includes("+")) {
            const parts = key.split("+").map((s) => s.trim());
            const base = parts.pop();
            const mods = parts.map((m) => ({ cmd: "command down", command: "command down", ctrl: "control down", control: "control down", shift: "shift down", alt: "option down", option: "option down" }[m])).filter(Boolean);
            const r = await run("osascript", ["-e", 'tell application "System Events" to keystroke "' + base.replace(/"/g, "") + '" using {' + mods.join(", ") + "}"]);
            return r.err ? { ok: false, output: "按键失败：" + (r.stderr || r.err.message) } : { ok: true, output: "已按 " + key };
          }
          const code = KEYCODE[key];
          const r = code != null
            ? await run("osascript", ["-e", 'tell application "System Events" to key code ' + code])
            : await run("osascript", ["-e", 'tell application "System Events" to keystroke "' + key.replace(/"/g, "") + '"']);
          return r.err ? { ok: false, output: "按键失败（可能缺少辅助功能权限）：" + (r.stderr || r.err.message) } : { ok: true, output: "已按 " + key };
        },
      },
    ];
  }

  // ── GitHub 工具 ──
  // 这些函数依赖外部注入的 ghApi / ghToken / ghGit / ghCreateRepo / currentCwd / fs / path
  function githubToolDefs(ghApi) {
    const P = { type: "OBJECT" };
    const fmtRepo = (x) => x.full_name + " ★" + x.stargazers_count + "｜" + (x.language || "?") + "｜更新 " + String(x.pushed_at || "").slice(0, 10) + "\n  " + String(x.description || "").slice(0, 160);
    return [
      {
        name: "githubSearch", parameters: P,
        description: "在 GitHub 上搜索开源仓库（找现成的库、参考实现、模板）。返回名称/星数/语言/简介。",
        parametersJsonSchema: { type: "object", properties: { query: { type: "string", description: "搜索关键词" }, sort: { type: "string", description: "可选：stars（按星数）/ updated（按更新）" } }, required: ["query"] },
        async execute(args) {
          try {
            const j = await ghApi("/search/repositories", { q: args.query, sort: args.sort || "", per_page: 8 });
            return { ok: true, output: (j.items || []).map(fmtRepo).join("\n") || "（无结果）" };
          } catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
        },
      },
      {
        name: "githubRepo", parameters: P,
        description: "查看某个 GitHub 仓库的详情和 README 摘要。repo 形如 owner/name（如 facebook/react）。",
        parametersJsonSchema: { type: "object", properties: { repo: { type: "string", description: "owner/name" } }, required: ["repo"] },
        async execute(args) {
          try {
            const info = await ghApi("/repos/" + args.repo);
            let readme = "";
            try { const rd = await ghApi("/repos/" + args.repo + "/readme"); readme = Buffer.from(String(rd.content || ""), "base64").toString("utf8").slice(0, 4000); } catch (e2) { logErr("github", e2); }
            return { ok: true, output: fmtRepo(info) + "\n默认分支: " + info.default_branch + "\n\n# README（截断）\n" + readme };
          } catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
        },
      },
      {
        name: "githubIssues", parameters: P,
        description: "查某个 GitHub 仓库的 issue（找已知 bug、解决方案、讨论）。可带关键词过滤。",
        parametersJsonSchema: { type: "object", properties: { repo: { type: "string", description: "owner/name" }, state: { type: "string", description: "open/closed/all，默认 open" }, query: { type: "string", description: "可选关键词" } }, required: ["repo"] },
        async execute(args) {
          try {
            if (args.query) {
              const j = await ghApi("/search/issues", { q: "repo:" + args.repo + " " + args.query, per_page: 10 });
              return { ok: true, output: (j.items || []).map((i) => "#" + i.number + " [" + i.state + "] " + i.title).join("\n") || "（无结果）" };
            }
            const j = await ghApi("/repos/" + args.repo + "/issues", { state: args.state || "open", per_page: 10 });
            return { ok: true, output: (Array.isArray(j) ? j : []).map((i) => "#" + i.number + " [" + i.state + "] " + i.title).join("\n") || "（无 issue）" };
          } catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
        },
      },
    ];
  }

  function githubWriteToolDefs(ghTokenFn, ghApi, ghGit, ghCreateRepo, getCurrentCwd) {
    const P = { type: "OBJECT" };
    const apiCreateRepo = ghCreateRepo;
    return [
      {
        name: "githubCreateRepo", parameters: P,
        description: "在用户的 GitHub 账号下新建一个仓库（不上传代码，只创建）。需带 repo 权限的 Token。高风险，执行前需确认。",
        parametersJsonSchema: { type: "object", properties: { name: { type: "string" }, private: { type: "boolean", description: "是否私有，默认 true" }, description: { type: "string" } }, required: ["name"] },
        async execute(args) {
          try { const info = await apiCreateRepo(String(args.name || "").trim(), args.private, args.description); return { ok: true, output: "仓库已就绪：" + info.html_url }; }
          catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
        },
      },
      {
        name: "githubPushProject", parameters: P,
        description: "把当前项目的代码提交并推送到 GitHub（仓库不存在会自动创建）。会 git init/add/commit 后推送到远端。需带 repo 权限的 Token。高风险，执行前需确认。",
        parametersJsonSchema: { type: "object", properties: { name: { type: "string", description: "仓库名，默认用项目文件夹名" }, private: { type: "boolean", description: "新建时是否私有，默认 true" }, message: { type: "string", description: "提交信息" } }, required: [] },
        async execute(args) {
          const tok = ghTokenFn();
          if (!tok) return { ok: false, output: "未连接 GitHub：请到 设置→工具 保存带 repo 权限的 Token" };
          const dir = getCurrentCwd();
          const name = String(args.name || "").trim() || path.basename(dir);
          try {
            try { await ghApi("/user"); } catch (e) { return { ok: false, output: "Token 无效：" + String((e && e.message) || e) }; }
            const login = (await ghApi("/user")).login;
            const info = await apiCreateRepo(name, args.private, "");
            if (!fs.existsSync(path.join(dir, ".git"))) { const gi = await ghGit(dir, ["init"]); if (gi.err) return { ok: false, output: "git init 失败：" + gi.stderr }; }
            await ghGit(dir, ["add", "-A"]);
            const status = await ghGit(dir, ["status", "--porcelain"]);
            if (status.stdout.trim()) { const cm = await ghGit(dir, ["commit", "-m", String(args.message || "").trim() || "上传到 GitHub"]); if (cm.err && !/nothing to commit/.test(cm.stdout + cm.stderr)) return { ok: false, output: "提交失败：" + (cm.stderr || cm.stdout) }; }
            await ghGit(dir, ["branch", "-M", "main"]);
            const cleanUrl = "https://github.com/" + login + "/" + name + ".git";
            const authUrl = "https://x-access-token:" + tok + "@github.com/" + login + "/" + name + ".git";
            const pushR = await ghGit(dir, ["push", authUrl, "main", "--force"], 120000);
            if (pushR.err) return { ok: false, output: "推送失败：" + (pushR.stderr || pushR.stdout).replace(tok, "***") };
            const hasOrigin = (await ghGit(dir, ["remote"])).stdout.split(/\s+/).includes("origin");
            await ghGit(dir, hasOrigin ? ["remote", "set-url", "origin", cleanUrl] : ["remote", "add", "origin", cleanUrl]);
            return { ok: true, output: "✅ 已上传到 GitHub：" + info.html_url };
          } catch (e) { return { ok: false, output: String((e && e.message) || e).replace(tok, "***") }; }
        },
      },
    ];
  }

  return { browserToolDefs, computerToolDefs, ensureCgctl, computerControlToolDefs, githubToolDefs, githubWriteToolDefs };
}

module.exports = { setupTools };