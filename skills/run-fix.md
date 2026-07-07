---
name: run-fix
description: 运行项目/测试，失败就修复再重跑，循环直到通过（Codex 式自愈循环）
---

按"跑 → 修 → 重跑"循环执行，直到命令成功退出（退出码 0）：

1. 确定要运行的命令：用户给了就用用户的；没给就从 package.json scripts / README / Makefile 里找最合理的（dev/test/build），并告诉用户你选了哪个。
2. 用 executeCommand 运行它（长驻服务用 bgStart + bgOutput 观察输出）。
3. 若失败：
   - 通读错误输出，定位到具体文件与行；
   - 用 readFile 查看相关代码，判断根因（不要只改表象）；
   - 用 editFile/applyPatch 修复；
   - **重新运行同一命令**验证。
4. 重复第 3 步，直到成功。若同一错误修两次仍不过，停下来向用户说明卡点与两种可选方案，不要无脑重试。
5. 成功后汇报：跑的什么命令、修了哪些文件、每处为什么这么改。
