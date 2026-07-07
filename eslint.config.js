// 仓库根 ESLint（扁平配置）：核心 TS + 桌面/插件 JS。ui/ 有自己的配置，不在此范围。
// 取向：抓真问题（未用变量、可疑逻辑），不打风格仗；空 catch 允许（容错兜底是本项目的既定模式）。
import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist/**", "node_modules/**", "ui/**", "release/**",
      "desktop/hud/**", "desktop/release/**", "desktop/node_modules/**", "desktop/vendor.js",
    ],
  },
  {
    files: ["src/**/*.ts", "tests/**/*.ts"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    rules: {
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-useless-assignment": "off", // 「先初始化、try 里再赋值」是本项目惯用式，误报多
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": "off",
      "prefer-const": ["error", { destructuring: "all" }],
    },
  },
  {
    files: ["desktop/*.js", "desktop/*.cjs", "vscode/*.js", "vscode/*.cjs"],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "commonjs",
      globals: {
        require: "readonly", module: "writable", process: "readonly", __dirname: "readonly",
        console: "readonly", setTimeout: "readonly", clearTimeout: "readonly",
        setInterval: "readonly", clearInterval: "readonly", fetch: "readonly",
        AbortController: "readonly", Buffer: "readonly", URL: "readonly",
        window: "readonly", document: "readonly",
      },
    },
    rules: {
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-useless-assignment": "off",
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
);
