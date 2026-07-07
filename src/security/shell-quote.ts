// 轻量级 shell 命令解析器：把命令字符串解析为 token 树，识别管道/命令链/重定向。
// 零依赖实现，用于危险命令的 AST 级分析（替代纯正则黑名单）。
// 不处理子 shell $()、反引号、here-doc 等复杂结构，聚焦危险命令识别所需的最小语法集。

/** token 类型。 */
export type TokenType =
  | "WORD" // 普通词/参数
  | "PIPE" // |
  | "AND" // &&
  | "OR" // ||
  | "SEMICOLON" // ;
  | "REDIRECT_OUT" // >
  | "REDIRECT_APPEND" // >>
  | "REDIRECT_IN" // <
  | "REDIRECT_FD"; // 2> 等

/** 词法 token。 */
export interface Token {
  type: TokenType;
  value: string;
}

/** 一条简单命令（命令名 + 参数 + 重定向）。 */
export interface SimpleCommand {
  name: string;
  args: string[];
  redirects: Array<{ op: TokenType; target: string }>;
}

/** 管道链（多条简单命令通过 | 连接）。 */
export interface Pipeline {
  commands: SimpleCommand[];
}

/** 命令链（多条管道通过 &&、||、; 连接）。 */
export interface CommandChain {
  pipelines: Array<{ pipeline: Pipeline; separator: "AND" | "OR" | "SEMICOLON" | "END" }>;
}

/** 词法分析：把命令字符串分割成 token。 */
export function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const c = input[i]!;
    // 跳过空白
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    // 管道
    if (c === "|") {
      if (input[i + 1] === "|") {
        tokens.push({ type: "OR", value: "||" });
        i += 2;
      } else {
        tokens.push({ type: "PIPE", value: "|" });
        i++;
      }
      continue;
    }
    // 逻辑与
    if (c === "&") {
      if (input[i + 1] === "&") {
        tokens.push({ type: "AND", value: "&&" });
        i += 2;
      } else {
        // 单个 & 视为后台执行，这里简化为分号处理
        tokens.push({ type: "SEMICOLON", value: "&" });
        i++;
      }
      continue;
    }
    // 分号
    if (c === ";") {
      tokens.push({ type: "SEMICOLON", value: ";" });
      i++;
      continue;
    }
    // 重定向
    if (c === ">") {
      if (input[i + 1] === ">") {
        tokens.push({ type: "REDIRECT_APPEND", value: ">>" });
        i += 2;
      } else {
        tokens.push({ type: "REDIRECT_OUT", value: ">" });
        i++;
      }
      continue;
    }
    if (c === "<") {
      tokens.push({ type: "REDIRECT_IN", value: "<" });
      i++;
      continue;
    }
    // 数字后跟 > 视为 fd 重定向（如 2>）
    if (/[0-9]/.test(c) && input[i + 1] === ">") {
      tokens.push({ type: "REDIRECT_FD", value: c + ">" });
      i += 2;
      continue;
    }
    // 普通词（可能含引号）
    let word = "";
    while (i < input.length) {
      const ch = input[i]!;
      if (/\s/.test(ch)) break;
      if (ch === "|" || ch === "&" || ch === ";" || ch === ">" || ch === "<") break;
      if (ch === '"' || ch === "'") {
        // 引号内容整体作为一个词的一部分
        const quote = ch;
        i++; // 跳过开引号
        while (i < input.length && input[i] !== quote) {
          word += input[i]!;
          i++;
        }
        i++; // 跳过闭引号
        continue;
      }
      word += ch;
      i++;
    }
    if (word.length > 0) {
      tokens.push({ type: "WORD", value: word });
    }
  }
  return tokens;
}

/** 语法分析：把 token 列表解析为命令链。 */
export function parseCommand(input: string): CommandChain {
  const tokens = tokenize(input);
  const chain: CommandChain = { pipelines: [] };
  let currentPipeline: SimpleCommand[] = [];
  let currentCmd: SimpleCommand | null = null;

  function finishCmd(): void {
    if (currentCmd) {
      currentPipeline.push(currentCmd);
      currentCmd = null;
    }
  }
  function finishPipeline(sep: "AND" | "OR" | "SEMICOLON" | "END"): void {
    finishCmd();
    if (currentPipeline.length > 0) {
      chain.pipelines.push({ pipeline: { commands: currentPipeline }, separator: sep });
      currentPipeline = [];
    }
  }

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.type === "WORD") {
      if (!currentCmd) {
        currentCmd = { name: t.value, args: [], redirects: [] };
      } else {
        currentCmd.args.push(t.value);
      }
    } else if (t.type === "PIPE") {
      finishCmd();
      // 下一个 token 开始新命令
    } else if (t.type === "AND") {
      finishPipeline("AND");
    } else if (t.type === "OR") {
      finishPipeline("OR");
    } else if (t.type === "SEMICOLON") {
      finishPipeline("SEMICOLON");
    } else if (
      t.type === "REDIRECT_OUT" ||
      t.type === "REDIRECT_APPEND" ||
      t.type === "REDIRECT_IN" ||
      t.type === "REDIRECT_FD"
    ) {
      // 下一个 token 是重定向目标
      const next = tokens[i + 1];
      if (next && next.type === "WORD") {
        if (currentCmd) {
          currentCmd.redirects.push({ op: t.type, target: next.value });
        }
        i++; // 跳过目标 token
      }
    }
  }
  finishPipeline("END");
  return chain;
}

