# Go（dsh-go）开源项目全量体检、修复方案与后续开发路线图

- **生成日期**：2026-11-29
- **被检仓库**：`lotusTanglei/dsh-go`（本地工作区 `/Users/dundundebaba/sync/dsh-s-p`，当前基线 `HEAD = 67c727f` + 3 个未提交修改文件）
- **权威范围依据**：`docs/SCOPE-V1.md`（2026-11-24 冻结）、`docs/VERIFY-V1.md`（2026-11-25 验证记录）

---

## 0. 核心结论摘要（5 行速览）

1. **当前真实状态**：核心源码 `src/` 共 **83 个 TS 文件 / 14,352 行**，测试 `tests/` 共 **80 个文件 / 17,997 行**；自动门禁与 Fake Host 单测极密，但 **真实 DSH 桌面宿主端到端闭环（会话唤醒/投递/看图/Worker 往返）为 0 实证**（`docs/VERIFY-V1.md:5,36-43`）。
2. **可用性评分：10 / 22（外部或第二台电脑 30 分钟内跑不起来）**：第 1 步加载即卡在 `cordis.patch.yml:53-56` 的作者个人绝对路径与 `src/p2/role-plugin.ts:18` 的 macOS `.app` 硬编码路径；进入界面后点“批准计划”派 Worker 会卡在 `src/runtime.ts:1183` 漏调 `pump()` 导致的 60 秒假死，且 `src/workspace/runtime.ts:98` 将 `workerExecution: false` 静态写死。
3. **交互与定位分裂**：`docs/SCOPE-V1.md:47-51` 要求“一个入口用自然语言说”，但代码把主聊天框 `#go/chat`（一旦贴图就报错并禁用发送按钮，`src/client/workspace.ts:1993,1999`）与真正的会话定位/发图向导 `#go/locate`（面包屑仍为 `设置 › 管理范围 › 定位`，需跨页操作 6 步，`src/client/workspace.ts:1825,1861-1869`）拆成了两套割裂系统。
4. **跨平台硬锁冲突**：你要求“不仅仅支持 macOS 单平台”，但当前 L2 隔离层（`src/isolation/seatbelt.ts:20-23`、`src/isolation/boundary.ts:132`、`src/isolation/shell.ts:89`）100% 硬编码 `SUPPORTED_PLATFORM = 'darwin'` 与 `/usr/bin/sandbox-exec`，在 Linux / Windows 上无条件 fail-closed。
5. **方向与排期**：**收缩范围**。按每周 **2 小时** 预算，分 **S0（止血，2h）→ S1（真实 Host 闭环 + 主入口合流，5h）→ S2（三平台隔离解耦，4h）→ S3（真人实图验收封板 v1，1h）** 共 **6 周（12 小时）** 完成 v1 封板；外部数据源严格留在 v1.1。

---

## 一、项目自述与现实约束基线

| 维度 | 已确认事实与约束 |
|---|---|
| **项目名 + 一句话定位** | **Go（`dsh-go@0.1.0`）**：跑在 DeepSeek Harness（DSH）上的单机、单用户“超管”bundle——一个入口，既能控制已有的受管会话，也能自己派 Worker，进展与待决策用人话回到同一界面（`README.md:1-3`、`package.json:2-6`）。 |
| **代码位置** | 本地仓库 `/Users/dundundebaba/sync/dsh-s-p`，远端 GitHub `lotusTanglei/dsh-go`（`AGENTS.md:7`）。 |
| **现状与维护模式** | 单机自用为主（`docs/SCOPE-V1.md:84` Q4），已推送到 GitHub 开源维护索引；单人（唐磊 + Agent 辅助）维护；当前工作区含 3 个未提交文件（`src/runtime.ts`、`tests/plugin.test.ts`、`tests/workspace/runtime.test.ts`）。 |
| **你认为它解决的问题** | 在单机并行开启多个项目/会话时，无需逐个点开会话找上下文，用自然语言定位已有会话继续/纠偏/停止/发图，或派独立隔离 Worker 执行新任务，并集中处理待决策项。 |
| **你最不确定的地方** | **真实 DSH Host 联调闭环**（Fake Host 测试全绿，但真实 Desktop Host 的会话控制、冷唤醒、阶段模型、图片投递、Worker 往返尚未在真实宿主闭环）。 |
| **现实约束** | ① 每周可投入时间：**2 小时**；② 平台要求：**不仅仅支持 macOS 单平台**（需兼顾 Linux / Windows）；③ 依赖约束：不修改任何 `@deepseek-ai/*` 核心包，零原生编译依赖（内置 `node:sqlite`）。 |

---

## 二、第一步：事实底座（「事实卡」，不作评价，冲突处以代码为准）

