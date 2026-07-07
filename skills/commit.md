---
name: commit
description: 根据当前 git 改动生成一条规范的提交信息
---

请根据当前 git 改动生成提交信息：

1. 用 executeCommand 运行 `git status` 与 `git diff`（必要时 `git diff --staged`）了解改动内容。
2. 归纳改动意图，生成简洁的提交信息：首行一句话概述（不超过 50 字），需要时空一行再列要点。
3. 只输出建议的提交信息文本，不要自动执行 `git commit`，除非用户明确要求。
