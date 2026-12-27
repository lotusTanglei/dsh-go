# Go v1 现场验收与回执格式

[实测顺序](GO-V1-OWNER-REVIEW.md) · [46 项证据](GO-V1-EVIDENCE.json) · [发布校验](../scripts/release-check.mjs)

版本门禁检查材料是否齐全、相互一致、有无过期或被替换，**不证明操作人身份或点击真的发生**。发布前由责任人复查原始材料并逐项签认。不要自动填 pass，不把预检、设计图、假 Host 或合成数据标成实测。

## 先核对候选

1. 在项目根目录使用 Node 24+ 运行 `pnpm -s release-check`。记录 `candidate:` 的 64 位小写 SHA-256。门禁不通过时仍可看到指纹，不能宣称发布成功。
2. 目标机执行 `node scripts/desktop-preflight.mjs`。它调用安装版 DSH 的兼容性判断器并加载构建后的入口，不应用插件、不写用户配置、不会创建会话。实际加载与审批等另验。
3. 在矩阵顶部核对 `candidate.id/version/hostVersion`，用同包、同 Host 生成所有记录。构建内容改变后不沿用旧记录；不要更改已有回执的候选标识来迁移结果。
4. 在独立可丢弃的测试工作区操作；继续、唤醒、图片、停止、审批、验收、模型调用均须获得相应授权。不要在常用会话试投递，不为补回执重发未知请求。

## 文件约束

证据相对仓库根目录，必须位于 `docs/receipts/<候选指纹>/`；不得是软链接、硬链接、越界路径或 URL。JSON 必须小于等于 128 KiB，PNG 小于等于 12 MiB。记录脱敏后的请求和回执关联号，不保存正文、用户私有路径、令牌或账号。截图先在本机去除敏感内容再计算摘要，不覆盖已登记证据。

每份 JSON 共用字段：`schema = go-v1-observation/1`、`kind`、`candidate`（包内容指纹）、`hostVersion`、`recordedAt`（含时区的 ISO 时间，不得晚于当前时间）、`operator`、`status`、`synthetic`、`observed`（实际看见的行为与结果，不能只填 OK）。仅真实、已通过的观察才能标为 `status=pass` 和 `synthetic=false`。记录前先写下预期，失败单独记录，矩阵保留 `blocked` 和未覆盖原因。

### 每条功能独立记录

每个 `kind=acceptance` 文件必须另含 `id`（如 G1-11）、`scenario`、`expected`、`provenance`。按对应条目实际核对成功后，登记矩阵的 `owner`、`recordedAt`、`candidate`、`hostVersion`、`status`，清除已解决的 `blockedReason`；`evidence[]` 里的 `kind=acceptance` 记录使用 `explicit=true`、`ref` 和 `sha256`。`owner` 与 `operator` 一致；每条独立 JSON，不能重复引用。`relatedTests` 只指示回归位置。

### 目标 Host 回执

`receipts.hostCompatibility`：`current=true`、`realHost=true`、`explicit=true`、`status=pass`、`candidate`、`hostVersion`、`operator`、`observedAt`、`receiptRef`、`sha256`、`evidence`。清单文件 `kind=host`、`recordedAt=observedAt`、`packageVersion`、`realHost=true`、`exemptions=false`、`runId`、`actions`。

以下每个动作均需单独的脱敏记录：
- `load`
- `session`
- `execution`
- `approval`
- `image`
- `singleAgent`
- `ownerReview`
- `continue`
- `stop`
- `unknownLookup`

`evidence[动作名]` 为动作 JSON 的相对路径，须与清单的 `actions[动作名]` 中的 `ref` 一致；该条目同时含 `sha256` 和 `recordedAt`。动作 JSON 使用 `kind=host-action`，增加 `realHost=true`、`runId`、`action`、`requestId` 和独立 `receiptId`。操作人及运行标识与清单相符，时间不得晚于总回执。未知状态仅查原 ID。

同一次运行还要核对以下关系。关联号可在本机统一脱敏；不要写入原文、路径或凭据。