| 维度 | 核实事实与代码证据 |
|---|---|
| **1. 实际功能与 README/代码冲突点** | **代码实际所做**：<br>1. 服务端（`src/index.ts:36-89`、`src/runtime.ts:154-1346`）：基于 `node:sqlite`（`src/store/db.ts:1`）创建 10 张持久化表（`src/store/migrations/001_init.ts`），通过 `installPanelRoutes` 注册 26 个 `POST /api/superagent/*` 接口（`src/panel/routes.ts:91`），并挂载 Router / Worker / Watchdog 三个角色预设与工具守卫（`cordis.patch.yml:3-49`、`src/tools/runtime.ts`）。<br>2. 会话控制与待决策（`src/workspace/`）：实现项目/会话范围纳入与排除（`scope-preferences.ts`）、6 阶段模型配置与 `locate` 口语意图调用（`stage-models.ts`、`stage-call.ts`）、投递前人工确认与 live/cold 会话唤醒投递（`deliveries.ts`）、PNG 原图上传与视觉能力闸（`images.ts`）、Host timed 问题回答（`session-decisions.ts`）。<br>3. Worker 隔离执行（`src/isolation/`、`src/sessions/agent-worker.ts`）：每票生成脱敏工作副本（`workcopy.ts`），通过 `ctx.agents.create` 自建票根 Agent（L1），并以 `go_bash` 调 `/usr/bin/sandbox-exec` 限制进程树只写票目录（L2）。<br><br>**README / 文档与代码不一致点（共 5 处）**：<br>① **测试数量不一致**：`README.md:28` 与 `docs/VERIFY-V1.md:13` 写 `1529 tests / 77 files`，但工作区未提交的 `tests/plugin.test.ts:17-70` 新增 2 条 `it.each` 用例，实跑为 **1,531 tests / 77 files**（另含 `tests/domain-bare.test.mjs` 共 78 个测试文件）。<br>② **迁机配置说明与硬编码冲突**：`README.md:66` 称迁机只需改 `host-runtime.json` 或设 `DSH_INSTALL_DIR`，但随包发布的 `cordis.patch.yml:53-56` 硬编码了 `/Users/dundundebaba/sync/dsh-s-p/.superagent-state`，且 `src/p2/role-plugin.ts:17-19` 完全不读 `host-runtime.json:1-4`，直接硬编码 `/Applications/DeepSeek Harness.app/...`。<br>③ **`package.json` 导出表与打包清单冲突**：`package.json:24-33` 的 `exports` 暴露了 `./p2-real-run`、`./kanban-s1-probe` 等 10 个 `./probes/*.cjs` 子路径，但 `package.json:53-70` 的 `files` 仅打包 `probes/worker-isolation`，其余 10 个导出在发布包内为悬空死链。<br>④ **打包文档与 README 导航冲突**：`README.md:46-49` 将 `docs/SCOPE-V1.md`、`docs/VERIFY-V1.md`、`docs/WORKER-ISOLATION.md`、`docs/001-domain.md` 列为核心必读，但 `package.json:62-69` 的 `files` 未包含上述文件，反而把 `README.md:57` 标为历史记录的 `docs/KANBAN-*` 及作者本机收据 `probes/worker-isolation/result.json` 打入 tarball（`npm pack --dry-run` 共 183 个文件）。<br>⑤ **执行边界状态与前端能力字段冲突**：`src/runtime.ts:1322` 的 `/health` 动态读取 `boundary.allowed`，但 `src/workspace/runtime.ts:98` 的 `/workspace` 却将 `capabilities.workerExecution: false, executionReason: 'SA_EXECUTION_BOUNDARY_UNVERIFIED'` 静态写死。 |
| **2. 技术栈、关键依赖与 License** | ・**运行时依赖**：`dependencies` 为空（0 第三方运行时依赖）；要求 `node >=24.0.0`（使用内置 `node:sqlite`）、`dsh >=0.2.2-rc.3 <0.3.0`（`package.json:37-40`）。<br>・**宿主动态加载**：`host.cjs:6-7` 通过 `createRequire` 加载宿主内置 `@deepseek-ai/schemastery`；`src/p2/role-plugin.ts:44-45` 加载宿主内置 `@deepseek-ai/dsh-tools`；`scripts/build-client.mjs:14` 在浏览器端调用 `require('react')` 复用宿主 React。<br>・**开发依赖**：`typescript@5.9.3`（Apache-2.0）、`vitest@3.2.4`（MIT）、`@types/node@^24.0.0`（MIT）（`package.json:76-80`），均活跃维护。<br>・**License 风险**：**仓库根目录无 `LICENSE` 文件**，`package.json:4` 为 `"private": true` 且无 `license` 字段（仅废弃原型目录 `.research/prototype/LICENSE` 有文件）。 |
| **3. 模块结构、数据流与扩展点** | ・**模块划分**：`src/domain`（纯状态机与不变式）、`src/store`（SQLite 迁移、仓储、原子硬链接文件锁 `src/store/db.ts:27-73`）、`src/engine`（入队、评估、派发、巡检、恢复）、`src/isolation`（工作副本与 `sandbox-exec` 写边界 `src/isolation/boundary.ts:24-78`）、`src/workspace`（工作台命令、会话控制、阶段模型、待决策、图片）、`src/panel`（HTTP 路由与设置投影）、`src/client`（单文件序列化 React 视图）、`src/p2` + `src/tools`（三角色工具注册与守卫）。<br>・**完整请求/渲染数据流**：浏览器 `fetch('/api/superagent/<route>')`（`src/client/index.ts:28`）→ `installPanelRoutes` 校验 Origin 与请求体（`src/panel/routes.ts:91-215`）→ `runtime.panelPorts`（`src/runtime.ts:1176-1332`）→ `store.transaction` 落库写持久化 fence → 调 DSH Host 服务（`ctx.agents` / `ctx.llm.prepareCall` / `ctx.userQuestions.answer`）或经 `startAgentWorker` + `IsolatedShell`（`sandbox-exec`）派发 Worker → 结果回写 SQLite → 前端定时轮询 `/api/superagent/workspace` 渲染。<br>・**预留扩展点**：`SourceRegistry`（`src/sources/registry.ts`，v1 仅挂 `SessionSource` 与 `SessionWorkSource`）、`PanelPorts`（`src/panel/routes.ts:50-84`）、6 阶段模型槽位（`src/workspace/stage-models.ts`）、三角色 `roleTools` 白名单（`src/config.ts:82-88`）。 |
| **4. 体量与测试实况** | ・**文件量**：Git 跟踪 **1,168** 个文件；其中 `src/` **83 个文件（14,352 行）**，`tests/` **80 个文件（17,997 行）**，`docs/` **71 个文件**，`probes/` **1,187 个历史探针文件**（另有未入库 `.probe/`、`.superagent-state/`、`.research/`）。最大单文件为 `src/client/workspace.ts`（2,008 行）、`src/runtime.ts`（1,346 行）、`src/panel/routes.ts`（851 行）。<br>・**测试实况**：`pnpm -s typecheck` 通过；`vitest` 共 77 个测试套件 / 1,531 条用例（单线程串行耗时约 105s）。在宿主外层 `sandbox-exec` 沙箱内运行 `vitest` 时，`tests/isolation/shell.test.ts`（5 条）、`tests/workspace/worker-isolation.test.ts`（1 条）、`tests/tools/go-bash.test.ts`（1 条）共 7 条直接调 `/usr/bin/sandbox-exec` 的用例因 macOS 禁止嵌套沙箱返回 `exitCode: 71`（`SA_GO_BASH_DENIED`）。无 `.github/workflows` CI、无 `CHANGELOG`、无 issue/PR 模板。 |
| **5. 可运行性** | **陌生人（或你在第二台非作者路径/非 macOS 电脑上）照现有文档无法跑通核心操作**。缺口：<br>① 强依赖闭源宿主 `/Applications/DeepSeek Harness.app`（`0.2.2-rc.5`，`host-runtime.json:2-3`）；<br>② `cordis.patch.yml:53-56` 写死 `/Users/dundundebaba/sync/dsh-s-p/.superagent-state`；<br>③ 非 macOS 平台因 `SUPPORTED_PLATFORM = 'darwin'`（`src/isolation/seatbelt.ts:23`）直接锁死 Worker；macOS 新机器未跑 `node probes/worker-isolation/run.mjs` 刷新 `sandbox-exec` SHA-256 收据前同样 fail-closed（`src/isolation/boundary.ts:68`）；<br>④ 宿主未配置可用 LLM Provider 时返回 `model_unavailable`（`src/workspace/runtime.ts:97`）。 |
| **6. 已读文件与未读范围** | ・**已读核查**：`README.md`、`AGENTS.md`、`package.json`、`cordis.patch.yml`、`host.cjs`、`host-runtime.json`、`tsconfig.json`、`tsconfig.build.json`、`vitest.config.ts`、`scripts/build-client.mjs`、`src/index.ts`、`src/config.ts`、`src/runtime.ts`、`src/panel/routes.ts`、`src/workspace/runtime.ts`、`src/workspace/ingress.ts`、`src/workspace/admission.ts`、`src/store/db.ts`、`src/isolation/boundary.ts`、`src/isolation/seatbelt.ts`、`src/isolation/shell.ts`、`src/sessions/agent-worker.ts`、`src/engine/eval.ts`、`src/p2/role-plugin.ts`、`src/client/index.ts`、`src/client/workspace.ts`、`probes/worker-isolation/result.json`、`docs/SCOPE-V1.md`、`docs/VERIFY-V1.md`、`tests/plugin.test.ts`、`tests/workspace/runtime.test.ts`、`tests/workspace/worker-isolation.test.ts`。<br>・**未逐行通读**：`probes/` 下其余 1,185 个历史日志、`.research/prototype/` 归档原型、以及闭源宿主 `DeepSeek Harness.app` 内部二进制实现。 |

