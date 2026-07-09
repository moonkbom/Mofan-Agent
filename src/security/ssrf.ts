// SSRF 防护:拦截对内网/元数据地址的请求,防止模型被诱导探测内网或窃取云凭据。
// 校验链:协议白名单 → 主机名黑名单 → IP 直连校验(含 IPv4 规范化与 IPv6 展开) → DNS 解析后 IP 校验。
// safeFetch 用 http/https 模块的 lookup 选项 pin 住已校验的 IP,根除 DNS Rebinding。
// 重定向时跨域剥离敏感头,全局超时避免重定向链路 DoS。

import * as http from "node:http";
import * as https from "node:https";
import { lookup } from "node:dns/promises";
import type { LookupAddress, LookupOptions } from "node:dns";
import { isIP } from "node:net";

/** IPv4 私有/保留段(基于规范化后的点分十进制前缀匹配)。 */
const PRIVATE_IPV4_PATTERNS: ReadonlyArray<{ re: RegExp; label: string }> = [
  { re: /^127\./, label: "回环地址(127/8)" },
  { re: /^10\./, label: "私有网络(10/8)" },
  { re: /^172\.(1[6-9]|2\d|3[01])\./, label: "私有网络(172.16/12)" },
  { re: /^192\.168\./, label: "私有网络(192.168/16)" },
  { re: /^169\.254\./, label: "链路本地/云元数据(169.254/16)" },
  { re: /^0\./, label: "本网段(0/8)" },
  { re: /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, label: "运营商级 NAT(100.64/10)" },
  { re: /^198\.(1[89])\./, label: "基准测试(198.18/15)" },
  { re: /^255\./, label: "广播地址(255/8)" },
  { re: /^192\.0\.[02]\./, label: "协议保留(192.0.0/24,192.0.2/24)" },
  { re: /^198\.51\.100\./, label: "示例网络(TEST-NET-2)" },
  { re: /^203\.0\.113\./, label: "示例网络(TEST-NET-3)" },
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

/** 跨域重定向时需剥离的敏感请求头(小写匹配)。 */
const SENSITIVE_REQUEST_HEADERS = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
  "x-auth-token",
  "x-csrf-token",
]);

export interface SsrfCheckResult {
  safe: boolean;
  reason?: string;
}

/**
 * 把 IPv4 字符串规范化为点分十进制。
 * 覆盖十进制(2130706433)、八进制(0177.0.0.1)、十六进制(0x7f000001)、混合形式。
 * 非法格式返回 null。
 */
function normalizeIPv4(str: string): string | null {
  const s = str.trim();
  if (s.length === 0) return null;

  // 纯十进制(如 2130706433 = 127.0.0.1)
  if (/^\d+$/.test(s)) {
    const num = Number.parseInt(s, 10);
    if (!Number.isSafeInteger(num) || num < 0 || num > 0xffffffff) return null;
    return [(num >>> 24) & 0xff, (num >>> 16) & 0xff, (num >>> 8) & 0xff, num & 0xff].join(".");
  }

  // 纯十六进制(0x7f000001)
  if (/^0x[0-9a-f]+$/i.test(s)) {
    const num = Number.parseInt(s, 16);
    if (!Number.isSafeInteger(num) || num < 0 || num > 0xffffffff) return null;
    return [(num >>> 24) & 0xff, (num >>> 16) & 0xff, (num >>> 8) & 0xff, num & 0xff].join(".");
  }

  // 点分形式:每段可能是十进制/八进制/十六进制
  const parts = s.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => {
    if (/^0x[0-9a-f]+$/i.test(p)) return Number.parseInt(p, 16);
    if (/^0\d+$/.test(p)) return Number.parseInt(p, 8);
    if (/^\d+$/.test(p)) return Number.parseInt(p, 10);
    return Number.NaN;
  });
  if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null;
  return nums.join(".");
}

/**
 * 把 IPv6 字符串展开为 8 段 16 位无符号整数数组(无压缩)。
 * 覆盖 :: 压缩、IPv4-mapped(::ffff:1.2.3.4)、IPv4-compatible(::1.2.3.4)、完整形式。
 * 非法格式返回 null。
 */
