# Go v1 验证记录（VERIFY-V1）

日期：2026-11-25。对应工单 [#11](https://github.com/lotusTanglei/dsh-go/issues/11)、边界 [SCOPE-V1](SCOPE-V1.md) §6。

**最新结论（2026-11-29）：候选的自动门禁和隔离 Web Host 演练已通过；v1 尚未封板。** Desktop 点验、接入真实模型后的阶段调用/看图和 Worker 往返尚未验收。当前候选证据与集中点验清单见 §6。

## 1. 原始提交的自动门禁（2026-11-25 基线）

| 项 | 结果 | 说明 |
|---|---|---|
| build | 通过 | `lib/client.js` 由干净 `rm -rf lib` 构建 |
| typecheck | 通过 | `tsc --noEmit` 无输出 |
| test | **77 files / 1529 tests 通过** | 全量 `pnpm -s vitest run` |
| 隔离探针 | **18/18 通过** | `node probes/worker-isolation/run.mjs`，收据 `probes/worker-isolation/result.json`（`ok:true`，模板 digest 与 runner sha256 已记录） |
| 打包 | 见 §4 | 包内容校验在 CI 式命令中执行 |

隔离探针允许：票内写/读、heredoc、python、TypeScript 编译、`node --test`。
隔离探针拒绝：父目录、跨票、`$HOME`、`/tmp`、heredoc 外写、python 外写、延迟后台写、symlink 目录/文件逃逸、hardlink 逃逸、嵌套 sandbox 放宽；后台进程组被杀。

## 2. 已交付的 v1 能力（按工单）

| 工单 | 能力 | 自动证据 |
|---|---|---|
| #2 | 移除全部外部来源，只留会话来源 | 来源路由/配置/测试删除，门禁绿 |
| #3 | 定位→投递前确认（绑定目标+动作+正文+图片，改任一即失效） | 服务/HTTP/Fake Host/客户端四层 |
| #9 | 阶段模型真实调用（resolve→独立授权→单次 prepared call→回执+窗口披露）；locate 阶段口语意图解析 | 19 项合同测试 |
| #4 | live 受管会话投递（continue→followup / supplement→inject / steer→steer），fence 先写、未知不重发 | 单测+HTTP+Fake Host |
| #5 | 停止（interrupted/unknown/blocked 诚实三态）+ 停止后新计划 | 同上 |
| #6 | cold 会话唤醒（一次 resume、原 preset、身份/模型漂移即回滚） | 同上 |
| #7 | 图片随消息投递（能力闸 unknown=不支持、原字节 digest 校验、image blocks） | 同上 |
| #8 | 待决策接真实投影（timed 问题回答经 Host gate；legacy/通用审批标未覆盖） | 同上 |
| #10 | L1 自建票根 Agent + L2 sandbox-exec 进程树约束 + 每票工作副本 | 探针 18/18 + 合同测试 |

## 3. v1 封板仍需确认的项目

### 3.1 真实 Desktop Host（隔离 Web Host 演练不替代）

- 真实会话一次继续、一次停止的持久回执。
- 真实 cold 会话唤醒（resume 往返、preset 挂载、写锁冲突）。
- 真实图片到达目标会话并由模型实际看图。
- 真实阶段模型调用（真实 provider、用量、实际路由回执）。
- 真实 Worker 一次完整往返：计划确认→启动→结构化报告→结果可见。
- 真实 `userQuestions.answer` 的受理/结算时序。

### 3.2 视觉与交互（必须你本人）

- 工作概览、项目/事项、待决策、超管对话 四个视图。
- 设置里的「管理范围」「阶段模型」两个编辑页。
- 主路径窄屏一次；主题、IME、键盘焦点、console。

### 3.3 已知残余风险（已在实现处披露）

- DSH rc.5 无最终 provider dispatch 原子授权；回执固定披露授权到外发之间的窗口。
- 隔离只约束写入边界：网络不限制，读不隔离，launchd/系统服务派生的进程树外动作、信号/IPC 不在写入边界内，`setsid()` 可逃进程组 kill（但写入仍被拒）。
- 工作副本只做路径级秘密过滤，不做内容扫描。
- 探针收据是本机证据，不是密码学证明。

## 4. 复跑命令

```sh
pnpm -s build && pnpm -s typecheck && pnpm -s vitest run
node probes/worker-isolation/run.mjs
npm pack --dry-run
```

## 5. v1 完成判定

按 SCOPE-V1 §6，以下三条同时满足才算 v1 完成：

1. 本文件 §3.2 由你本人实图+点击确认。
2. 本文件 §3.1 的探针在真实 Host 上有可复现回执。
3. 同一待验版本重跑 §4 的自动门禁全绿；当前工作树候选的记录见 §6。

在此之前，任何“v1 完成”“生产就绪”的表述都不成立。

## 6. 2026-11-29 候选复验（无发布）

候选基线 `HEAD 67c727f` + [本轮源码与测试差异](<../.probe/go-v1-1JHPwQVa/evidence/rc-source-verified.patch>)，SHA-256 `eb55c26de10e10945be5b12eff6096986e3023ff7245825990279fb48cb21b3a`。以安装版 DSH 0.2.2-rc.5、Node 24.21.0 在独立 Web profile 中复验；全部为自建会话、合成数据和确定性本地模型替身。未读取或替换日常 profile/会话/凭据，未调用外部模型；测试 Host 已退出。[产物校验值](<../.probe/go-v1-1JHPwQVa/evidence/rc-digests.txt>)和以下探针回执保存在本机工作区的忽略目录，不随包发布。本文回填不改变候选构建。

| 验证项 | 结果与证据边界 |
|---|---|
| 构建、类型检查、全量测试 | 干净构建、类型检查通过；[Vitest 77 文件 / 1,535 项](<../.probe/go-v1-1JHPwQVa/evidence/rc-verified-vitest.log#L92-L93>)及[独立领域测试 1 项](<../.probe/go-v1-1JHPwQVa/evidence/rc-verified-domain.log>)全过。 |
| 本机隔离与包 | [本机隔离 18/18](<../.probe/go-v1-1JHPwQVa/evidence/rc-isolation.json>)；[离线实打包](<../.probe/go-v1-1JHPwQVa/evidence/rc-pack.json>) 183 项，运行入口及客户端匹配构建。[Host 加载回执](<../.probe/go-v1-1JHPwQVa/evidence/host-smoke-rc.json>)确认三角色正常，实际提供当前客户端工厂；不等于浏览器渲染。10 个历史开发探针导出仍未进包，不阻断此次本地加载，不能据此宣布发行包就绪。 |
| 管理范围 | 自建会话[排除](<../.probe/go-v1-1JHPwQVa/evidence/host-scope-rc.json>)、[重启后仍排除并恢复](<../.probe/go-v1-1JHPwQVa/evidence/host-restart-rc.json>)。[真实 Host 项目注册与排除](<../.probe/go-v1-1JHPwQVa/evidence/host-scope-project.json>)核对同目录但未加入项目的会话不误归组、项目排除不停止会话、子会话不能绕过。[重启回执](<../.probe/go-v1-1JHPwQVa/evidence/host-restart-project.json>)确认成员关系与排除保持，恢复不自动唤醒。 |
| 会话投递与写锁 | [继续与停止](<../.probe/go-v1-1JHPwQVa/evidence/host-delivery-rc.json>)分别有持久收件和同 ID 查得的 `turn-aborted`。[冷唤醒](<../.probe/go-v1-1JHPwQVa/evidence/host-cold-rc.json>)保留原 Session ID、preset 与模型路由。[安装版 Web Host 写锁反例](<../.probe/go-v1-1JHPwQVa/evidence/host-cold-lock2.json>)确认被另一个写句柄占用时返回 `delivery_wake_conflict`，不新增目标事件或模型调用；解锁后旧 ID 仍返回同一终态，重新显式确认才唤醒并持久投递一次。不是 Desktop 点验回执。 |
| 原图、阶段模型与待决策 | [原图与阶段回执](<../.probe/go-v1-1JHPwQVa/evidence/host-delivery-rc.json>)核对了原图 SHA、目标持久图片块、模型替身收到图片，以及定位阶段的路由/窗口披露；**不算真实看图或真实 provider 用量**。[Timed 回答](<../.probe/go-v1-1JHPwQVa/evidence/host-timed-rc.json>)走已安装 Host，分别拿到 Go 受理和 Host 持久结算。 |
| Worker | [同候选独立回执](<../.probe/go-v1-1JHPwQVa/evidence/host-worker-rc.json>)证明合成审批经正常调度启动真实 Host Worker，随后结构化报告落地、工作台接口可读。采用默认巡检配置，审批到启动从[修前单次 59,795 ms](<../.probe/go-v1-1JHPwQVa/evidence/host-worker-default.json#L31-L52>)降至[修后单次 84 ms](<../.probe/go-v1-1JHPwQVa/evidence/host-worker-rc.json#L31-L52>)，批准回执 5 ms；不承诺生产时延，不算真人批准或真实模型完成任务。 |

本轮修复：保留了 Cordis 启动修复；冷唤醒保持 Host 方法接收者；独立唤醒派工而不等待审批请求，仍保留隔离、容量与停止校验；超管对话可进入定位、绑定图片、查看完整正文并原位确认，不自动投递，不静默漏掉未绑定图片。

[首次写锁探针](<../.probe/go-v1-1JHPwQVa/evidence/host-cold-lock.json>)误把同一消息 ID 的入队事件和用户消息事件合计为两次投递；复跑改为分别核对一次入队、一次持久用户消息及一次模型输入。只改验收夹具，未改候选。

### 一次集中点验

本机已备好 [Desktop 点验包](<../.probe/go-v1-1JHPwQVa/go-v1-desktop-kit-rc.zip>) 和 [操作清单](<../.probe/go-v1-1JHPwQVa/desktop-acceptance/START-HERE.md>)。从实际压缩包解压，在独立测试 home 生成包外状态路径和合成项目，重跑隔离 18/18；核对候选产物不变。见 [准备回执](<../.probe/go-v1-1JHPwQVa/evidence/desktop-kit-preflight.json>)。另以一套全新的独立 Web profile 直接加载该包生成的 bundle，不覆盖 Go 配置：[加载回执](<../.probe/go-v1-K4ruznpN/evidence/host-smoke-kit.json>)确认数据库落在脚本生成的状态目录、健康接口接受本机隔离收据、三个角色及 timed 测试 preset 均可用，客户端与冻结候选一致。这是加载检查，未安装 Desktop、未调用真实模型、未代替真人点验。

1. 用独立 Desktop 测试环境加载同一候选，Go 的数据路径全部重定向到该环境。不修改日常 profile、不复用日常账号或会话。若本机只能使用日常 Desktop profile，改用单独测试账户或测试机。给测试环境配置专用、支持视觉的真实模型；凭据只在本机产品配置中管理，不进仓库、回执或聊天。
2. 在「超管对话」用合成正文与一张 PNG：查找已有会话 → 核对目标、完整正文和图片 → 确认并投递。让目标模型读出**正文未透露**的图片标记；在同一窗口验继续、真实中止、冷唤醒和写锁冲突，并记录真实阶段调用的路由、用量及回执。用专用测试票由本人批准一次 Worker，查看结构化报告；同时核对 timed 问答与 Go 审批的待决策呈现。
3. 按 §3.2 点验工作概览、项目/事项、待决策、超管对话与设置中的管理范围、阶段模型；主路径用窄屏点一次。补截图和实名点验结果前，不打 v1 标签、不发布。
