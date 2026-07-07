/** @type {import('tailwindcss').Config} */

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    container: {
      center: true,
    },
    extend: {
      colors: {
        // Codex IDE 视图调色板（Spec v1 §2）：单一来源，组件用 bg-codex-panel / text-codex-accent 引用
        codex: {
          bg: "#0B0F17",      // 主底
          panel: "#111827",   // 玻璃面板
          accent: "#4F8CFF",  // 品牌点缀（聚焦/激活/高亮）
          ink: "#E5E7EB",     // 主文字
          sub: "#9CA3AF",     // 次要文字
          dim: "#6B7280",     // 提示文字
          mute: "#4B5563",    // 禁用文字
          code: "#0A0E14",    // 代码/终端底
        },
      },
    },
  },
  plugins: [],
};