function expandIPv6(ip: string): number[] | null {
  let s = ip.trim();
  if (s.length === 0) return null;
  // 去掉 URL 中的方括号
  if (s.startsWith("[") && s.endsWith("]")) s = s.slice(1, -1);
  // 去掉 zone id(%eth0)
  const zoneIdx = s.indexOf("%");
  if (zoneIdx !== -1) s = s.slice(0, zoneIdx);

  // 提取尾部嵌入的 IPv4(如 ::ffff:1.2.3.4 中的 1.2.3.4)
  let v4Parts: [number, number, number, number] | null = null;
  const v4Match = s.match(/:((?:\d{1,3}\.){3}\d{1,3})$/);
  if (v4Match && v4Match[1]) {
    const parts = v4Match[1].split(".").map((p) => Number.parseInt(p, 10));
    if (parts.length === 4 && parts.every((p) => p >= 0 && p <= 255)) {
      v4Parts = [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
      s = s.slice(0, s.length - v4Match[1].length);
      if (s.endsWith(":")) s = s.slice(0, -1);
    } else {
      return null;
    }
  }

  // 处理 :: 压缩(最多一个)
  const halves = s.split("::");
  if (halves.length > 2) return null;

  const parseSeg = (seg: string): number | null => {
    if (seg === "") return null;
    const n = Number.parseInt(seg, 16);
    if (Number.isNaN(n) || n < 0 || n > 0xffff) return null;
    return n;
  };

  let head: string[];
  let tail: string[];
  let hasDoubleColon: boolean;
  if (halves.length === 2) {
    hasDoubleColon = true;
    head = halves[0] ? halves[0]!.split(":") : [];
    tail = halves[1] ? halves[1]!.split(":") : [];
  } else {
    hasDoubleColon = false;
    head = s.split(":");
    tail = [];
  }

  const headNums = head.map(parseSeg);
  if (headNums.some((n) => n === null)) return null;
  const tailNums = tail.map(parseSeg);
  if (tailNums.some((n) => n === null)) return null;

  const v4Segs = v4Parts ? 2 : 0;
  const totalNeeded = 8;
  const missing = totalNeeded - headNums.length - tailNums.length - v4Segs;

  if (!hasDoubleColon) {
    // 无压缩:head 必须正好填满(减去 v4 段)
    if (missing !== 0) return null;
  } else {
    if (missing < 0) return null;
  }

  const result: number[] = [
    ...(headNums as number[]),
    ...new Array(missing).fill(0),
    ...(tailNums as number[]),
  ];
  if (v4Parts) {
    result.push((v4Parts[0] << 8) | v4Parts[1]);
    result.push((v4Parts[2] << 8) | v4Parts[3]);
  }

  if (result.length !== totalNeeded) return null;
  return result;
}

/** 基于 8 段判断 IPv6 是否为私有/保留地址。 */
function isPrivateIPv6Parts(parts: number[]): { private: boolean; label?: string } {
  // ::1 回环(前 7 段为 0,第 8 段为 1)
  if (parts.slice(0, 7).every((p) => p === 0) && parts[7] === 1) {
    return { private: true, label: "IPv6 回环(::1)" };
  }
  // :: 未指定地址
  if (parts.every((p) => p === 0)) {
    return { private: true, label: "IPv6 未指定地址(::)" };
  }
  // IPv4-mapped: ::ffff:0:0/96(前 5 段为 0,第 6 段为 0xffff)→ 递归校验嵌入的 IPv4
  if (parts.slice(0, 5).every((p) => p === 0) && parts[5] === 0xffff) {
    const v4 = [(parts[6]! >> 8) & 0xff, parts[6]! & 0xff, (parts[7]! >> 8) & 0xff, parts[7]! & 0xff];
    return isPrivateIp(v4.join("."));
  }
  // IPv4-compatible: ::x:y/96(前 6 段为 0,且非 ::1,非 ::ffff:)→ 递归校验嵌入的 IPv4
  if (parts.slice(0, 6).every((p) => p === 0) && (parts[6] !== 0 || parts[7] !== 0)) {
    const v4 = [(parts[6]! >> 8) & 0xff, parts[6]! & 0xff, (parts[7]! >> 8) & 0xff, parts[7]! & 0xff];
    return isPrivateIp(v4.join("."));
  }
  // fc00::/7(前 7 位为 1111110)
  if ((parts[0]! >>> 9) === 0b1111110) {
    return { private: true, label: "IPv6 唯一本地(FC00::/7)" };
  }
  // fe80::/10(前 10 位为 1111111010)
  if ((parts[0]! >>> 6) === (0xfe80 >>> 6)) {
    return { private: true, label: "IPv6 链路本地(FE80::/10)" };
  }
  // 2001:db8::/32(文档示例)
  if (parts[0] === 0x2001 && parts[1] === 0xdb8) {
    return { private: true, label: "IPv6 文档示例(2001:db8::/32)" };
  }
  // 100::/64 丢弃前缀(惰性)
  if (parts[0] === 0x0100 && parts.slice(1, 6).every((p) => p === 0)) {
    return { private: true, label: "IPv6 丢弃前缀(100::/64)" };
  }
  return { private: false };
}

/** 校验单个 IP 字符串是否为内网/保留地址(含 IPv4 规范化与 IPv6 展开)。 */
function isPrivateIp(ip: string): { private: boolean; label?: string } {
  // 优先尝试 IPv4 规范化(覆盖十进制/八进制/十六进制)
  const v4 = normalizeIPv4(ip);
  if (v4) {
    for (const { re, label } of PRIVATE_IPV4_PATTERNS) {
      if (re.test(v4)) return { private: true, label };
    }
    return { private: false };
  }
  // 尝试 IPv6 展开(覆盖所有压缩/完整/IPv4-mapped 形式)
  const v6 = expandIPv6(ip);
  if (v6) {
    return isPrivateIPv6Parts(v6);
  }
  return { private: false };
}

/**
 * SSRF 安全校验:校验 URL 主机是否安全。
 * 含 DNS 解析后的 IP 校验,防止域名指向内网。
 * 注意:本函数只校验,不做 DNS pinning,safeFetch 在此基础上 pin 住 IP 防 rebinding。
 */
export async function isSsrfSafe(url: string): Promise<SsrfCheckResult> {
  const r = await resolveAndPin(url);
  if (!r.safe) return { safe: false, reason: r.reason };
  return { safe: true };
}

/** 内部:校验并返回 pin 住的 IP 列表(供 safeFetch 直连用)。 */
async function resolveAndPin(
  url: string,
): Promise<SsrfCheckResult & { ips?: string[] }> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { safe: false, reason: "URL 格式无效" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { safe: false, reason: `禁止协议:${parsed.protocol}` };
  }

  const rawHost = parsed.hostname.toLowerCase();
  const host = rawHost.startsWith("[") && rawHost.endsWith("]")
    ? rawHost.slice(1, -1)
    : rawHost;

  if (METADATA_HOSTS.has(host)) {
    return { safe: false, reason: `禁止访问云元数据地址:${host}` };
  }
  if (host === "localhost" || host.endsWith(".localhost")) {
    return { safe: false, reason: `禁止访问本地主机:${host}` };
  }

  // isIP 识别的标准 IPv4/IPv6(已去方括号)
  if (isIP(host) !== 0) {
    const r = isPrivateIp(host);
    if (r.private) {
      return { safe: false, reason: `禁止访问内网地址:${host}(${r.label})` };
    }
    return { safe: true, ips: [host] };
  }

  // 非标准 IP 格式(十进制 2130706433、十六进制 0x7f000001 等)
  const normalized = normalizeIPv4(host);
  if (normalized) {
    const r = isPrivateIp(normalized);
    if (r.private) {
      return { safe: false, reason: `禁止访问内网地址:${host}(${r.label})` };
    }
    return { safe: true, ips: [normalized] };
  }

  // 域名:DNS 解析后校验所有返回的 IP
  let addrs: LookupAddress[];
  try {
    addrs = await lookup(host, { all: true });
  } catch {
    return { safe: false, reason: `域名解析失败:${host}` };
  }
  if (addrs.length === 0) {
    return { safe: false, reason: `域名无解析结果:${host}` };
  }
  for (const addr of addrs) {
    const r = isPrivateIp(addr.address);
    if (r.private) {
      return { safe: false, reason: `域名 ${host} 解析到内网地址 ${addr.address}(${r.label})` };
    }
  }
  return { safe: true, ips: addrs.map((a) => a.address) };
}