- `singleAgent` 记录 `location=local`、`agentCount=1`、`state=waiting_human`，以及 `ticketId`、`assignmentId`、`reportRevision`。`ownerReview` 用相同三个标识、单独的请求号，记录本人的 `realHuman=true`、`decision=accept`；时间不能早于报告。退回、补充和自动完成不能作为通过。
- `continue` 和 `stop` 在同一个经授权的临时会话中按顺序执行，`sessionId` 相同，`requestId` 必须不同。分别记录 `operation=continue`、`accepted=true` 和 `operation=stop`、`stopped=true`。停止请求被受理不等于已停止。
- `image` 记录原图字节的 `originalSha256`（64 位小写十六进制）、`sessionId`、`messageId`、`confirmationId`，以及 `visualCapability=supported`、`imageBlock=true`、`accepted=true`。逐一对照确认的目标、实际路由和 Host 收件记录；不要保存原图或消息正文。上传成功不等于收到图片块。
- `singleAgent`、`ownerReview`、`continue`、`stop`、`image` 使用不同的 `requestId`；继续、停止、图片操作的 `confirmationId` 必须各自独立。关联号应稳定脱敏，不能复用同一确认来证明两个操作。
- `unknownLookup` 仅从本轮原 `continue`、`stop` 或 `image` 的未知请求查询。`originalReceiptId` 指向该操作的 `receiptId`；两条记录的 `sessionId`、`requestId`、`confirmationId` 必须相同。查询记录含 `priorState=dispatch_unknown`、`lookupOnly=true`、`resent=false`、`woke=false`；核对不得早于原操作。无法观察时保留阻断，不要为了回执重投。

### 真人界面检查

`noEntry` 逐项登记以下入口排查。每项必须写实际检查位置 `checked`、观察结果 `observed` 和是否存在 `entry`。只写矩阵的 `entry=false` 不是界面证明。

- G3-01 项目助理（非目标）
- G3-02 按需启用多 Agent（非目标）
- G3-03 角色模板（非目标）
- G3-04 子任务与依赖（非目标）
- G3-05 并行执行与交接（非目标）
- G3-06 人工决策节点（后置）
- G3-07 引用跨项目历史（后置）
- G3-08 汇总多 Agent 交付（非目标）
- G4-01 保存流程模板（非目标）
- G4-02 手动运行模板（非目标）
- G4-03 定时运行（非目标）
- G4-04 事件触发（非目标）

`receipts.humanVisual`：`realHuman=true`、`explicit=true`、`status=pass`、`candidate`、`hostVersion`、`operator`、`checkedAt`、`receiptRef`、`sha256`、`screenshots`、`views`、`interactions`。对应 `kind=visual` 的清单含 `realHuman=true`、`realClicks=true`、`recordedAt=checkedAt`、相同的视图和操作记录。视图至少包括 `desktop`、`narrow`、`keyboard`。`images[相对路径]` 填 `{view,sha256}`，`screenshots` 顺序列出实际 PNG，相同文件不能反复使用；至少保留桌面、窄窗两种实图。键盘记录须描述动作和焦点结果。

截图请导出为静态、非交错、8 位灰度或真彩色 PNG（支持透明通道），宽高各不超过 16,384 像素、总像素不超过 16,777,216、最多 4,096 个数据块。校验器检查校验和、压缩流长度和每行滤波标记。截图能解码不等于真人点验通过。

### 自动化与实测分开

`pnpm -s release-check --evidence-only` 始终为非发布模式。真实发布时重新执行当前 typecheck、build、test、pack，不能复用矩阵里的历史状态。`node scripts/regression-map.mjs <本轮Vitest报告路径>` 只建立测试文件索引，校验当前包指纹；不得把自动化索引当作功能签认。

生成自动化索引时先完成构建，再在仓库根目录用独立的临时报告。命令只跑测试、读取当前候选并输出索引，不写矩阵通过状态。

```sh
set -eu
run_dir=$(mktemp -d)
pnpm -s build
pnpm -s vitest run --reporter=json --outputFile="$run_dir/vitest.json"
node scripts/regression-map.mjs "$run_dir/vitest.json" > "$run_dir/rows.json"
```

一个测试文件可以关联多条功能；`linked` 仅表示这个文件在当前回归的所有测试都通过，不代表该功能已做完整测试。`uncovered` 列的是没出现在该次 Vitest 报告中的其他测试入口；脚本测试须另看 Node test 结果。检查者还须将代码和产物清单逐项与场景比对。

外部预检只证明指定机器上的入口和版本判断。单 Agent 执行、审批、报告、真人验收以及 46 项场景均须保留真实证据，不以“测试全绿”代替。