---

## 三、第二步：三个判断（每条结论均挂代码证据）

### A. 定位与方向

| 评估维度 | 结论与证据 |
|---|---|
| **1. 实质形态 vs 自我介绍** | ・**实质形态**：深度寄生于 DeepSeek Harness（`>=0.2.2-rc.3 <0.3.0`）Cordis 容器与内部服务接口的**宿主耦合型扩展应用（Host-coupled Plugin Bundle）**（`package.json:39-51`、`host.cjs:6-13`）。<br>・**与自我介绍的冲突**：`README.md:3` 自称“一个入口，既能控制你已有的受管会话，也能自己派 Worker”，但前端实现把入口劈成了两半——主对话输入框 `#saw-draft`（`src/client/workspace.ts:1988-1999`）只能给 Router 发 `new-task`/`message`，不仅未接 `stage-locate`/`delivery`，一旦贴图还会触发 `GoImageSendBlocked` 禁用发送按钮（`src/client/workspace.ts:1993,1999`）；而真正的“定位已有会话 + 附图投递”被塞进面包屑为 `设置 › 管理范围 › 定位` 的 `#go/locate` 子面板（`src/client/workspace.ts:1825,1978`）。 |
| **2. 最接近的 3 个同类项目对比** | 1. **DSH 原生侧边栏 + `subagent` / `workspaceRegistry`（宿主原生能力，`src/runtime.ts:41-47`）**：<br>・*它有你没有的*：零配置、天然跨 macOS/Linux/Windows、直接在原会话贴图与处理所有 legacy 审批（`docs/SCOPE-V1.md:35`）。<br>・*你凭什么让人换过来*：跨项目十几个会话并行时，Go 提供**跨会话进度聚合 + 自然语言意图定位 + 投递前强制人工确认防误发 + SQLite 幂等台账**（`src/sources/session-work.ts`、`src/workspace/deliveries.ts`）。<br>2. **Claude Squad / Crystal / Agent Deck（多 Agent 本地终端编排器）**：<br>・*它有你没有的*：不绑死单一闭源桌面端，通用支持 Claude Code / Codex / Aider，基于 `git worktree` 原生跨平台。<br>・*你凭什么让人换过来*：外部编排器读不到 DSH 内部 `sessionProjections`（目标/todo/timed 问题投影，`src/runtime.ts:599-604`），也调不到 `agent.followup/inject/steer` 与 cold `resume`（`src/runtime.ts:691-780`）。<br>3. **OpenHands / SWE-agent（带容器沙箱的 Ticket 执行器）**：<br>・*它有你没有的*：基于 Docker 的跨平台统一读写与网络隔离。<br>・*你凭什么让人换过来*：Go 免 Docker 守护进程，在 DSH 进程内直接复用宿主已登录的 LLM 路由与模型目录（`src/runtime.ts:1003-1029`），通过轻量级工作副本（`src/isolation/workcopy.ts`）完成派工。 |
| **3. 目标用户与痛点真伪** | ・**目标用户**：以你本人为代表的 DSH 重度单机多项目开发者（`docs/SCOPE-V1.md:84` Q4）。<br>・**真痛点**：多会话并行时“找不到该往哪个历史会话续命、怕发错会话、想集中看跨会话待决策”（体现在 `src/sources/session-work.ts` 与 `src/workspace/deliveries.ts`）。<br>・**伪痛点（过度工程）**：在单机自用场景下，前端用 WebCrypto 重算 SHA-256 逐字段校验自己后端的 JSON 回执（`src/client/workspace.ts:652-669`）、后端手写 64 层原型链/稀疏数组 JSON 规范化（`src/workspace/admission.ts:68-95`），属于**按多租户零信任对抗标准给单机工具加戏**，挤占了打通真实 Host 闭环的时间。 |
| **4. 方向结论（四选一）** | **收缩范围**（每周仅 2 小时预算 + 真实 Host 闭环未验 `docs/VERIFY-V1.md:36-43` + 跨平台诉求与 `src/isolation/seatbelt.ts:23` 硬锁 `darwin` 正面冲突）。 |
| **5. 未来 3 个月只做哪一件事？** | **唯一主线（总预算 ≤ 12–24 小时）**：**在真实 DSH Host 上打通“单入口会话控制 + 单次 Worker 往返”闭环，并解耦 macOS 硬编码路径与单平台沙箱锁**。<br>・*为什么不先接企微/腾讯文档/GitHub Issue*：内环尚未在真实 Host 跑通前重接外部源，只会制造更多 mock 代码；<br>・*为什么不自研 Windows/Linux 内核沙箱*：每周 2 小时不可能维护三套 OS 内核沙箱探针，非 macOS 应通过 `IsolationRunner` 抽象复用 Linux `bwrap` 或 DSH Host 原生 `workspace-write` + Ticket 工作副本。 |

