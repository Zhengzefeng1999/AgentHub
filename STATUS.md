# AgentHub 开发状态（v0.6.6）

- **v0.6.6**：完成第五轮代码审查（`0.6.5` 复测报告）全部 5 项问题收口（A–E）：Pi 交互回复拆分为「单次原子认领」与「确认送达工具」，HTTP 503 / 超时断连返回非 200 并把交互与任务终态标为可见 `verify`（绝不自动重发审批）；移除 Pi/Hub/Ledger 三处 10 秒硬下限，统一单一截止时间遵从工具更短期限且前端到期自动撤卡；离线跨过 90 秒独立调度本地截止唤醒自动生成待核实卡片；附件探测改为消费已确认 `parameters` 事件并分开记录 `requestedModel`/`actualModel`，手机端按所选模型在上传前拦截并说明原因；附件清单升级逐项结构校验（拒绝 `[null]`、缺字段与混合损坏数组）。
- **v0.6.5**：修复小米 15 真机实测捕获的 Pi Web `extension_ui_request` 误将 `setWidget`/`setStatus`/`notify`/`setTitle`/`custom` 等单向 UI 刷新当成提问弹窗疯狂刷屏的严重 Bug（改为 `confirm`/`select`/`input`/`editor` 严格白名单 + `id` 去重）；同时基于小米 15 锁屏对比实测（默认「智能限制」16 秒断流 vs「无限制」6 分 16 秒零断流），新增原生电池优化检测与任务页一键跳转引导设为「无限制」。
- **v0.6.4**：完成第四轮代码审查全部 5 项边界发现与 F3 交互补齐。
- **v0.6.3**：完成第三轮代码审查 F1–F5、R4 原生 `setTimeoutAfter` 系统到期撤回与 A5 本机 `codex-cli 0.172.0` 图片+文档双链路回读实测。
- **v0.6.2**：完成第二轮双轴代码审查全部 6 项复现（R2/R3/A3/R5/A4）、4 项新增风险（N1–N4）、Spec 5/Standards 1–3 与后台看门狗加固。
- **v0.6.1**：首轮双轴审查加固（5 项通过、7 项部分修复已于 0.6.2 补齐、2 项待真机验收）及常驻服务退出/异常诊断日志（`service.log` + `service-stderr.log`）。
- **v0.6.0**：多设备任务实时看板（每机 SQLite `tasks.sqlite` 账本 + 重启 `verify` 恢复 + 幂等 `clientRequestId`）、原生 `TaskSyncService` 限时后台关注与锁屏脱敏通知（含 Android 15 `onTimeout` 适配与通知直达原会话）、手机端单次交互审批与 Agent 提问（Codex / ACP / Pi Web，默认关闭需电脑端显式开启）、截图/照片/文档 512 KiB 二进制分块校验上传（SHA-256 + 魔数检查 + 工作区安全引用），以及 P1 深色模式、会话本地置顶/收藏/重命名/归档与缓存额度展示。
- **v0.5.1**：修复窄屏工具栏重叠、新建目标漂移、无效模型档位和工作区回退。新增服务端检索分页、失败草稿恢复和断流去重。
- **v0.5.0**：可插拔自定义 Harness 架构上线（内置 Codex / Antigravity / Pi / Claude Code / OpenCode / DeepSeek 6 款自动识别 + `harnesses.json` 可视化管理 + 手机端完全动态渲染）。
- **v0.4.x**：Cloudflare Tunnel 双通道、多设备快捷切换栏、App 内 SHA-256 校验 OTA 一键升级、Antigravity 桌面会话防覆盖提醒、实时工具调用耗时卡片与中止按钮。
- **v0.3.0**：移除桌面 UIA 模拟，切换为原生直连流式协议（SSE + `afterSeq` 重放）、安全 Markdown 渲染与可折叠思考卡片。
