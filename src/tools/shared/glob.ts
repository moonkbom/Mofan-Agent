// glob 与 ripgrep 共享工具：模式转换、ripgrep 探测。
// 供 search/grep、search/glob 复用。

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/** 把简单 glob（支持 ** / * / ?）转成锚定的正则，用于无 ripgrep 时的回退匹配。 */
export function globToRegExp(glob: string): RegExp {
  let re = "";
  let i = 0;
  while (i < glob.length) {
    const c = glob[i]!;
    if (c === "*" && glob[i + 1] === "*") {
      if (glob[i + 2] === "/") {
        re += "(?:.*/)?"; // **/ 匹配任意层级目录，也允许零层
        i += 3;
      } else {
        re += ".*"; // ** 匹配任意字符（含 /）
        i += 2;
      }
    } else if (c === "*") {
      re += "[^/]*"; // * 不跨目录
      i++;
    } else if (c === "?") {
      re += "[^/]";
      i++;
    } else {
      if (/[\\^$.|+()[\]{}]/.test(c)) re += "\\";
      re += c;
      i++;
    }
  }
  return new RegExp("^" + re + "$");
}

/** ripgrep 是否可用，只探测一次并缓存。 */
let ripgrepAvailable: boolean | null = null;
export async function hasRipgrep(): Promise<boolean> {
  if (ripgrepAvailable !== null) return ripgrepAvailable;
  try {
    await execFileAsync("rg", ["--version"]);
    ripgrepAvailable = true;
  } catch {
    ripgrepAvailable = false;
  }
  return ripgrepAvailable;
}