---

### B. 可用性评分（总分：10 / 22）

| 评估维度 | 得分 (0/1/2) | 证据（文件:行 / 行为） |
|---|---:|---|
| **1. 安装启动** | **0** | `cordis.patch.yml:53-56` 硬编码 `/Users/dundundebaba/sync/dsh-s-p/.superagent-state`，`src/p2/role-plugin.ts:18` 硬编码 `/Applications/DeepSeek Harness.app/...`，换目录或非 macOS 直接启动失败。 |
| **2. 配置管理** | **1** | `src/config.ts:94-156` 具备完整 Schemastery 校验与默认值，但 `stateDir` 强制要求外部传入绝对路径（`src/config.ts:98,132`），且 `src/p2/role-plugin.ts:17-19` 绕过了 `host-runtime.json`。 |
| **3. 错误处理** | **2** | `src/panel/routes.ts:98-101` 与所有业务服务统一返回结构化固定错误码（如 `SA_GO_BASH_DENIED`、`delivery_wake_conflict`），不泄露堆栈与私有路径。 |
| **4. 文档（快速开始·API·示例）** | **1** | `docs/` 下有 71 篇设计/验证文档，但无从零安装到完成第一次点击的 Quickstart；且 `package.json:53-70` 打包漏掉了 `README.md:46-49` 主推的 `docs/SCOPE-V1.md` 与 `docs/VERIFY-V1.md`。 |
| **5. 测试** | **1** | 77 个套件 / 1,531 条单测覆盖极密，但① **真实 DSH Host 端到端联调测试为 0**（`docs/VERIFY-V1.md:36-43`）；② 在外层沙箱下跑 `vitest` 有 3 个文件 7 条用例因嵌套 `sandbox-exec` 报 `exitCode: 71`。 |
| **6. 性能与资源占用** | **1** | 运行时 `node:sqlite` WAL 轻量，但 `vitest.config.ts:6-7` 强制单线程串行跑完全量测试耗时 **105.35 秒**，且 Git 跟踪了 **1,187 个 `probes/` 文件**导致仓库臃肿。 |
| **7. 安全（漏洞·硬编码·越权）** | **2** | 零第三方运行时依赖、无硬编码密钥，具备 Origin 校验（`src/panel/routes.ts:145-165`）、日志脱敏（`src/store/codec.ts`）、工作副本秘密过滤（`src/isolation/workcopy.ts`）及进程树写边界。 |
| **8. 兼容性（版本·浏览器·系统）** | **0** | `src/isolation/seatbelt.ts:20-23` 写死 `SUPPORTED_PLATFORM = 'darwin'` 与 `/usr/bin/sandbox-exec`，在 Linux / Windows 上 `src/isolation/boundary.ts:132` 无条件返回 `unsupported-platform`。 |
| **9. 日志与可观测** | **2** | `src/runtime.ts:1076-1085,1321-1324` 提供 `/api/superagent/health`、`audit` 表与 `safeDetail` 脱敏诊断。 |
| **10. 发布规范（tag·changelog·License）** | **0** | 无 `git tag`、无 `CHANGELOG.md`、**根目录无 `LICENSE`**、`package.json:4` `"private": true`、`package.json:24-33` 含 10 个未打包的悬空 `./probes/*.cjs` 导出。 |
| **11. 协作者体验（issue·PR 模板·CI）** | **0** | 无 `.github/workflows` CI、无 issue/PR 模板；工作区 3 个未提交修改文件尚未同步编译进 `lib/`。 |
| **总分** | **10 / 22** | **一句话结论**：**不能**在 30 分钟内跑通核心操作——第 1 步卡在 `cordis.patch.yml:53-56` 与 `src/p2/role-plugin.ts:18` 硬编码路径；第 2 步进界面点“批准计划”卡在 `src/runtime.ts:1183` 不触发 `pump()` 及 `src/workspace/runtime.ts:98` 写死的 `workerExecution: false`。 |

