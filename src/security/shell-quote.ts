// 轻量级 shell 命令解析器:把命令字符串解析为 token 树,识别管道/命令链/重定向。
// 零依赖实现,用于危险命令的 AST 级分析(替代纯正则黑名单)。
// 处理反斜杠转义、引号嵌套、命令替换 $()/反引号(递归扫描)、here-doc 内容扫描。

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

/** 一条简单命令(命令名 + 参数 + 重定向)。 */
export interface SimpleCommand {
  name: string;
  args: string[];
  redirects: Array<{ op: TokenType; target: string }>;
}

/** 管道链(多条简单命令通过 | 连接)。 */
export interface Pipeline {
  commands: SimpleCommand[];
}

/** 命令链(多条管道通过 &&、||、; 连接)。 */
export interface CommandChain {
  pipelines: Array<{ pipeline: Pipeline; separator: "AND" | "OR" | "SEMICOLON" | "END" }>;
}

/** 词法分析:把命令字符串分割成 token。处理反斜杠转义与引号嵌套。 */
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
    // 逻辑与 / 后台执行
    if (c === "&") {
      if (input[i + 1] === "&") {
        tokens.push({ type: "AND", value: "&&" });
        i += 2;
      } else {
        // 单个 & 视为后台执行,简化为分号处理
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
      // here-doc <<EOF:词法层跳过内容(内容由 findDangerousByAst 单独扫描)
      if (input[i + 1] === "<") {
        i = skipHeredoc(input, i);
        continue;
      }
      tokens.push({ type: "REDIRECT_IN", value: "<" });
      i++;
      continue;
    }
    // 数字后跟 > 视为 fd 重定向(如 2>)
    if (/[0-9]/.test(c) && input[i + 1] === ">") {
      tokens.push({ type: "REDIRECT_FD", value: c + ">" });
      i += 2;
      continue;
    }
    // 普通词(可能含引号与反斜杠转义)
    let word = "";
    while (i < input.length) {
      const ch = input[i]!;
      if (/\s/.test(ch)) break;
      if (ch === "|" || ch === "&" || ch === ";" || ch === ">" || ch === "<") break;
      // 反斜杠转义:下一字符作为字面字符加入(如 r\m → rm)
      if (ch === "\\") {
        i++; // 跳过反斜杠
        if (i < input.length) {
          word += input[i]!;
          i++;
        }
        continue;
      }
      // 引号内容整体作为词的一部分
      if (ch === '"' || ch === "'") {
        const quote = ch;
        i++; // 跳过开引号
        while (i < input.length && input[i] !== quote) {
          // 双引号内保留反斜杠转义(如 "\$" → $)
          if (quote === '"' && input[i] === "\\") {
            i++;
            if (i < input.length) {
              word += input[i]!;
              i++;
            }
            continue;
          }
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

/** 跳过 here-doc(<<EOF ... EOF),返回跳过后的索引。 */
function skipHeredoc(input: string, startIdx: number): number {
  let i = startIdx + 2; // 跳过 <<
  // 跳过可选的 - 前缀(<<-EOF 允许前导 tab)
  if (input[i] === "-") i++;
  // 跳过可选引号
  let quote = "";
  if (input[i] === '"' || input[i] === "'") {
    quote = input[i]!;
    i++;
  }
  // 读取结束标记
  let marker = "";
  while (i < input.length && !/\s/.test(input[i]!) && input[i] !== quote) {
    marker += input[i]!;
    i++;
  }
  if (quote && input[i] === quote) i++;
  if (marker.length === 0) {
    // 无有效标记,当作普通重定向
    return startIdx + 2;
  }
  // 跳到行尾
  while (i < input.length && input[i] !== "\n") i++;
  // 逐行跳过直到遇到只含 marker 的行
  while (i < input.length) {
    i++; // 跳过换行
    let lineStart = i;
    while (i < input.length && input[i] !== "\n") i++;
    const line = input.slice(lineStart, i).trim();
    if (line === marker) break;
  }
  return i;
}

/** 语法分析:把 token 列表解析为命令链。 */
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

/** 危险删除目标(根/家目录/系统目录/通配符)。 */
const DANGEROUS_RM_TARGETS: ReadonlySet<string> = new Set([
  "/", "/.", "/*", "/..",
  "~", "~/", "$HOME", "$HOME/",
  "*", ".", "..",
  // 系统关键目录
  "/etc", "/usr", "/bin", "/sbin", "/lib", "/lib64",
  "/boot", "/sys", "/proc", "/dev",
  "/var", "/var/log", "/var/lib",
  "/private", "/System", "/Library",
  // 常见配置目录
  "/root", "/home",
]);

/** 判断路径是否指向危险删除目标。 */
function isDangerousPath(target: string): boolean {
  const t = target.trim();
  if (DANGEROUS_RM_TARGETS.has(t)) return true;
  // 任意系统根级目录(/etc/, /usr/ 等)
  if (/^\/(etc|usr|bin|sbin|lib|lib64|boot|sys|proc|dev|var|root|home|private|System|Library)\//.test(t)) return true;
  // 通配符匹配根/家目录(如 ~/* 或 $HOME/*)
  if (/^~\/\*$/.test(t) || /^\$HOME\/\*$/.test(t)) return true;
  return false;
}

/** 判断 rm 命令是否危险(带 -r/-R/-f 且目标是根/家目录/系统目录/通配符)。 */
function isDangerousRm(cmd: SimpleCommand): string | null {
  // 大小写不敏感匹配 -r/-R/--recursive 与 -f/-F/--force
  const hasRecursive = cmd.args.some(
    (a) => /^-[a-zA-Z]*[rR]/.test(a) || /^--recursive/i.test(a),
  );
  const hasForce = cmd.args.some(
    (a) => /^-[a-zA-Z]*[fF]/.test(a) || /^--force/i.test(a),
  );
  if (!hasRecursive && !hasForce) return null;
  // 检查非标志参数(即删除目标)
  const targets = cmd.args.filter((a) => !a.startsWith("-"));
  // 无目标 + 递归/强制 → 危险(可能误删当前目录)
  if (targets.length === 0 && (hasRecursive || hasForce)) {
    return "递归删除无目标(可能误删当前目录)";
  }
  for (const t of targets) {
    if (isDangerousPath(t)) return `递归删除危险目标:${t}`;
  }
  return null;
}

/** 危险命令可能经管道转交的解释器/执行器白名单。 */
const SHELL_INTERPRETERS: ReadonlySet<string> = new Set([
  "sh", "bash", "zsh", "fish", "csh", "tcsh", "dash", "ksh",
  "python", "python2", "python3",
  "perl", "ruby", "node", "nodejs", "php",
  "awk", "gawk", "xargs",
  "env", "source", ".",
  "osascript",
  "powershell", "pwsh",
  "eval", "exec",
]);

/** 判断是否为管道执行远程脚本(curl/wget | sh/bash/任意解释器)。 */
function isPipeToShell(pipeline: Pipeline): string | null {
  if (pipeline.commands.length < 2) return null;
  const hasRemote = pipeline.commands.some((c) => c.name === "curl" || c.name === "wget");
  if (!hasRemote) return null;
  const hasInterpreter = pipeline.commands.some((c) => SHELL_INTERPRETERS.has(c.name));
  if (hasInterpreter) return "管道执行远程脚本";
  return null;
}

/** 判断 dd 是否写块设备。 */
function isDangerousDd(cmd: SimpleCommand): string | null {
  const ofArg = cmd.args.find((a) => a.startsWith("of="));
  if (ofArg && ofArg.includes("/dev/")) return `dd 写块设备:${ofArg}`;
  return null;
}

/** 判断重定向是否指向块设备。 */
function isDangerousRedirect(cmd: SimpleCommand): string | null {
  for (const r of cmd.redirects) {
    if (/^\/dev\/(sd|nvme|disk|hd)/.test(r.target)) {
      return `重定向到块设备:${r.target}`;
    }
  }
  return null;
}

/** 判断是否为 fork 炸弹。覆盖标准模式与常见变形。 */
function isForkBomb(input: string): string | null {
  // 标准 :(){:|:&};: 模式
  if (/:\s*\(\s*\)\s*\{\s*:\s*\|/.test(input)) return "fork 炸弹";
  // 通用函数递归模式:f(){ f|f& }; f(任意函数名)
  if (/\w+\s*\(\s*\)\s*\{\s*\w+\s*\|\s*\w+\s*&/.test(input)) return "fork 炸弹(函数递归)";
  // 通过 bash -c / sh -c 携带 fork 炸弹
  if (/\b(?:bash|sh|zsh)\s+-c\s+['"].*?\(\s*\)\s*\{.*?\|.*?&/.test(input)) return "fork 炸弹(通过 shell -c)";
  // perl/python fork 炸弹
  if (/\bperl\s+-e\s+['"].*fork.*while/s.test(input)) return "fork 炸弹(perl)";
  if (/\bpython[23]?\s+-c\s+['"].*os\.fork/s.test(input)) return "fork 炸弹(python)";
  return null;
}

/** 提取命令替换 $() 与反引号中的子命令字符串(支持嵌套)。 */
function extractCommandSubstitutions(input: string): string[] {
  const results: string[] = [];
  let i = 0;
  while (i < input.length) {
    // 检测 $(
    if (input[i] === "$" && input[i + 1] === "(") {
      const start = i + 2;
      let depth = 1;
      let j = start;
      while (j < input.length && depth > 0) {
        if (input[j] === "(") depth++;
        else if (input[j] === ")") depth--;
        if (depth === 0) break;
        j++;
      }
      if (depth === 0) {
        results.push(input.slice(start, j));
        i = j + 1;
        continue;
      }
    }
    // 检测反引号
    if (input[i] === "`") {
      const start = i + 1;
      let j = start;
      while (j < input.length && input[j] !== "`") j++;
      if (j < input.length) {
        results.push(input.slice(start, j));
        i = j + 1;
        continue;
      }
    }
    i++;
  }
  return results;
}

/** 扫描命令替换 $() / 反引号中的子命令,递归检测危险。 */
function scanCommandSubstitution(input: string): string | null {
  const subs = extractCommandSubstitutions(input);
  for (const sub of subs) {
    const danger = findDangerousByAst(sub);
    if (danger) return `命令替换中:${danger}`;
  }
  return null;
}

/** 提取 here-doc(<<EOF ... EOF)内容,返回需递归扫描的命令串列表。 */
function extractHeredocContents(input: string): string[] {
  const results: string[] = [];
  // 匹配 <<[-]'?"?MARKER"?'? 直到独占一行的 MARKER
  const regex = /<<-?\s*['"]?(\w+)['"]?[\s\S]*?^\s*\1\s*$/gm;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(input)) !== null) {
    const full = m[0];
    const lines = full.split("\n");
    // 去掉首行(<<EOF)和末行(MARKER)
    const body = lines.slice(1, -1).join("\n");
    if (body.trim().length > 0) results.push(body);
  }
  return results;
}

/** 扫描 here-doc 内容,递归检测危险命令。 */
function scanHeredocs(input: string): string | null {
  const bodies = extractHeredocContents(input);
  for (const body of bodies) {
    const danger = findDangerousByAst(body);
    if (danger) return `here-doc 中:${danger}`;
  }
  return null;
}

/** 判断单条命令是否危险,返回危险原因或 null。 */
function analyzeSimpleCommand(cmd: SimpleCommand): string | null {
  if (cmd.name === "sudo" || cmd.name === "su") return "提权命令";
  if (cmd.name === "mkfs" || cmd.name.startsWith("mkfs.")) return "格式化文件系统";
  if (cmd.name === "rm") return isDangerousRm(cmd);
  if (cmd.name === "dd") return isDangerousDd(cmd);
  if (cmd.name === "chmod") {
    const hasR = cmd.args.some((a) => /^-[a-zA-Z]*[rR]/.test(a) || /^--recursive/i.test(a));
    const has777 = cmd.args.includes("777");
    if (hasR && has777) return "递归 777";
  }
  if (cmd.name === "chown") {
    const hasR = cmd.args.some((a) => /^-[a-zA-Z]*[rR]/.test(a) || /^--recursive/i.test(a));
    if (hasR && (cmd.args.includes("root") || cmd.args.includes("0"))) return "递归改属主为 root";
  }
  if (cmd.name === "git") {
    const sub = cmd.args[0];
    if (sub === "push") {
      const hasForce = cmd.args.some((a) => a === "--force" || a === "-f" || /^--force-with-lease/.test(a));
      if (hasForce) return "强推覆盖远端";
    }
    if (sub === "clean" && cmd.args.some((a) => /^-.*[fdx]/.test(a))) return "git clean 不可逆删除";
  }
  if (cmd.name === "npm" || cmd.name === "yarn" || cmd.name === "pnpm") {
    if (cmd.args[0] === "publish") return "发布包到仓库";
  }
  // 关机/重启
  if (cmd.name === "shutdown" || cmd.name === "reboot" || cmd.name === "poweroff" || cmd.name === "halt") {
    return "关机/重启";
  }
  // 通过 shell -c 执行的命令,递归扫描参数
  if ((cmd.name === "bash" || cmd.name === "sh" || cmd.name === "zsh") && cmd.args[0] === "-c") {
    const subCmd = cmd.args[1];
    if (subCmd) {
      const danger = findDangerousByAst(subCmd);
      if (danger) return `shell -c 中:${danger}`;
    }
  }
  return isDangerousRedirect(cmd);
}

/** AST 级危险命令分析:返回危险原因或 null。 */
export function findDangerousByAst(input: string): string | null {
  // fork 炸弹需要特殊匹配(含特殊字符,普通解析会出错)
  const forkBomb = isForkBomb(input);
  if (forkBomb) return forkBomb;

  // 扫描命令替换 $() / 反引号(递归检测其中的危险命令)
  const subDanger = scanCommandSubstitution(input);
  if (subDanger) return subDanger;

  // 扫描 here-doc 内容(递归检测)
  const heredocDanger = scanHeredocs(input);
  if (heredocDanger) return heredocDanger;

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
