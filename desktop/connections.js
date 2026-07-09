"use strict";
// 连接管理模块：密钥加解密、连接档案、API 连接测试、项目专属连接。
// 导出工厂函数 setupConnections(ctx)，接收共享上下文，返回工具函数。

function setupConnections(ctx) {
  const { store, saveStore, dbgLog, logErr, safeStorage } = ctx;

  function setApiKey(v) {
    const val = String(v || "").trim();
    try {
      if (val && safeStorage.isEncryptionAvailable()) {
        store.settings.apiKeyEnc = safeStorage.encryptString(val).toString("base64");
        store.settings.apiKey = "";
        return;
      }
    } catch (e) { logErr("setApiKey", e); }
    store.settings.apiKey = val;
    delete store.settings.apiKeyEnc;
  }

  function storedApiKey() {
    const enc = store.settings.apiKeyEnc;
    if (enc) {
      try { if (safeStorage.isEncryptionAvailable()) return safeStorage.decryptString(Buffer.from(enc, "base64")); }
      catch (e) { logErr("apiKeyDecrypt", e); }
    }
    return (store.settings.apiKey || "").trim();
  }

  // 把界面里设置的服务地址 / API Key / 模型覆盖到配置上。
  // 生效配置：默认用全局设置；传了 cwd 且该项目存过自己的连接（projectConn）→ 用项目自己的。
  function effectiveConfig(base, cwd) {
    const pc = cwd && store.projectConn ? store.projectConn[cwd] : null;
    const model = (pc && pc.model) || store.settings.model || base.model;
    const baseUrl = (((pc && pc.baseUrl) || store.settings.baseUrl) || "").trim() || base.baseUrl;
    const apiKey = pc ? (pc.apiKeyEnc ? decKey(pc.apiKeyEnc) : "") : (storedApiKey() || base.apiKey);
    return Object.assign({}, base, { model, baseUrl, apiKey });
  }

  // 把当前活跃连接快照到「本项目专属连接」——用户在某项目里换了模型，就记成这个项目的。
  function snapshotProjectConn(cwd) {
    if (!cwd) return;
    store.projectConn = store.projectConn || {};
    store.projectConn[cwd] = { baseUrl: store.settings.baseUrl || "", model: store.settings.model || "", apiKeyEnc: store.settings.apiKeyEnc || "" };
    saveStore();
    dbgLog("[snapshotProjectConn] cwd=" + cwd + " 保存 → model=" + store.settings.model + ", baseUrl=" + store.settings.baseUrl + ", hasKey=" + !!store.settings.apiKeyEnc);
  }

  // 切到某项目时，把它专属的连接恢复成全局活跃。
  function applyProjectConn(cwd) {
    const pc = cwd && store.projectConn ? store.projectConn[cwd] : null;
    if (!pc) { dbgLog("[applyProjectConn] cwd=" + cwd + " 无专属连接（保持 store.settings.model=" + store.settings.model + ", baseUrl=" + store.settings.baseUrl + "）"); return; }
    store.settings.baseUrl = pc.baseUrl || "";
    store.settings.model = pc.model || "";
    if (pc.apiKeyEnc) store.settings.apiKeyEnc = pc.apiKeyEnc; else delete store.settings.apiKeyEnc;
    store.settings.contextWindow = 0;
    dbgLog("[applyProjectConn] cwd=" + cwd + " 恢复 → model=" + store.settings.model + ", baseUrl=" + store.settings.baseUrl + ", hasKey=" + !!pc.apiKeyEnc);
  }

  // 连接档案列表（脱敏，不发密钥给界面）
  function profilesForUi() {
    return (store.connProfiles || []).map(function (p) { return { id: p.id, name: p.name, baseUrl: p.baseUrl, model: p.model, hasKey: !!p.keyEnc }; });
  }

  function encKey(v) {
    const val = String(v || "").trim();
    if (!val) return "";
    try { if (safeStorage.isEncryptionAvailable()) return safeStorage.encryptString(val).toString("base64"); } catch (e) { logErr("encKey", e); }
    return "plain:" + val;
  }

  function decKey(enc) {
    if (!enc) return "";
    if (enc.startsWith("plain:")) return enc.slice(6);
    try { if (safeStorage.isEncryptionAvailable()) return safeStorage.decryptString(Buffer.from(enc, "base64")); } catch (e) { logErr("decKey", e); }
    return "";
  }

  // 判断是否本地模型：baseUrl 指向 localhost/127.0.0.1/[::1]/0.0.0.0 即为本地。
  // 本地 MLX/Ollama/LM Studio 等易陷入循环，需要 loopGuard 卡死检测；API 模型不需要。
  function isLocalModel(baseUrl) {
    const url = String(baseUrl || "").trim();
    if (!url) return false;
    return /localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0|\.local(:\d+)?\/?$/i.test(url);
  }

  // 测试 API 连接：请求 /models 端点，返回 { connected, modelCount }。
  async function testConnection(baseUrl, apiKey, timeoutMs) {
    if (timeoutMs === undefined) timeoutMs = 4000;
    const base = String(baseUrl || "").replace(/\/$/, "");
    var connected = false, modelCount = 0;
    try {
      const headers = {}; if (apiKey) headers.authorization = "Bearer " + apiKey;
      const ctrl = new AbortController(); var to = setTimeout(function () { ctrl.abort(); }, timeoutMs);
      const r = await fetch(base + "/models", { headers: headers, signal: ctrl.signal }); clearTimeout(to);
      if (r.ok) { connected = true; var j = await r.json(); modelCount = ((j.data || j.models || []) || []).length; }
    } catch (e2) { logErr("main", e2); }
    return { connected: connected, modelCount: modelCount };
  }

  return { setApiKey, storedApiKey, effectiveConfig, snapshotProjectConn, applyProjectConn, profilesForUi, encKey, decKey, testConnection, isLocalModel };
}

module.exports = { setupConnections };