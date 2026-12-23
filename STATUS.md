# AgentHub 开发状态（v0.6.1）

- **v0.6.1**：全面修复 0.6.0 双轴代码审查全部 14 项问题（S1–S4、R1–R5、A1–A5）并补齐服务退出/异常诊断日志（`service.log` + `service-stderr.log`）：敏感回答零落盘与旧表清理、提问清空互斥、402+ 事件分页全量追赶、同代次拒绝迟到快照、标准 UUID v4 双向兼容 0.5.1、截断/范围不清审批服务端硬拦截、多设备待核实队列重启自动对账、回放不误弹过期审批、断点续传前端接通、后台关注失败恢复与任务全结束自动停止、深链真实工具识别、工作区未修改副本安全清理、收藏/归档/别名 ID 补取，以及实测能力标注与只读 `agentctl quota --cached` 适配。
- **v0.6.0**：多设备任务实时看板（每机 SQLite `tasks.sqlite` 账本 + 重启 `verify` 恢复 + 幂等 `clientRequestId`）、原生 `TaskSyncService` 限时后台关注与锁屏脱敏通知（含 Android 15 `onTimeout` 适配与通知直达原会话）、手机端单次交互审批与 Agent 提问（Codex / ACP / Pi Web，默认关闭需电脑端显式开启）、截图/照片/文档 512 KiB 二进制分块校验上传（SHA-256 + 魔数检查 + 工作区安全引用），以及 P1 深色模式、会话本地置顶/收藏/重命名/归档与缓存额度展示。
- **v0.5.1**：修复窄屏工具栏重叠、新建目标漂移、无效模型档位和工作区回退。新增服务端检索分页、失败草稿恢复和断流去重。
- **v0.5.0**：可插拔自定义 Harness 架构上线（内置 Codex / Antigravity / Pi / Claude Code / OpenCode / DeepSeek 6 款自动识别 + `harnesses.json` 可视化管理 + 手机端完全动态渲染）。
- **v0.4.x**：Cloudflare Tunnel 双通道、多设备快捷切换栏、App 内 SHA-256 校验 OTA 一键升级、Antigravity 桌面会话防覆盖提醒、实时工具调用耗时卡片与中止按钮。
- **v0.3.0**：移除桌面 UIA 模拟，切换为原生直连流式协议（SSE + `afterSeq` 重放）、安全 Markdown 渲染与可折叠思考卡片。
