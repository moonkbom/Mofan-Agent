// SSRF 防护:拦截对内网/元数据地址的请求,防止模型被诱导探测内网或窃取云凭据。
// 校验链:协议白名单 → 主机名黑名单 → IP 直连校验 → DNS 解析后 IP 校验(防域名指向内网)。
// safeFetch 在此基础上手动跟随重定向,每跳都重新校验,避免重定向绕过。

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** 内网/保留 IP 段匹配规则。IPv4 用前缀正则,IPv6 用前缀正则覆盖常见形式。 */
const PRIVATE_IP_PATTERNS: ReadonlyArray<{ re: RegExp; label: string }> = [
  { re: /^127\./, label: "回环地址(127/8)" },
  { re: /^10\./, label: "私有网络(10/8)" },
  { re: /^172\.(1[6-9]|2\d|3[01])\./, label: "私有网络(172.16/12)" },
  { re: /^192\.168\./, label: "私有网络(192.168/16)" },
  { re: /^169\.254\./, label: "链路本地/云元数据(169.254/16)" },
  { re: /^0\./, label: "本网段(0/8)" },
  { re: /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, label: "运营商级 NAT(100.64/10)" },
  { re: /^198\.(1[89])\./, label: "基准测试(198.18/15)" },
  { re: /^::1$/, label: "IPv6 回环" },
  { re: /^fc00:/i, label: "IPv6 唯一本地(FC00::/7)" },
  { re: /^fd/i, label: "IPv6 唯一本地(FC00::/7)" },
  { re: /^fe80:/i, label: "IPv6 链路本地(FE80::/10)" },
  { re: /^::ffff:/i, label: "IPv4 映射 IPv6(需进一步校验)" },
];

/** 云厂商元数据主机名黑名单(直连即可窃取实例凭据)。 */
const METADATA_HOSTS = new Set([
  "metadata.google.internal", // GCP
  "metadata", // GCP 短名
  "169.254.169.254", // AWS / Azure / 阿里云 元数据
  "metadata.tencentyun.com", // 腾讯云元数据
  "100.100.100.200", // 阿里云元数据
  "metadata.azure.com", // Azure
]);

export interface SsrfCheckResult {
  safe: boolean;
  reason?: string;
}

/** 校验单个 IP 字符串是否为内网/保留地址。 */
function isPrivateIp(ip: string): { private: boolean; label?: string } {
  // IPv4 映射的 IPv6 地址(::ffff:1.2.3.4),提取内嵌 IPv4 再校验
  const v4Mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (v4Mapped && v4Mapped[1]) {
    return isPrivateIp(v4Mapped[1]);
  }
  for (const { re, label } of PRIVATE_IP_PATTERNS) {
    if (re.test(ip)) return { private: true, label };
  }
  return { private: false };
}

/**
 * SSRF 安全校验:校验 URL 主机是否安全。
 * 含 DNS 解析后的 IP 校验,防止域名指向内网(基础 DNS rebinding 防护)。
 */
export async function isSsrfSafe(url: string): Promise<SsrfCheckResult> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { safe: false, reason: "URL 格式无效" };
  }

  // 仅允许 http/https 协议(挡住 file://、gopher://、dict:// 等)
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { safe: false, reason: `禁止协议:${parsed.protocol}` };
  }

  // URL.hostname 对 IPv6 可能返回 [::1] 形式,剥离方括号后再校验
  const rawHost = parsed.hostname.toLowerCase();
  const host = rawHost.startsWith("[") && rawHost.endsWith("]")
    ? rawHost.slice(1, -1)
    : rawHost;

  // 元数据主机名黑名单
  if (METADATA_HOSTS.has(host)) {
    return { safe: false, reason: `禁止访问云元数据地址:${host}` };
  }

  // localhost 类主机名
  if (host === "localhost" || host.endsWith(".localhost")) {
    return { safe: false, reason: `禁止访问本地主机:${host}` };
  }

  // 若主机名本身是 IP(IPv4 或 IPv6,URL.hostname 已剥离端口与方括号),直接校验
  if (isIP(host) !== 0) {
    const r = isPrivateIp(host);
    if (r.private) {
      return { safe: false, reason: `禁止访问内网地址:${host}(${r.label})` };
    }
    return { safe: true };
  }

  // 域名:DNS 解析后校验所有返回的 IP(防域名指向内网)
  let addrs: string[];
  try {
    const records = await lookup(host, { all: true });
    addrs = records.map((r) => r.address);
  } catch {
    return { safe: false, reason: `域名解析失败:${host}` };
  }

  if (addrs.length === 0) {
    return { safe: false, reason: `域名无解析结果:${host}` };
  }

  for (const addr of addrs) {
    const r = isPrivateIp(addr);
    if (r.private) {
      return { safe: false, reason: `域名 ${host} 解析到内网地址 ${addr}(${r.label})` };
    }
  }

  return { safe: true };
}

const MAX_REDIRECTS = 5;
const DEFAULT_TIMEOUT_MS = 30_000;

interface SafeFetchOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
}

/**
 * 带 SSRF 校验的 fetch:每个重定向目标都校验,超时可中断。
 * 手动跟随重定向(redirect: "manual"),每跳重新做 SSRF 校验,避免重定向绕过。
 */
export async function safeFetch(
  url: string,
  options: SafeFetchOptions = {},
): Promise<Response> {
  const { headers = {}, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  let currentUrl = url;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const check = await isSsrfSafe(currentUrl);
    if (!check.safe) {
      throw new Error(`SSRF 防护拦截:${check.reason}`);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    try {
      res = await fetch(currentUrl, {
        headers,
        redirect: "manual",
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(`请求超时(${timeoutMs}ms):${currentUrl}`, { cause: err });
      }
      throw err;
    }
    clearTimeout(timer);

    // 3xx 重定向:取出 Location,解析为绝对 URL 后进入下一跳校验
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) {
        throw new Error(`重定向响应缺少 Location 头:${currentUrl}`);
      }
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    return res;
  }

  throw new Error(`重定向次数超过上限(${MAX_REDIRECTS})`);
}
