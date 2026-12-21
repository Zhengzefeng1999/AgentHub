# AgentHub 开发状态（v0.5.1）

- **v0.5.1** 修复窄屏工具栏重叠、新建目标漂移、无效模型档位和工作区回退。新增服务端检索分页、失败草稿恢复和断流去重。限制事件缓存，标明不可信的 CLI 续聊记录，按实际终态报告进程退出、Pi 断流和中止。

- **v0.5.0**：可插拔自定义 Harness 架构上线（内置 Codex / Antigravity / Pi / Claude Code / OpenCode / DeepSeek 6 款自动识别 + `harnesses.json` 与电脑面板可视化管理 + `acp` / `claude-stream` / `dsh-json` / `cli` 4 种驱动 + 手机端完全动态渲染）。
- **v0.4.x**：Cloudflare Tunnel 双通道（解决蜂窝网络 Tailscale DERP 中继断流）、多设备快捷切换栏与能力看板、App 内 SHA-256 校验 OTA 一键升级、Antigravity 桌面会话接续及防覆盖提醒、实时工具调用耗时卡片与任务中止按钮。
- **v0.3.0**：移除桌面 UIA 模拟，切换为原生直连流式协议（SSE + `afterSeq` 重放）、安全 Markdown 渲染、可折叠思考卡片与底部抽屉模型/强度选择器。
