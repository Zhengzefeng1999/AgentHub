# AgentHub 开发状态（v0.6.3）

- **v0.6.3**：完成第三轮代码审查全部 5 项缺陷修复（F1 统一即时/延迟会话恢复与草稿保护、F2 完整 90 秒截止复查与超期可见待核实卡片及上线自动核对、F3 `/uploads/status` 补 `sha256` + 原生双校防等长异内容误复用 + `status`/`finish` 超时保 `uploadId`、F4 收藏/归档优先别名补取与非负剩余批次计数、F5 清单严格写入回滚与移除 200 条静默截断），补齐 `TaskSyncService` 原生 `setTimeoutAfter` 系统级通知到期撤回、新增 `desktop/probe-capabilities.mjs` 与工具版本失配自动降级，并在本机 `codex-cli 0.172.0` 隔离工作区实测通过图片（`IMG-3EED57`）+ 文档（`DOC-DE350E`）双链路回读。小米 15 真机锁屏送达率与保活（R4/A1）留待真机实测。
- **v0.6.2**：完成第二轮双轴代码审查全部 6 项复现（R2/R3/A3/R5/A4）、4 项新增风险（N1–N4）、Spec 5/Standards 1–3 与后台看门狗加固。
- **v0.6.1**：首轮双轴审查加固（5 项通过、7 项部分修复已于 0.6.2 补齐、2 项待真机验收）及常驻服务退出/异常诊断日志（`service.log` + `service-stderr.log`）。
- **v0.6.0**：多设备任务实时看板（每机 SQLite `tasks.sqlite` 账本 + 重启 `verify` 恢复 + 幂等 `clientRequestId`）、原生 `TaskSyncService` 限时后台关注与锁屏脱敏通知（含 Android 15 `onTimeout` 适配与通知直达原会话）、手机端单次交互审批与 Agent 提问（Codex / ACP / Pi Web，默认关闭需电脑端显式开启）、截图/照片/文档 512 KiB 二进制分块校验上传（SHA-256 + 魔数检查 + 工作区安全引用），以及 P1 深色模式、会话本地置顶/收藏/重命名/归档与缓存额度展示。
- **v0.5.1**：修复窄屏工具栏重叠、新建目标漂移、无效模型档位和工作区回退。新增服务端检索分页、失败草稿恢复和断流去重。
- **v0.5.0**：可插拔自定义 Harness 架构上线（内置 Codex / Antigravity / Pi / Claude Code / OpenCode / DeepSeek 6 款自动识别 + `harnesses.json` 可视化管理 + 手机端完全动态渲染）。
- **v0.4.x**：Cloudflare Tunnel 双通道、多设备快捷切换栏、App 内 SHA-256 校验 OTA 一键升级、Antigravity 桌面会话防覆盖提醒、实时工具调用耗时卡片与中止按钮。
- **v0.3.0**：移除桌面 UIA 模拟，切换为原生直连流式协议（SSE + `afterSeq` 重放）、安全 Markdown 渲染与可折叠思考卡片。