const MAX_REDIRECTS = 5;
const DEFAULT_TIMEOUT_MS = 30_000;
const GLOBAL_TIMEOUT_MS = 60_000;

interface SafeFetchOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
}

/** safeFetch 返回的 Response 子集(兼容调用方 res.ok/status/headers.get/text)。 */
export interface SafeFetchResponse {
  ok: boolean;
  status: number;
  statusText: string;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
  url: string;
}

/** 跨域重定向时剥离敏感请求头。 */
function stripSensitiveHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (!SENSITIVE_REQUEST_HEADERS.has(k.toLowerCase())) {
      out[k] = v;
    }
  }
  return out;
}

/** 用 http/https 模块直连已校验的 IP(通过 lookup 选项 pin 住,根除 DNS Rebinding)。 */
function pinnedRequest(
  url: string,
  parsed: URL,
  ips: string[],
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<SafeFetchResponse> {
  return new Promise((resolve, reject) => {
    const ip = ips[0]!;
    const family = ip.includes(":") ? 6 : 4;
    const port = parsed.port
      ? Number.parseInt(parsed.port, 10)
      : parsed.protocol === "https:"
        ? 443
        : 80;
    const path = parsed.pathname + parsed.search;
    const isHttps = parsed.protocol === "https:";
    const lib = isHttps ? https : http;

    const reqHeaders: Record<string, string> = { ...headers, Host: parsed.host };

    const lookupFn = (
      _hostname: string,
      _opts: LookupOptions,
      cb: (err: NodeJS.ErrnoException | null, address: string, family: number) => void,
    ): void => {
      cb(null, ip, family);
    };

    const reqOptions: http.RequestOptions = {
      hostname: ip,
      port,
      path,
      method: "GET",
      headers: reqHeaders,
      timeout: timeoutMs,
      lookup: lookupFn as unknown as http.RequestOptions["lookup"],
    };

    // HTTPS:用原始 hostname 做 SNI 与证书校验(而非 IP)
    if (isHttps) {
      (reqOptions as https.RequestOptions).servername = parsed.hostname;
    }

    const req = lib.request(reqOptions, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf-8");
        const status = res.statusCode ?? 200;
        resolve({
          ok: status >= 200 && status < 300,
          status,
          statusText: res.statusMessage ?? "",
          headers: {
            get(name: string): string | null {
              const key = name.toLowerCase();
              const val = res.headers[key];
              if (val === undefined) return null;
              if (Array.isArray(val)) return val[0] ?? null;
              return val;
            },
          },
          text: () => Promise.resolve(body),
          url,
        });
      });
    });

    req.on("error", (err: Error) => {
      if (err.message === "request timed out" || (err as NodeJS.ErrnoException).code === "ETIMEDOUT") {
        reject(new Error(`请求超时(${timeoutMs}ms):${url}`, { cause: err }));
      } else {
        reject(err);
      }
    });
    req.on("timeout", () => {
      req.destroy(new Error(`请求超时(${timeoutMs}ms):${url}`));
    });

    req.end();
  });
}

