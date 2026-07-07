// SSRF 防护单元测试:覆盖内网 IP、元数据主机名、非法协议、IPv6、DNS 解析等场景。

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { isSsrfSafe } from "../src/security/ssrf.js";

describe("isSsrfSafe - 内网 IPv4 直连应被拒", () => {
  const cases: Array<{ url: string; label: string }> = [
    { url: "http://127.0.0.1/", label: "回环" },
    { url: "http://127.1.2.3:8080/", label: "回环带端口" },
    { url: "http://10.0.0.1/", label: "10/8" },
    { url: "http://172.16.0.1/", label: "172.16/12 起始" },
    { url: "http://172.31.255.255/", label: "172.16/12 结束" },
    { url: "http://192.168.1.1/", label: "192.168/16" },
    { url: "http://169.254.169.254/latest/meta-data/", label: "云元数据" },
    { url: "http://0.0.0.0/", label: "0/8" },
    { url: "http://100.64.0.1/", label: "运营商级 NAT" },
    { url: "http://198.18.0.1/", label: "基准测试" },
  ];
  for (const { url, label } of cases) {
    test(`拒绝 ${label}:${url}`, async () => {
      const r = await isSsrfSafe(url);
      assert.equal(r.safe, false, `${url} 应被拒`);
      assert.ok(r.reason, `${url} 应有拒绝理由`);
    });
  }
});

describe("isSsrfSafe - 172.15/172.32 边界应通过(非私有段)", () => {
  test("172.15.0.1 不属私有段", async () => {
    const r = await isSsrfSafe("http://172.15.0.1/");
    // 172.15 是公网段,通过 SSRF 校验(不保证可达,仅校验非内网)
    assert.equal(r.safe, true);
  });
  test("172.32.0.1 不属私有段", async () => {
    const r = await isSsrfSafe("http://172.32.0.1/");
    assert.equal(r.safe, true);
  });
});

describe("isSsrfSafe - IPv6 内网应被拒", () => {
  test("拒绝 ::1 回环", async () => {
    const r = await isSsrfSafe("http://[::1]/");
    assert.equal(r.safe, false);
    assert.match(r.reason ?? "", /回环/);
  });
  test("拒绝 fe80:: 链路本地", async () => {
    const r = await isSsrfSafe("http://[fe80::1]/");
    assert.equal(r.safe, false);
  });
  test("拒绝 fc00:: 唯一本地", async () => {
    const r = await isSsrfSafe("http://[fc00::1]/");
    assert.equal(r.safe, false);
  });
});

describe("isSsrfSafe - localhost 与元数据主机名应被拒", () => {
  const cases = [
    "http://localhost/",
    "http://localhost:3000/",
    "http://foo.localhost/",
    "http://metadata.google.internal/",
    "http://metadata/",
    "http://metadata.tencentyun.com/",
    "http://100.100.100.200/",
    "http://metadata.azure.com/",
  ];
  for (const url of cases) {
    test(`拒绝 ${url}`, async () => {
      const r = await isSsrfSafe(url);
      assert.equal(r.safe, false, `${url} 应被拒`);
    });
  }
});

describe("isSsrfSafe - 非法协议应被拒", () => {
  const cases = [
    "file:///etc/passwd",
    "gopher://127.0.0.1/",
    "dict://127.0.0.1:6379/INFO",
    "ftp://example.com/",
    "javascript:alert(1)",
  ];
  for (const url of cases) {
    test(`拒绝 ${url}`, async () => {
      const r = await isSsrfSafe(url);
      assert.equal(r.safe, false, `${url} 应被拒`);
      assert.match(r.reason ?? "", /协议/);
    });
  }
});

describe("isSsrfSafe - 无效 URL 应被拒", () => {
  test("空字符串", async () => {
    const r = await isSsrfSafe("");
    assert.equal(r.safe, false);
  });
  test("非 URL 字符串", async () => {
    const r = await isSsrfSafe("not a url");
    assert.equal(r.safe, false);
  });
  test("仅协议无主机", async () => {
    const r = await isSsrfSafe("http://");
    assert.equal(r.safe, false);
  });
});

describe("isSsrfSafe - 公网 IP 直连应通过", () => {
  test("8.8.8.8(Google DNS)通过", async () => {
    const r = await isSsrfSafe("http://8.8.8.8/");
    assert.equal(r.safe, true);
  });
  test("1.1.1.1(Clflare DNS)通过", async () => {
    const r = await isSsrfSafe("http://1.1.1.1/");
    assert.equal(r.safe, true);
  });
});

describe("isSsrfSafe - DNS 解析场景", () => {
  test(".invalid 域名应被拒(解析失败或解析到保留段)", async () => {
    const r = await isSsrfSafe("http://nonexistent-domain-xyz-abc.invalid/");
    assert.equal(r.safe, false);
  });
  test("公网域名解析为公网 IP 应通过", {
    skip: "依赖公网 DNS 环境;某些 DNS 劫持/VPN 环境会把 example.com 解析到保留段(如 198.18.x)导致用例失败,但这恰是 SSRF 防护正确的表现",
  }, async () => {
    const r = await isSsrfSafe("https://example.com/");
    assert.equal(r.safe, true, `example.com 应通过,reason=${r.reason ?? ""}`);
  });
});
