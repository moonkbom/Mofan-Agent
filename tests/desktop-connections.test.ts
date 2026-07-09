import { describe, it } from "node:test";
import assert from "node:assert";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { setupConnections } = require(path.join(__dirname, "..", "desktop", "connections.js"));

// 模拟 safeStorage（Electron API，Node 测试环境不可用）
function createMockSafeStorage() {
  const store = new Map();
  return {
    isEncryptionAvailable: () => true,
    encryptString: (v) => {
      const b64 = Buffer.from("enc:" + v).toString("base64");
      store.set(b64, v);
      return Buffer.from(b64, "utf8");
    },
    decryptString: (buf) => {
      const b64 = Buffer.isBuffer(buf) ? buf.toString("utf8") : String(buf);
      return store.get(b64) || "";
    },
  };
}

function createMockCtx(overrides = {}) {
  const store = {
    settings: {
      model: "default-model",
      baseUrl: "http://127.0.0.1:8888/v1",
      apiKey: "",
      apiKeyEnc: "",
    },
    connProfiles: [],
    projectConn: {},
    ...overrides.storeOverrides,
  };
  const safeStorage = createMockSafeStorage();
  return {
    store,
    saveStore: () => {},
    dbgLog: () => {},
    logErr: () => {},
    safeStorage,
    ...overrides,
  };
}

describe("connections 模块", () => {
  describe("encKey / decKey 往返测试", () => {
    it("加密后解密应得原文", () => {
      const ctx = createMockCtx();
      const conn = setupConnections(ctx);
      const original = "sk-test-key-12345";
      const encrypted = conn.encKey(original);
      assert.ok(encrypted.length > 0, "加密结果不应为空");
      assert.ok(!encrypted.startsWith("plain:"), "不应使用明文回退");
      const decrypted = conn.decKey(encrypted);
      assert.strictEqual(decrypted, original, "解密后应得原文");
    });

    it("空字符串加密返回空字符串", () => {
      const ctx = createMockCtx();
      const conn = setupConnections(ctx);
      assert.strictEqual(conn.encKey(""), "");
      assert.strictEqual(conn.encKey("  "), "");
    });

    it("空字符串解密返回空字符串", () => {
      const ctx = createMockCtx();
      const conn = setupConnections(ctx);
      assert.strictEqual(conn.decKey(""), "");
      assert.strictEqual(conn.decKey(null), "");
    });

    it("明文回退格式 plain: 解密正确", () => {
      const ctx = createMockCtx();
      const conn = setupConnections(ctx);
      assert.strictEqual(conn.decKey("plain:mykey"), "mykey");
    });
  });

  describe("profilesForUi 脱敏", () => {
    it("不返回 keyEnc 原文", () => {
      const ctx = createMockCtx({
        storeOverrides: {
          connProfiles: [
            { id: "p1", name: "test", baseUrl: "http://example.com/v1", model: "gpt-4", keyEnc: "secret-encrypted-value" },
          ],
        },
      });
      const conn = setupConnections(ctx);
      const profiles = conn.profilesForUi();
      assert.strictEqual(profiles.length, 1);
      assert.strictEqual(profiles[0].id, "p1");
      assert.strictEqual(profiles[0].name, "test");
      assert.strictEqual(profiles[0].hasKey, true, "hasKey 应为 true");
      assert.strictEqual(profiles[0].keyEnc, undefined, "不应返回 keyEnc 原文");
    });

    it("无密钥时 hasKey 为 false", () => {
      const ctx = createMockCtx({
        storeOverrides: {
          connProfiles: [
            { id: "p2", name: "nokey", baseUrl: "http://example.com/v1", model: "local" },
          ],
        },
      });
      const conn = setupConnections(ctx);
      const profiles = conn.profilesForUi();
      assert.strictEqual(profiles[0].hasKey, false);
    });
  });

  describe("effectiveConfig 配置合并", () => {
    it("无项目专属连接时使用全局设置", () => {
      const ctx = createMockCtx({
        storeOverrides: {
          settings: { model: "global-model", baseUrl: "http://global:8888/v1", apiKey: "global-key" },
        },
      });
      const conn = setupConnections(ctx);
      const config = conn.effectiveConfig({ model: "fallback", baseUrl: "http://fallback/v1", apiKey: "" }, "/some/project");
      assert.strictEqual(config.model, "global-model");
      assert.strictEqual(config.baseUrl, "http://global:8888/v1");
      assert.strictEqual(config.apiKey, "global-key");
    });

    it("有项目专属连接时优先使用项目设置", () => {
      const ctx = createMockCtx({
        storeOverrides: {
          settings: { model: "global-model", baseUrl: "http://global:8888/v1", apiKey: "global-key" },
          projectConn: {
            "/my/project": { model: "proj-model", baseUrl: "http://proj:8888/v1", apiKeyEnc: "" },
          },
        },
      });
      const conn = setupConnections(ctx);
      const config = conn.effectiveConfig({ model: "fallback", baseUrl: "http://fallback/v1", apiKey: "" }, "/my/project");
      assert.strictEqual(config.model, "proj-model");
      assert.strictEqual(config.baseUrl, "http://proj:8888/v1");
    });

    it("全局设置缺失时回退到 base 参数", () => {
      const ctx = createMockCtx({
        storeOverrides: {
          settings: { model: "", baseUrl: "", apiKey: "" },
        },
      });
      const conn = setupConnections(ctx);
      const config = conn.effectiveConfig({ model: "fallback-model", baseUrl: "http://fallback/v1", apiKey: "fb-key" }, "/some/project");
      assert.strictEqual(config.model, "fallback-model");
      assert.strictEqual(config.baseUrl, "http://fallback/v1");
      assert.strictEqual(config.apiKey, "fb-key");
    });
  });

  describe("testConnection", () => {
    it("无效 URL 返回 { connected: false, modelCount: 0 }", async () => {
      const ctx = createMockCtx();
      const conn = setupConnections(ctx);
      const result = await conn.testConnection("http://127.0.0.1:1/v1", "", 1000);
      assert.strictEqual(result.connected, false);
      assert.strictEqual(result.modelCount, 0);
    });

    it("空 URL 不崩溃", async () => {
      const ctx = createMockCtx();
      const conn = setupConnections(ctx);
      const result = await conn.testConnection("", "", 1000);
      assert.strictEqual(result.connected, false);
    });
  });

  describe("setApiKey / storedApiKey", () => {
    it("设置密钥后能正确读取", () => {
      const ctx = createMockCtx();
      const conn = setupConnections(ctx);
      conn.setApiKey("my-test-api-key");
      // 由于 safeStorage 可用，密钥应加密存储
      assert.strictEqual(ctx.store.settings.apiKey, "");
      assert.ok(ctx.store.settings.apiKeyEnc, "应有加密后的密钥");
      const retrieved = conn.storedApiKey();
      assert.strictEqual(retrieved, "my-test-api-key");
    });

    it("空密钥清除存储", () => {
      const ctx = createMockCtx();
      const conn = setupConnections(ctx);
      conn.setApiKey("some-key");
      conn.setApiKey("");
      assert.strictEqual(conn.storedApiKey(), "");
    });
  });
});