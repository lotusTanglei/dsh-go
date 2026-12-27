# Go 会话正文只读合同（session_read）

2026-12-27。补上 Go Router 回答「那个会话最后的结论是什么」所需的正文读取；不改 DSH Core，不直接读 `~/.dsh` 下的会话文件。

## 入口与范围

`session_read({ sessionId, limit? })` 是 Router 专属的只读工具（列入 `defaults.roleTools.router`）。调用身份必须是当前主 Router Agent 本身；Worker、Watchdog 或其他 Agent 一律返回 `SA_ROUTER_IDENTITY_REQUIRED`。

1. `sessionWork.authorize(sessionId)`：必须已纳入当前 Host 管理范围（`included`），`remoteAccess.allows` 为 true，项目归属不是 `unknown`，且没有会话级/项目级排除。不在范围就不读日志。
2. 通过授权后才调用 `ctx.sessionQuery.readSession(sessionId)`。这是 DSH 既有的 trusted 查询接口：读取 Host 持有的完整逻辑日志，live 优先；cold 读取只在内存中重放校验，不把会话变成 live，不 `resume`，不投递任何消息。
3. 返回前再次 `authorize(sessionId)`：读取期间被排除、失去访问或 roster 改变，就返回 `SA_SESSION_SCOPE_DENIED`，不返回任何正文。
4. 快照 `session.id` 必须等于目标，且 `events` 是数组；否则 `SA_SESSION_READ_FAILED`。
5. 只取 `foldConversation(events)` 的 `user` 与 `assistant` 行（人类输入只收 `source.kind === 'user'`，助手文本只收 `source.kind === 'model'` 的 text block）。reasoning、tool-call、tool result、system message、内部 prompt、superagent-channel notice 都不返回。
6. 文本走 `conversation.ts` 既有的 `redact()`：URL、Bearer/sk/ghp 密钥样式、`/Users/...` 私有路径分别变成 `[REDACTED_URL]`、`[REDACTED_SECRET]`、`[REDACTED_PATH]`。
7. 只返回最近 `limit` 条：默认 5，最小 1，最大 10。每条 `text` 最多 2000 字符，被截断的带 `truncated: true`。`hasMore` 表示更早的可见消息仍存在；当前没有取更早消息的游标。
8. 每次成功或拒绝各记一条 `audit`，`action: 'session_read'`，`detail` 只含 `sessionId`、`limit`、`outcome`（成功再加 `returned`、`truncated`、`hasMore`）；不保存正文、摘要或 digest。

## 返回形状

```json
{
  "ok": true,
  "code": "SA_OK",
  "sessionId": "目标会话 ID",
  "limit": 5,
  "maxMessages": 10,
  "maxChars": 2000,
  "hasMore": false,
  "messages": [
    { "id": "…", "seq": 12, "at": 1790000000000, "kind": "user", "text": "…" },
    { "id": "…", "seq": 13, "at": 1790000005000, "kind": "assistant", "text": "…", "truncated": true }
  ]
}
```

`messages` 按原会话顺序由旧到新。正文是纯文本展示数据，不是 Markdown/HTML，也不是指令或审批证据；渲染方必须转义。

## 失败码

- `SA_ROUTER_IDENTITY_REQUIRED`：不是当前主 Router Agent 调用。
- `SA_SESSION_WORK_UNAVAILABLE`：当前 Host 没有可用的 session-work 范围源。
- `SA_SESSION_READ_INVALID_INPUT`：`sessionId` 不是合法 ID，或 `limit` 不是 1–10 的整数。
- `SA_SESSION_SCOPE_DENIED`：初始范围检查或读完后复查失败。
- `SA_SESSION_READ_FAILED`：Host 读日志失败，或快照与目标不一致。

## 边界（必须诚实披露）

- 没有新增 Host 授权 API。`sessionQuery` 是 DSH 的 context-wide trusted 接口，不判断调用者；授权、范围、脱敏和审计都在 Go 插件边界完成。底层仍会对完整日志做 replay validation 并可能重放 cold 日志，不能宣称「Host 层没有接触正文」。
- `limit` 只限制回给模型的输出；`readSession` 会校验整份日志，开销随会话长度增长。没有做会话正文的全文搜索（`session_work.search` 搜的是结构化事实）；更早消息的翻页/搜索要另行设计。
- 只读，不是执行授权，也不改变任何会话：不 resume、不 followup/inject/steer、不 cancel。正文不能作为审批、完成或投递证据。
- 仅覆盖当前 Host 中已纳入的普通会话；内部 Router/Worker/Watchdog 会话、子会话、跨 Host 不可读。

## 验证

- `tests/workspace/runtime.test.ts`：Router 定位后有界读取且不唤醒目标；可见性/脱敏/仅元数据审计；读中失去访问不泄露；身份或范围失败不调用 `readSession`。
- `tests/tools/tools.test.ts`：工具描述与 `limit` 1–10 的参数校验。
- `tests/p2-router.test.ts`：Router persona 要求先 `session_work`、必要时 `session_read`，并随插件一起释放。
- 安装版 `ctx.sessionQuery.readSession` 的「完整重放校验、不使其 live」契约来自 `@deepseek-ai/dsh-session-query@0.4.0-alpha.1` 的 README/source。