---

### C. 改造清单（按投入产出比排序，共 8 条，P0 严格 ≤ 3 条）

| 优先级 | 问题（现象 + 证据 `文件:行`） | 为什么非改不可 | 怎么改（到文件 / 函数级） | 工时 | 怎么算改完了 |
|---|---|---|---|---:|---|
| **P0-1** | **个人路径与 macOS 安装路径硬编码 + Cordis 修复未进 `lib/`**：<br>① `cordis.patch.yml:53-56` 硬编码 `/Users/dundundebaba/...`；<br>② `src/p2/role-plugin.ts:17-19` `installDir()` 硬编码 `/Applications/DeepSeek Harness.app/...`；<br>③ `src/runtime.ts:160,816,884` 未提交的 `ctx.get` 修复未编译进 `lib/`。 | 任何非作者目录、非 macOS 路径或真实 Cordis 宿主下，插件加载或角色子插件挂载直接崩溃。 | 1. `src/config.ts:73,98,131-136` 为 `stateDir` 提供默认路径 `join(homedir(), '.dsh', 'go-state')` 并支持 `~/` 展开，删除 `cordis.patch.yml:53-56` 的个人路径；<br>2. `host.cjs:6` 与 `src/p2/role-plugin.ts:17-19` 共用宿主路径解析（`DSH_INSTALL_DIR` → `host-runtime.json` → 跨平台 `process.resourcesPath`）；<br>3. 跑 `pnpm -s build` 更新 `lib/`。 | **1.5h** | `tests/plugin.test.ts:17-70` 真实 Cordis 测试全绿；`grep -rn "dundundebaba" cordis.patch.yml src/` 为空。 |
| **P0-2** | **Worker 批准后假死 60s + `workerExecution: false` 静态写死**：<br>① `src/runtime.ts:1183` `panelPorts.admission` 批准计划后未调 `await pump()`，新 Ticket 干等 60s 定时器（`src/runtime.ts:1063-1066`）；<br>② `src/workspace/runtime.ts:98` 硬编码 `workerExecution: false`；<br>③ `src/client/workspace.ts:1928` 无 `workerExecution === true` 分支。 | 直接卡死“真实 DSH Host 联调闭环”中的 Worker 往返体验与工作台能力展示。 | 1. `src/runtime.ts:1183` 在 `decideAdmission` 返回 `state === 'consumed'` 后立即 `await pump()`；<br>2. `src/runtime.ts:615` 向 `createWorkspaceRuntime` 注入 `boundary: () => boundary`，`src/workspace/runtime.ts:98` 动态返回 `workerExecution: boundary.allowed`；<br>3. `src/client/workspace.ts:1928` 增加 `workerExecution === true ? 'ExecutionVerified'`。 | **2.0h** | 批准计划后 `< 500ms` Ticket 进入 `running`；当 `executionBoundary: 'verified-dir'` 且收据通过时 `/workspace` 返回 `workerExecution: true`。 |
| **P0-3** | **非 macOS 平台（Linux / Windows）被 `darwin` 硬锁死**：<br>`src/isolation/seatbelt.ts:20-23` 写死 `SUPPORTED_PLATFORM = 'darwin'` 与 `/usr/bin/sandbox-exec`；`src/isolation/boundary.ts:132` 与 `src/isolation/shell.ts:89` 在非 `darwin` 下恒拒。 | 与你“不仅仅支持 macOS 单平台”的硬约束正面冲突，Linux/Windows 下 Worker 100% 瘫痪。 | 在 `src/isolation/` 抽离 `IsolationRunner`：<br>・`darwin`：`/usr/bin/sandbox-exec`；<br>・`linux`：`/usr/bin/bwrap`（只读绑根 + 可写绑 `ticketDir` + `--die-with-parent`）；<br>・`win32`/通用降级：新增显式档位 `executionBoundary: 'workcopy-confined'`（L2 脱敏副本 + Host `workspace-write` + Windows `taskkill /T /F` 进程树回收）。 | **4.0h** | Linux / Windows（或模拟非 `darwin` 环境）下 `resolveExecutionBoundary` 与 `IsolatedShell.run` 跑通票内读写与超时回收。 |
| **P1-4** | **主聊天框与“自然语言定位/贴图投递”割裂 + 前端反向死锁**：<br>① `src/client/workspace.ts:1993,1999` 贴图即报 `GoImageSendBlocked` 并禁用发送；<br>② 定位发图藏在 `设置 › 管理范围 › 定位`（`src/client/workspace.ts:1825`）；<br>③ `src/client/workspace.ts:614,626,1887` 死锁要求 `controlAvailable === false`。 | 违背 `docs/SCOPE-V1.md:47-51` “一个入口自然语言定位、配置与日常操作分开”的核心设计。 | 1. 移除 `src/client/workspace.ts:614,626,1887` 与 `src/client/go-decisions.ts:26` 对 `controlAvailable !== false` 的死锁校验；<br>2. 在 `#go/chat` 主输入框打通 `stage-locate` + 图片自动 `upload/bind` + 内联 `deliveryConfirmationView`；<br>3. 修正第 1825 行错误的 `设置 › 管理范围 › 定位` 面包屑。 | **3.5h** | 在 `#go/chat` 主输入框贴 PNG 并输入“发给刚才的会话继续做”，原位弹出投递确认卡并完成投递，无需跨页跳 6 步。 |
| **P1-5** | **真实 Desktop Host 6 项核心闭环零自动化实证**：<br>`docs/VERIFY-V1.md:36-43` 所列 6 项能力仅在 Fake Host 下测过。 | Fake Host 是自写替身，无法暴露真实宿主写锁、preset 挂载和时序问题。 | 编写 `probes/v1-real-host/run.mjs`，在真实 DSH Electron 宿主下跑通：stage-locate、live followup、live stop、cold resume、timed question answer、Worker 往返，落盘 `probes/v1-real-host/receipt.json`。 | **3.0h** | `node probes/v1-real-host/run.mjs` 输出 `ok: true` 并回填 `docs/VERIFY-V1.md`。 |
| **P1-6** | **前端靠 `Function.prototype.toString()` 裸拼 2,008 行巨型闭包**：<br>`scripts/build-client.mjs:14` 直接将 `createWorkspacePage.toString()` 拼进 `lib/client.js`。 | 顶层一旦引入外部辅助函数，`tsc` 编译不报错但浏览器直接 `ReferenceError` 白屏；2,008 行单函数极难维护。 | 在 `scripts/build-client.mjs` 引入 `vm.Script` 沙箱预执行校验，后续（v1.1）用 `esbuild` IIFE 打包替代 `toString()` 并将 `src/client/workspace.ts` 按视图拆分为子模块。 | **2.0h** | 构建期自动拦截任何逃逸出工厂闭包的自由变量；`src/client/workspace.ts` 拆分为 `< 500` 行模块。 |
| **P1-7** | **`package.json` 悬空 `exports` + 本机收据入包 + 缺 `LICENSE`**：<br>`package.json:24-33,53-70` 导出 10 个未打包探针、打入本机 `result.json`、漏掉 `SCOPE-V1.md`，根目录无 `LICENSE`。 | 污染分发包、误导跨机排障，且缺失开源许可证。 | 清理 `package.json:24-33` 10 个开发 probe 导出；更新 `files` 移除 `result.json` 与 `KANBAN-*`，加入 `SCOPE-V1.md`/`VERIFY-V1.md`/`WORKER-ISOLATION.md`；补根目录 `LICENSE`。 | **0.5h** | `npm pack --dry-run --cache /tmp/dsh-go-npm-cache` 无悬空导出、无 `result.json`，根目录有 `LICENSE`。 |
| **P2-8** | **嵌套沙箱下 7 条单测假失败 + `probes/` 1,187 个历史文件膨胀**：<br>`tests/isolation/shell.test.ts:40` 等未检测外层 `sandbox-exec`（报 `exitCode: 71`）。 | 在 DSH 沙箱或受限 CI 中跑 `pnpm test` 出现假阴性失败。 | 在 3 个沙箱测试文件顶部增加 `canSpawnNestedSeatbelt()` 预检；清理或归档 `probes/kanban/`、`probes/closeout/`、`probes/go/` 历史日志并更新 `.gitignore`。 | **1.0h** | 沙箱内外跑 `pnpm -s vitest run` 均 0 failed；`git ls-files probes/` 降至 `< 20` 个核心脚本。 |

