# 在 GitHub Actions 里使用 Agent（CI 集成）

Agent 的命令行版支持无头运行（`--json` 一次性执行），可以直接放进 GitHub Actions 工作流，
实现「PR 自动审查」「定时体检」等自动化（对标 Claude Code 的 GitHub Actions 集成）。

## 前提

GitHub 的运行器访问不到你本机的推理服务（127.0.0.1），所以 CI 里必须用**可公网访问的
OpenAI 兼容 API**（如 OpenAI、DeepSeek、Moonshot，或你自己部署的服务）。在仓库的
`Settings → Secrets and variables → Actions` 里配置：

| Secret | 说明 |
|---|---|
| `LLM_BASE_URL` | 例如 `https://api.deepseek.com/v1` |
| `LLM_MODEL` | 例如 `deepseek-chat` |
| `LLM_API_KEY` | 对应服务的密钥 |

## 示例一：PR 自动代码审查

把下面文件放到仓库的 `.github/workflows/agent-review.yml`：

```yaml
name: Agent PR 审查
on:
  pull_request:
    types: [opened, synchronize]

jobs:
  review:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: 安装 Agent
        run: npm ci && npm run build
      - name: 运行审查
        env:
          LLM_BASE_URL: ${{ secrets.LLM_BASE_URL }}
          LLM_MODEL: ${{ secrets.LLM_MODEL }}
          LLM_API_KEY: ${{ secrets.LLM_API_KEY }}
        run: |
          git diff origin/${{ github.base_ref }}...HEAD > /tmp/pr.diff
          node dist/index.js "请审查 /tmp/pr.diff 里的代码改动，指出正确性问题、安全隐患和可改进点，用中文输出审查报告" \
            --auto --json > /tmp/review.json
          node -e "const r=require('/tmp/review.json'); require('fs').writeFileSync('/tmp/review.md', r.text || '（无输出）')"
      - name: 把审查结果发到 PR 评论
        uses: actions/github-script@v7
        with:
          script: |
            const fs = require('fs');
            const body = fs.readFileSync('/tmp/review.md', 'utf8');
            await github.rest.issues.createComment({
              owner: context.repo.owner,
              repo: context.repo.repo,
              issue_number: context.issue.number,
              body: '## 🤖 Agent 审查报告\n\n' + body,
            });
```

## 示例二：每日定时任务

```yaml
name: Agent 每日体检
on:
  schedule:
    - cron: "0 1 * * *"   # 每天 UTC 01:00（北京 09:00）
  workflow_dispatch: {}

jobs:
  daily:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci && npm run build
      - env:
          LLM_BASE_URL: ${{ secrets.LLM_BASE_URL }}
          LLM_MODEL: ${{ secrets.LLM_MODEL }}
          LLM_API_KEY: ${{ secrets.LLM_API_KEY }}
        run: |
          node dist/index.js "检查项目的测试是否全部通过（npm test），若有失败请分析原因并给出修复建议" --auto --json
```

## 说明与安全

- `--auto` 会跳过所有确认（CI 无人值守必须）；工作流权限按需最小化（上面只给了 PR 评论权限）。
- Agent 的危险命令黑名单在 CI 中同样生效。
- 建议先在私有仓库试运行，确认输出符合预期后再推广。
- 本仓库当前尚未初始化 git；启用前先 `git init` 并推到 GitHub。