/**
 * 带 SSRF 校验 + DNS pinning 的 fetch:
 * 1. 每跳先 resolveAndPin 校验域名/IP 并拿到已校验 IP 列表
 * 2. 用 http/https 的 lookup 选项直连已校验 IP(根除 DNS Rebinding)
 * 3. 重定向时跨域剥离敏感头
 * 4. 全局超时避免重定向链路 DoS
 */
export async function safeFetch(
  url: string,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResponse> {
  const { headers = {}, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  let currentUrl = url;
  let currentHeaders = { ...headers };
  const globalDeadline = Date.now() + Math.min(GLOBAL_TIMEOUT_MS, timeoutMs * (MAX_REDIRECTS + 1));

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const remaining = globalDeadline - Date.now();
    if (remaining <= 0) {
      throw new Error(`全局超时(${GLOBAL_TIMEOUT_MS}ms):重定向链路过长`);
    }

    const check = await resolveAndPin(currentUrl);
    if (!check.safe || !check.ips || check.ips.length === 0) {
      throw new Error(`SSRF 防护拦截:${check.reason ?? "未知原因"}`);
    }

    const parsed = new URL(currentUrl);
    const hopTimeout = Math.min(timeoutMs, remaining);
    const res = await pinnedRequest(currentUrl, parsed, check.ips, currentHeaders, hopTimeout);

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) {
        throw new Error(`重定向响应缺少 Location 头:${currentUrl}`);
      }
      const nextUrl = new URL(location, currentUrl).toString();
      const nextParsed = new URL(nextUrl);
      // 跨域(不同 host)时剥离敏感头
      if (nextParsed.host !== parsed.host) {
        currentHeaders = stripSensitiveHeaders(currentHeaders);
      }
      // 307/308 跨域且含请求体时更严格:本实现只支持 GET,无 body,无需特殊处理
      currentUrl = nextUrl;
      continue;
    }

    return res;
  }

  throw new Error(`重定向次数超过上限(${MAX_REDIRECTS})`);
}