---

## 四、第三步：唱反调（直面致命风险）

1. **最可能死掉的三个原因（按概率排序）**：
   - **①【60%】死于“最后 5% 真实宿主联调永远没做完，每周 2 小时被防御性仪式感耗尽”**：测试代码（17,997 行）已超过业务源码（14,352 行），探针文件多达 1,187 个，但 `docs/VERIFY-V1.md:36-49` 的真实宿主探针与真人点击依然是空白。只要宿主升级改一个内部行为（如刚发生的 Cordis `ctx.get` 拦截 `src/runtime.ts:160`），每周 2 小时就会全耗在修 Fake Host 上。
   - **②【25%】死于“日常发图/续聊比直接点 DSH 原生侧边栏还累，作者自己弃用”**：在 DSH 原生侧边栏切会话贴图只需 3 秒，而在当前 Go 界面必须从 `#go/chat` 跳 `#go/locate` 再跳 `#go/images` 跨页点 6 步（`src/client/workspace.ts:1822-1869`）。
   - **③【15%】死于“跨平台诉求与 macOS `sandbox-exec` 硬绑架构撞车”**：`src/isolation/seatbelt.ts:20-36` 绑死了 macOS 专有且已被 Apple 标为 deprecated 的 `/usr/bin/sandbox-exec`，一旦切到 Linux/Windows 机器，Worker 直接归零。
2. **作为作者，你最可能骗自己的一句话**：
   - *“1,531 个测试和 18/18 隔离探针都全绿了，代码其实已经写完了，只差我有空点开 DSH 截几张图验收一下。”*
   - **反证**：工作区未提交的 `src/runtime.ts:160,816,884` 证明，在 1,529 条 Fake Host 单测全绿的情况下，插件放进真实 `@deepseek-ai/cordis` 容器会因直接读取未注入属性而启动报错；点“批准计划”后 `src/runtime.ts:1183` 甚至没调 `pump()`。
3. **如果我是竞争对手，会从哪个切口打进来**：
   - 不建 10 张 SQLite 表，不搞三重 SHA-256 乐观锁，直接在 DSH 里做一个 **`< 800` 行的 `Cmd+K` 全局会话指挥棒**：一个悬浮输入框（支持直接 `Cmd+V` 贴图）→ 模型匹配目标会话或新建 `git worktree` 子任务 → 回车确认即调 `agent.followup` / `agents.resume` / `subagent`，直接复用 DSH 内置跨平台 `workspace-write` 沙箱，用 5% 的代码量吃掉 95% 的日常价值。