/** 判断路径是否指向根/家目录/通配符（危险删除目标）。 */
function isDangerousPath(target: string): boolean {
  if (target === "/" || target === "~" || target === "$HOME") return true;
  if (target === "*" || target === ".") return true;
  // / 结尾的根级路径
  if (target === "/." || target === "/*") return true;
  return false;
}

/** 判断 rm 命令是否危险（带 -r/-f 且目标是根/家目录/通配符）。 */
function isDangerousRm(cmd: SimpleCommand): string | null {
  const hasRecursive = cmd.args.some((a) => /^-[a-zA-Z]*r/.test(a) || /^--recursive/.test(a));
  const hasForce = cmd.args.some((a) => /^-[a-zA-Z]*f/.test(a) || /^--force/.test(a));
  if (!hasRecursive && !hasForce) return null;
  // 检查非标志参数（即删除目标）
  const targets = cmd.args.filter((a) => !a.startsWith("-"));
  for (const t of targets) {
    if (isDangerousPath(t)) return `递归删除危险目标：${t}`;
    // 绝对根路径
    if (t === "/" || /^\/\s*$/.test(t)) return `递归删除根目录：${t}`;
  }
  return null;
}

/** 判断是否为管道执行远程脚本（curl/wget | sh/bash）。 */
function isPipeToShell(pipeline: Pipeline): string | null {
  if (pipeline.commands.length < 2) return null;
  const hasRemote = pipeline.commands.some(
    (c) => c.name === "curl" || c.name === "wget",
  );
  if (!hasRemote) return null;
  const hasShell = pipeline.commands.some(
    (c) => c.name === "sh" || c.name === "bash" || c.name === "zsh" || c.name === "fish",
  );
  if (hasShell) return "管道执行远程脚本";
  return null;
}

/** 判断 dd 是否写块设备。 */
function isDangerousDd(cmd: SimpleCommand): string | null {
  const ofArg = cmd.args.find((a) => a.startsWith("of="));
  if (ofArg && ofArg.includes("/dev/")) return `dd 写块设备：${ofArg}`;
  return null;
}

/** 判断重定向是否指向块设备。 */
function isDangerousRedirect(cmd: SimpleCommand): string | null {
  for (const r of cmd.redirects) {
    if (/^\/dev\/(sd|nvme|disk|hd)/.test(r.target)) {
      return `重定向到块设备：${r.target}`;
    }
  }
  return null;
}

/** 判断是否为 fork 炸弹（:(){:|:&} 模式）。 */
function isForkBomb(input: string): string | null {
  // fork 炸弹的典型模式：:(){:|:&};: 或 :(){ :|:& };:
  if (/:\s*\(\s*\)\s*\{\s*:\s*\|/.test(input)) return "fork 炸弹";
  return null;
}

/** 判断单条命令是否危险，返回危险原因或 null。 */
function analyzeSimpleCommand(cmd: SimpleCommand): string | null {
  if (cmd.name === "sudo") return "提权命令";
  // mkfs 系列命令：mkfs、mkfs.ext4、mkfs.xfs、mkfs.btrfs 等
  if (cmd.name === "mkfs" || cmd.name.startsWith("mkfs.")) return "格式化文件系统";
  if (cmd.name === "rm") return isDangerousRm(cmd);
  if (cmd.name === "dd") return isDangerousDd(cmd);
  if (cmd.name === "chmod") {
    const hasR = cmd.args.some((a) => /^-[a-zA-Z]*R/.test(a) || /^--recursive/.test(a));
    const has777 = cmd.args.includes("777");
    if (hasR && has777) return "递归 777";
  }
  if (cmd.name === "git") {
    const sub = cmd.args[0];
    if (sub === "push") {
      const hasForce = cmd.args.some((a) => a === "--force" || a === "-f");
      if (hasForce) return "强推覆盖远端";
    }
  }
  if (cmd.name === "npm" || cmd.name === "yarn") {
    if (cmd.args[0] === "publish") return "发布包到仓库";
  }
  return isDangerousRedirect(cmd);
}

/** AST 级危险命令分析：返回危险原因或 null。 */
export function findDangerousByAst(input: string): string | null {
  // fork 炸弹需要特殊匹配（含特殊字符，普通解析会出错）
  const forkBomb = isForkBomb(input);
  if (forkBomb) return forkBomb;

  const chain = parseCommand(input);
  for (const { pipeline } of chain.pipelines) {
    // 管道级检查
    const pipeDanger = isPipeToShell(pipeline);
    if (pipeDanger) return pipeDanger;
    // 逐条命令检查
    for (const cmd of pipeline.commands) {
      const danger = analyzeSimpleCommand(cmd);
      if (danger) return danger;
    }
  }
  return null;
}
