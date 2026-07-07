// 终端日志与颜色工具：所有用户可见输出统一走这里，便于后续替换为更丰富的 TUI 渲染。

const CODE = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  gray: "\x1b[90m",
} as const;

type ColorName = keyof typeof CODE;

/** 给字符串上色，遇到非 TTY 环境时自动降级为纯文本，避免乱码。 */
function paint(text: string, ...colors: ColorName[]): string {
  if (!process.stdout.isTTY) {
    return text;
  }
  const prefix = colors.map((c) => CODE[c]).join("");
  return `${prefix}${text}${CODE.reset}`;
}

export const color = {
  red: (t: string) => paint(t, "red"),
  green: (t: string) => paint(t, "green"),
  yellow: (t: string) => paint(t, "yellow"),
  blue: (t: string) => paint(t, "blue"),
  magenta: (t: string) => paint(t, "magenta"),
  cyan: (t: string) => paint(t, "cyan"),
  gray: (t: string) => paint(t, "dim"),
  bold: (t: string) => paint(t, "bold"),
};

/** 所有提示性输出都写到 stderr，保持 stdout 留给模型生成的正文，便于管道组合。 */
export const logger = {
  info(msg: string): void {
    process.stderr.write(`${paint("ℹ", "cyan")} ${msg}\n`);
  },
  success(msg: string): void {
    process.stderr.write(`${paint("✔", "green")} ${msg}\n`);
  },
  warn(msg: string): void {
    process.stderr.write(`${paint("⚠", "yellow")} ${msg}\n`);
  },
  error(msg: string): void {
    process.stderr.write(`${paint("✖", "red")} ${msg}\n`);
  },
  debug(msg: string): void {
    if (process.env.AGENT_DEBUG === "1") {
      process.stderr.write(`${paint("🐛", "gray")} ${paint(msg, "dim")}\n`);
    }
  },
};