4. **代码里最难看的一处及原因**：
   - **位置**：`src/client/workspace.ts:7-2008` + `scripts/build-client.mjs:14`（尤其是 `src/client/workspace.ts:626,659,668,1887,2006`）。
   - **原因**：为了不用前端打包器，`scripts/build-client.mjs:14` 用 `createWorkspacePage.toString()` 把整个前端序列化成单行字符串，迫使 2,008 行代码塞在同一个巨型函数闭包里，催生了单行 1,240 字符 / 31 个 `||` 条件的校验语句（`src/client/workspace.ts:668`），甚至把历史切片的临时限制 `result.controlAvailable !== false || result.executionReason !== 'SA_EXECUTION_BOUNDARY_UNVERIFIED'` 硬编码成了前端合法性断言（`src/client/workspace.ts:626,1887`）——导致后端一旦真正开放能力，前端反而抛错拒绝渲染。

---

## 五、详细代码修复规范（供评审，评审通过后按此逐项落代码）

### 5.1 P0-1：宿主路径与 `stateDir` 默认化（摆脱个人路径与 macOS 死路径）

1. **`src/config.ts`（第 1、73、98、131–136 行）**：
   - 引入 `import { homedir } from 'node:os'`。
   - `defaults` 增加 `stateDir: resolve(homedir(), '.dsh', 'go-state')`。
   - `createConfigSchema` 中将 `stateDir: z.string().required()` 改为 `stateDir: z.string().default(defaults.stateDir)`。
   - `resolveConfig` 中支持 `~/` 展开：
     ```ts
     const expandHome = (p: string) => p.startsWith('~/') ? resolve(homedir(), p.slice(2)) : p
     const rawStateDir = expandHome(config.stateDir || defaults.stateDir)
     ```
2. **`cordis.patch.yml`（第 52–60 行）**：
   - 删除写死的 `/Users/dundundebaba/sync/dsh-s-p/.superagent-state` 四行路径，仅保留非默认项：
     ```yaml
     - id: superagent-foundation
       name: dsh-go
       config:
         executionBoundary: verified-dir
     ```
3. **`src/p2/role-plugin.ts`（第 17–19 行）与 `host.cjs`（第 5–6 行）**：
   - 统一读取 `process.env.DSH_INSTALL_DIR` → `host-runtime.json` 的 `installDir` → 按平台探测（macOS `/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh`，Linux/Windows 基于 `process.resourcesPath` 回退）。

### 5.2 P0-2：Worker 批准即启动 + `/workspace` 真实反映执行边界

1. **`src/runtime.ts`（第 615、1183 行）**：
   - 第 615 行向 `createWorkspaceRuntime` 传入 `boundary: () => boundary`。
   - 第 1183 行 `panelPorts.admission` 在计划批准消费后立即触发 `pump()`：
     ```ts
     async admission(input: any) {
       await ready
       if (!workspace) throw Object.assign(new Error('workspace_unavailable'), { code: 'workspace_unavailable', status: 503 })
       const result = await workspace.decideAdmission(input)
       if ((result as { state?: string })?.state === 'consumed') await pump()
       return result
     },
     ```
2. **`src/workspace/runtime.ts`（第 14–18、98 行）**：
   - `ports` 接口新增 `boundary?: () => { readonly allowed: boolean; readonly reason: string }`。
   - 第 98 行改为：
     ```ts
     const execBoundary = ports.boundary?.() ?? { allowed: false, reason: 'SA_EXECUTION_BOUNDARY_UNVERIFIED' }
     // ...
     capabilities: {
       conversation: true,
       send: available && !config.paused && !engine.paused(),
       workerExecution: execBoundary.allowed,
       executionReason: execBoundary.allowed ? 'verified-dir' : 'SA_EXECUTION_BOUNDARY_UNVERIFIED',
     },
     ```
3. **`src/client/workspace.ts`（第 1928 行）**：
   - 顶部安全状态摘要支持已验证状态展示：
     ```ts
     tr(workspace?.capabilities?.workerExecution === true ? 'ExecutionVerified' : workspace?.capabilities?.workerExecution === false ? 'PlanningOnly' : 'ExecutionUnknown')
     ```

### 5.3 P0-3：三平台（macOS / Linux / Windows）L2 隔离 Runner 抽象

1. **在 `src/isolation/seatbelt.ts` 与 `src/isolation/shell.ts` 中定义跨平台 Runner 合同**：
   - **macOS (`darwin`)**：保持 `/usr/bin/sandbox-exec -p <SBPL> /bin/bash -c <cmd>`，进程组回收用 `process.kill(-pid, 'SIGKILL')`。
   - **Linux (`linux`)**：检测 `/usr/bin/bwrap`，使用 `bwrap --ro-bind / / --dev /dev --proc /proc --bind <ticketDir> <ticketDir> --chdir <ticketDir> --unshare-pid --die-with-parent /bin/bash -c <cmd>`，同样满足 18 项写边界与进程组回收探针。
   - **Windows (`win32`) 及通用受控工作副本档（`executionBoundary: 'workcopy-confined'`）**：
     - `src/config.ts:67,125,149` 将 `executionBoundary` 扩展为 `'unverified' | 'verified-dir' | 'workcopy-confined'`；
     - 在 `workcopy-confined` 下，强制执行 L1（独立会话 `meta.cwd = ticketDir`）+ L2 脱敏工作副本（`src/isolation/workcopy.ts`）+ DSH Host 原生 `sandbox/mode: 'workspace-write'`（`src/sessions/agent-worker.ts:72`）；
     - `src/isolation/shell.ts:72` 的 `killGroup(pid)` 在 `win32` 下执行 `spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true })` 清理整棵子进程树；
     - `/api/superagent/health` 诚实披露 `isolation.shell: 'seatbelt' | 'bwrap' | 'workcopy-host'`。

### 5.4 P1-4：主聊天框 `#go/chat` 与自然语言定位/贴图投递合流

