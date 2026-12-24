# AgentHub 开发状态（v0.7.2）

- **v0.7.2（第二批审查修复：F05/F07/F08/F10/F11/S01/S02）**：跨机「回原会话」改为解析真实发起端并拦截未核对执行端误跳与离线/重名冲突（F05）；前后端协作图升级为「发起设备 + 协作编号」复合键并支持多级子/孙步骤点击下钻查看独立交付物与返回父任务（F07）；严格验收仅允许文件已校验且输出摘要一致时标记 `accepted` 并保留 `rejected` 区分（F08）；`/collab/detail` 全量直查突破 100 条上限，任务页新增协作分页「加载更多」与自适应定时刷新（F10）；原生 `TaskSyncService` 接入显式关注的协作任务轮询、防提前停服与锁屏脱敏提醒（F11）；补齐 JS/Java 分页契约测试并抽出纯函数 `groupTasksForView`（S01/S02）。本仓库内全部 11 项代码与规范问题已闭环（仅跨仓库 F09 待确认授权后接入）。Android 版本号 23，沿用原签名。
- **v0.7.1（第一批审查高风险修复：F01/F02/F03/F04/F06/F12）**：修复快照首页延迟与并发刷新吞掉实时增量/复活已处理项（F01）；修复 `pending` 分页完成后仍被 `verify` 分页失败或页数上限阻断的问题，`TaskSyncService` 与前端均区分 `pendingComplete` / `verifyComplete`（F02）；控制面板「管理交付物」升级为下拉绑定真实任务、强制 `--strict` 校验并支持旧记录 `rebind`，限制项目白名单时拒绝空项目记录，普通任务在 `collab=false` 时正常查看自身交付物（F03）；新增 `/artifacts/verify`，手机原生缓存复用与 SAF 另存前强制联网复核并在拒绝/离线时清理占位文件与缓存，电脑撤销配对与外部删配对文件均实时清理磁盘副本（F04）；按「设备+工具+会话」隔离暂存草稿保护通知跳转不丢草稿不串设备（F06）；异步详情/预览/诊断弹窗增加令牌校验杜绝关后重弹（F12）。Android 版本号 22，沿用原签名。
- **v0.7.0（协作视图、交付物安全预览保存与设备诊断）**：落地 `desktop/orchestration.mjs` 只读协作摘要适配（固定 `agentctl tasks --summary --json` 契约、配对绑定引用、显式父子图/孤儿/环路/重复检测、未接入导出接口时诚实说明）、`desktop/artifacts.mjs` + `desktop/artifact-cli.mjs` 不可变交付副本（MD/TXT/PNG/JPEG/PDF，单文件 20 MiB，文本发布前敏感红线校验，前 256 KiB 安全预览，512 KiB 断点分块下载与等长替换拦截）、`android/src/ArtifactDownloader.java` 原生 SHA-256 校验下载与 SAF「另存为」及撤权清理、`android/assets/collab-state.js` 多机去重逻辑与任务页「全部/我发起的/协作」视图、以及 `/diagnostics` 分层设备诊断页。新增 `collab` 与 `artifacts` 两项独立权限默认关闭；Android 版本号 21，沿用原签名。
- **v0.6.8（0.7.0 M0 前置修复）**：修复重连快照中大量旧 `verify` 核实记录挤掉新 `pending` 提问的问题（旧客户端优先返回最近到期的有效待办；新客户端将 `pending` 与 `verify` 分离分页并锚定同代次同快照水位，期间缓冲增量事件并在拉齐后从原水位补放去重、绝不复活已回答/已过期项）；抽出独立可单测的前端合并模块 `android/assets/task-sync-state.js`；强化 `TaskSyncService` 分页未完不误撤通知、不提前停止关注。Android 版本号 20，沿用原签名。
- **v0.6.7** 修复 Pi 送达乱序、重放、核对状态、过期弹窗、空回答与附件模型分项判定。Android 版本号 19，沿用原签名。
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
