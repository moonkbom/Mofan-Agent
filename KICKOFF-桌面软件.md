# 任务：1:1 复刻桌面软件 <codex>

> 用法：把 `<codex>` 换成本机已安装并能正常打开的软件名，然后对 Claude 说：**按 KICKOFF-桌面软件.md 执行**。
> 首次运行时 computer-use 会弹一次授权（勾选目标软件），批准后全程自动。

## 总规则

- 全程自主执行。除「必须人工」清单命中的情况外，不向我提问、不等待确认。
- 开工第一件事：创建 `.harness/tasks.yaml`（格式见文末），每个任务状态变化立即更新。Stop 门禁按它判断是否可以结束。
- 中间产物放 `.harness/`，克隆项目代码放 `app/`。

## 工作流

1. **采集**：先打开目标软件并申请 computer-use 访问权限，然后系统性遍历界面：
   - 从主界面出发，逐个打开每个菜单、每个按钮、每个设置页，每到一个新界面：截图保存 → `.harness/capture/screens/<界面名>/ref.png`
   - 记录界面之间的跳转关系（从哪个界面、通过什么操作到达）→ `.harness/capture/screens.yaml`
   - 记录关键交互流（如：新建条目 → 编辑 → 保存的完整反馈过程）→ `.harness/capture/flows.yaml`
   - 从截图汇总设计 token（色板、字体、间距、控件风格）→ `.harness/capture/tokens.yaml`
   - 找不到入口的功能不要猜测，登记为 blocked 待我带路
2. **规格**：每个界面作为一个任务写入 `tasks.yaml`，附对应参考截图路径和该界面的可见交互清单。
3. **搭建**：用 Electron + React + TypeScript 在 `app/` 建骨架（选 Electron 是因为 Playwright 可以直接驱动 Electron 应用，验证闭环全程序化），`git init` 首次 commit。
4. **逐界面实现**：对每个界面循环：
   - 按参考截图实现
   - 用 Playwright 的 `_electron.launch` 启动克隆应用，导航到对应界面截图
   - 与 `ref.png` 做 pixelmatch 比对，差异 > 8% 则修复重试（桌面控件渲染差异比网页大，阈值放宽到 8%）
   - 单界面最多 5 轮，超限标 blocked 附差异说明
   - 达标后 git commit
5. **交互流验证**：用 Playwright 在克隆上重放 `flows.yaml` 里的关键流程，行为不一致的项修复或标 blocked。
6. **收尾**：确认无原软件的图标、插画、品牌素材残留（用占位素材）→ 生成 README（运行方式 + 界面对比结果表 + 观察不到的逻辑清单）→ 最终 commit。

## 完成标准（Stop 门禁检查）

- `tasks.yaml` 所有任务 `done`（或 `blocked` 且注明原因）
- 每个界面像素差异 ≤ 8%，关键交互流重放通过
- `npm run build`（打包）通过

## 必须人工（命中即标 blocked、继续其他任务；全部卡住才停下汇报）

- 目标软件需要登录 / 激活 / 授权的部分
- 采集时找不到入口的界面（等我操作一遍带路）
- 单界面修复 5 轮仍 > 8%

## 边界

- 只做黑盒观察：**不反编译、不拆包目标软件的二进制和资源文件**
- 图标、插画、品牌素材一律用占位替代，布局和交互模式可以复刻
- 观察不到的内部逻辑（算法、同步策略等）不要编造：列入 README 的 open-questions 清单，等我补充说明后再实现

## tasks.yaml 格式（严格遵守，门禁脚本按此解析）

```yaml
tasks:
  - id: capture
    title: 遍历采集目标软件
    status: pending   # 只允许 pending / running / done / failed / blocked / skipped
  - id: screen-main
    title: 主界面
    status: pending
    # blocked 时加一行 reason 说明原因
```