1. **解除前端硬编码死锁（`src/client/workspace.ts:614,626,1887`、`src/client/go-decisions.ts:26`）**：
   - 将 `result.controlAvailable !== false || result.executionReason !== 'SA_EXECUTION_BOUNDARY_UNVERIFIED'` 改为只校验 `typeof result.controlAvailable === 'boolean' && typeof result.executionReason === 'string' && !!result.executionReason`。
2. **主输入框支持直接定位已有会话与带图投递（`src/client/workspace.ts:1988-2001`）**：
   - 在 `#go/chat` 输入框旁保留清晰的意图切换（或默认由 `stage-locate` 判断是“继续已有会话”还是“新建任务计划”）；
   - 当存在粘贴/选中的草稿图片且目标为已有会话时，点击发送直接串联 `images.upload` → `images.bind` → `delivery.prepare`，在当前对话区上方内联弹出确认卡片（`deliveryConfirmationView`），用户点一次“确认并投递”即完成发送；
   - 将 `locateView` 面包屑从 `设置 › 管理范围 › 定位` 修正为 `工作概览 › 超管对话 › 定位会话`。

---

## 六、后续开发路线图（按每周 2 小时排期，6 周封板 v1 + v1.1 演进）

| 阶段 | 周次（预算） | 唯一目标 | 关键产出文件 | 准出与门禁命令 |
|---|---|---|---|---|
| **S0：止血与打包规范化** | **第 1 周（2h）** | 清零个人路径与 macOS 死路径、合入 Cordis 修复、修好嵌套沙箱单测跳过、清理 `package.json` 并补 `LICENSE` | `src/config.ts`、`cordis.patch.yml`、`src/p2/role-plugin.ts`、`src/runtime.ts`、`package.json`、`LICENSE`、3 个沙箱测试文件 | `pnpm -s build && pnpm -s typecheck && pnpm -s vitest run && npm pack --dry-run --cache /tmp/dsh-go-npm-cache` 全绿（0 failed）。 |
| **S1-a：Worker 启动闭环与真机探针** | **第 2 周（2h）** | 修通 `admission` → `pump()` 与 `workerExecution` 动态状态；写出真实 DSH Host 6 项联调探针并跑出回执 | `src/runtime.ts`、`src/workspace/runtime.ts`、`probes/v1-real-host/run.mjs`、`probes/v1-real-host/receipt.json` | `node probes/v1-real-host/run.mjs` 在真实 DSH 宿主上跑通 live 投递、stop、cold 唤醒、阶段模型、timed 问题回答、Worker 往返共 6 项回执。 |
| **S1-b：主对话入口合流** | **第 3–4 周（4h）** | 把 `stage-locate` + 贴图绑定 + 投递确认合入 `#go/chat` 主输入框，消灭跨页 6 步操作与前端反向死锁 | `src/client/workspace.ts`、`src/client/go-decisions.ts`、`tests/client/*.test.ts` | 在 `#go/chat` 单一输入框内完成“自然语言 + 贴图 → 原位确认 → 投递到目标会话”，客户端单测全绿。 |
| **S2：跨平台隔离解耦** | **第 5–6 周（4h）** | 解耦 `darwin` 单平台死锁，落地 `darwin(seatbelt) / linux(bwrap) / win32(workcopy-confined + taskkill)` 三平台 Runner | `src/isolation/seatbelt.ts`、`src/isolation/shell.ts`、`src/isolation/boundary.ts`、`src/config.ts`、`probes/worker-isolation/run.mjs` | macOS / Linux / Windows（或模拟非 `darwin` 环境）下 `pnpm -s vitest run` 与 Worker 任务往返全绿。 |
| **S3：v1 真人实图封板** | **第 6 周末（0.5h）** | 你本人按 `docs/SCOPE-V1.md:64-66` 点击 4 个日常视图 + 2 个设置编辑页 + 1 次窄屏，截图归档并打 `v1.0.0` tag | `docs/VERIFY-V1.md`（回填实图与真实 Host 回执）、Git tag `v1.0.0` | `docs/VERIFY-V1.md:70-72` 三条完成判定全部达成，v1 正式封板。 |
| **v1.1 演进（v1 封板后）** | **第 7–10 周（每周 2h）** | ① 前端构建用 `esbuild` 替换 `Function.prototype.toString()`，拆分 2,008 行的 `src/client/workspace.ts`；<br>② 按 `docs/SCOPE-V1.md:13` 重新接入 **1 个** 最高频外部来源（企微在线表格或 GitHub Issue 二选一） | `scripts/build-client.mjs`、`src/client/*`、`src/sources/` | 构建期具备 AST/符号级校验；单外部来源在真实宿主跑通端到端回执后再开启下一个来源。 |

---

## 七、评审决策清单（请你拍板）

评审本文档时，你只需要确认以下 3 个开关，确认后我即可按顺序直接落代码：

1. **S0 + S1-a 代码修复授权**：是否同意按 **§5.1、§5.2** 立即动手修掉个人硬编码路径、`admission` 漏调 `pump()`、`workerExecution: false` 写死、嵌套沙箱测试假失败及 `package.json` 导出污染？
2. **S2 跨平台隔离档位**：在 Windows（或未装 `bwrap` 的 Linux）上，是否同意采用 **§5.3** 的 `executionBoundary: 'workcopy-confined'`（L2 脱敏工作副本 + DSH Host 原生 `workspace-write` + `taskkill /T /F` 进程树清理，并在 `/health` 中诚实披露）？
3. **S1-b 主入口合流交互**：在 `#go/chat` 主输入框里，你更倾向于 **A. 默认由 `stage-locate` 自动识别是“续接已有会话”还是“新建 Worker 任务”**，还是 **B. 在输入框上方保留“发给已有会话 / 派新任务”两个明确胶囊开关，但都在同一个输入框内完成贴图与确认**？
