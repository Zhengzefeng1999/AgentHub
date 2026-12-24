# AgentHub · 多设备可插拔 AI Harness 移动端控制台

用一个轻量 Android App 直连多台 Windows 电脑上的多种 AI 编程代理与本地 Agent 服务，支持 **Cloudflare Tunnel（手机 4G/5G 免开 VPN/Tailscale）** 与 **Tailscale 私网** 双通道，提供多设备实时任务看板、限时后台关注与锁屏隐私通知、手机端单次交互审批、截图与文档分块上传，以及 **App 内一键 OTA 更新**。

## v0.6.8 重连快照防挤出与同水位分页补放（M0）

- **待办永不被旧核实记录挤掉**：`tasks/snapshot` 对旧客户端优先按「最近到期在前」返回有效 `pending` 待办，再以剩余名额填充历史 `verify`；对新客户端分离返回 `pendingInteractions`、`verifyInteractions` 与分页元数据 `interactionMeta`（含总数、完整标记与续页游标）。
- **同代次同水位分页与防复活合并**：客户端首页立即显示已拿到的待办，后续分页严格绑定同一 `generation` 与 `snapshotCursor` 水位；翻页期间缓存增量事件，全部页拉齐后按交互编号与版本单调合并补放，确保 100+ 交互零漏项、零重复，且绝不复活翻页期间已回答或已过期的记录；遇到服务重启或水位过期自动重拉快照，不触发任何发送。
- **后台服务与跨版本兼容**：Android `TaskSyncService` 在 `pending` 分页拉齐前绝不误撤旧通知或触发 `all_done` 提前停止关注；新旧手机与电脑端混合版本均平滑降级可用。Android 版本号 20，沿用原签名，保留原有配对。

## v0.6.7 交互回执与附件选择

- Pi 先结束任务时，服务会等待已提交的回写结果。处理中重复提交会提示等待，送达失败后不会自动重发。核对最后一条异常回复后，任务显示「已核对（未确认送达）」并保留记录。
- 已过期或被其他端处理的交互会关闭对应弹窗。Pi 空回答无法提交，放弃时请使用「跳过 / 取消」。Codex 保留原输入行为。
- 图片和文档各自核对实测模型。手机在上传前按所选模型显示可用入口。
- 已安装的用户可在「设备」页检查更新。Android 版本号 19，沿用原签名，保留原有配对。

## v0.6.6 五轮审查边界全面收口

- **Pi 交互送达确认与短期限遵从（A、B）**：分离「单次原子认领」与「确认送达工具」，Pi 拒收（HTTP 503）或断连超时返回非 200 并转入任务页可见「待核实」卡片且禁止自动重发审批（任务结束亦标为 `verify` 不假报成功）；移除三处 10 秒下限，统一单一截止时间严格遵从工具给出的更短期限，到期后服务端拒绝并由前端与系统通知同步撤销。
- **离线 90 秒本地唤醒、模型级附件预检与清单逐项校验（C、D、E）**：设备持续离线跨过 90 秒由本地截止定时器准时弹出「待核实」卡片，恢复上线后自动复查移除；附件探测消费已确认的 `parameters` 事件分开记录 `requestedModel` 与 `actualModel`，手机端选附件与切换模型复用与服务端一致的模型判定，在上传前即明确告知受限原因；工作区附件清单升级逐项字段校验，拒绝 `[null]`、缺字段与混合损坏项且保留原文件。

## v0.6.5 真机实测热修与锁屏省电引导

- **Pi Web 交互严格白名单**：仅将真正阻塞等待回复的 `confirm` / `select` / `input` / `editor` 映射为手机端交互卡片并按请求 ID 去重，彻底过滤 `setWidget` / `setStatus` / `notify` / `setTitle` / `custom` 等单向扩展 UI 广播，杜绝空白提问刷屏。
- **锁屏省电策略一键引导**：检测系统电池优化状态（`isIgnoringBatteryOptimizations`），在开启「关注至任务结束」但系统仍处于省电/智能限制时提示并一键跳转设为「无限制」（小米 15 实测改「无限制」后锁屏 6 分钟+ SSE 长连接零断流）。

## v0.6.4 四轮审查边界收口

- **草稿保护与统一 90s 待核实闭环**：点击「回到原会话」在同设备下完整保留等待期编辑草稿（严禁跨设备携带）；首次 `tasksLookup` 超时自动调度复查，后台对「查无记录 / 查询超时 / 持续建档 / 设备离线」统一 90 秒转可见「待核实」卡片，并按设备分组并行核对，慢电脑绝不阻塞快电脑恢复。
- **逐项能力校验与安全防护**：`capabilities.json` 按每项能力独立记录工具版本与模型，单测某项绝不复活未测旧能力，工具版本未知/变更或切换模型自动降级「待验证」；附件清单损坏时保留原件并中止新增副本；等长异内容替换续传明确提示 `fileChanged` 并重置重传。

## v0.6.3 三轮审查收口与真实图文链路验证

- **延迟恢复与 90 秒可靠复查（F1、F2）**：统一即时与延迟会话恢复逻辑，延迟查回原任务后自动绑定 `threadId` 续聊（改写草稿时保留草稿并提供「回到原会话」）；按明确 90 秒截止时间防重入复查，设备上线自动触发对账，超期转入任务页可见「待核实」卡片并保留原请求编号。
- **上传内容摘要绑定与附件原子回滚（F3、F5）**：`/uploads/status` 返回 `sha256`，手机端续传和 `ready` 复用强制双校大小与摘要（杜绝等长异内容误复用），`status`/`finish` 超时异常均保留 `uploadId`；工作区副本清单写入失败立即回滚副本并取消 200 条静默截断。
- **稀疏本地筛选、系统级到期撤回与本机能力探测（F4、R4、A5）**：本地收藏/归档搜索优先补取别名命中并分离未拉取批次计数；审批通知启用 Android 原生 `setTimeoutAfter` 系统级到期自动销毁；新增 `desktop/probe-capabilities.mjs` 按工具版本自动失效校验，本机 `codex-cli 0.172.0` 已通过真实图片与文档双链路回读。

## v0.6.2 第二轮审查加固与可靠性收口

- **审批范围与隐私防泄漏（R2、N1、N4）**：统一汇总所有文件路径/位置列表单项截断态，泛化理由无明确文件目标强制转电脑确认，前后端均采用 `allowMobileApprove === true` 严格白名单；ACP 审批参数按白名单键提取安全摘要，敏感嵌套键值（password/token/secret/apiKey/Authorization/URL 凭据）绝不进入台账或回放并自动清洗旧库；手机 `pending_ops` 移除正文预览仅存路由元数据并及时写回清理。
- **任务接续、乱序保护与持续重连（R3、N2、N3）**：服务端在耗时操作前先登记在途 `clientRequestId`，`/tasks/lookup` 命中直接返回 `inFlight:true`，客户端不再过早清空待确认队列；找回新建终态任务时先绑定原 `threadId` 再刷新历史，防止下句误建新会话；任务状态按 `statusVersion` 与终态单调性合并；前台任务流与快照共用退避计时器并在恢复在线后自动重新挂流。
- **附件回滚、续传复用与诚实能力标注（A3、R5、A4、A5）**：工作区多文件复制逐项防覆盖并即时登记，中途失败自动回滚，删除失败保留重试；上传状态为 `ready` 时直接复用原 `uploadId` 完成校验；本地别名/收藏/归档超 100 条分批补取无漏项；缺本机实测 `capabilities.json` 时所有协议能力保守标为「待验证」；后台 `TaskSyncService` 支持审批到期自动撤回通知且离线设备不阻塞已结束任务自动停止。

## v0.6.1 安全与可靠性加固（基于 0.6.0 双轴代码审查）

- **隐私与审批意图保护（S1、S2、R2）**：`user_input` 回答原文仅在内存中直交当前工具连接，绝不写入 `interactions` / `task_events` 或接口响应，并自动清理旧表残留；提问弹窗清空即删键、选项与自由输入互斥、取消不带输入；审批截断或影响范围不完整时服务端硬拦截批准（`409 confirmOnDesktop`），强制转电脑确认。
- **跨版本互通与状态一致性（R1、R3、S3、S4、R4、A1）**：前后端统一采用标准 UUID v4（双向兼容 `0.5.1` 与 `0.6.x`）；原生持久化多设备 `pending_ops` 队列并在重启/切回前台时自动对账；`/tasks/events` 分页全量追赶积压事件并发送 `replay_done`，前端同代次拒绝迟到旧快照；后台 `TaskSyncService` 回放不误弹已过期审批、处理后自动撤回系统通知、启动失败自动恢复页面订阅并在关注任务全部结束后自动停止；服务端新增脱敏 `service.log` 与 stderr 诊断日志。
- **附件续传、深链与能力诚实标注（R5、A2–A5）**：上传中断保留 `uploadId` 支持界面一键断点续传；工作区文档副本按初始哈希跟踪，结束/失败/重启仅清理未修改副本；通知深链携带真实工具类型并由 `/history` 兜底修正；收藏/归档/本地别名通过 `/list` ID 补取防漏项；工具能力区分「已验证 / 待验证 / 不支持」，额度适配只读 `agentctl quota --cached`。

## v0.6.0 核心升级

- **多任务实时看板（M1）**：
  - 每台电脑在本地独立维护 `tasks.sqlite` 任务账本与递增事件游标，重启服务后未完成任务自动标记为「待核实」，绝不盲目重跑。
  - 底部导航升级为 **「会话 / 任务 / 设备」**，三台电脑独立拉取快照并订阅摘要事件流，单台慢端或离线不阻塞其他设备；支持按「待处理（审批/提问）→ 运行中 → 待核实 → 外部运行中（只读） → 最近结束」分组展示。
  - 支持持久化 `clientRequestId` 幂等提交与断线回执核查（`/tasks/lookup`），避免弱网重连重复发送。
- **限时后台关注与锁屏隐私通知（M2）**：
  - 新增原生 `TaskSyncService`（Android `dataSync` 前台服务 + Android 15 `onTimeout` 安全退出），手机主动开启 **「关注至任务结束」** 后，锁屏与后台可接收审批、提问、完成、失败与待核实提醒；停止关注仅关闭通知，**绝不中止电脑任务**。
  - 锁屏通知严格采用 `VISIBILITY_PRIVATE` 脱敏文案（如「笔记本有一项待确认操作」），锁屏不展示命令、正文或批准按钮；点击通知直达对应电脑原会话。
- **手机端单次交互审批与 Agent 提问（M3）**：
  - 电脑端新增独立权限开关 **「允许本配对处理审批」**（旧配对升级默认关闭，勾选即实时生效无需重新扫码）。
  - 支持 Codex 命令/文件变更审批与 `requestUserInput` 结构化提问、ACP（Antigravity / OpenCode / 自定义 ACP）`session/request_permission` 单次选项、以及 Pi Web 扩展交互；自动屏蔽永久授权，支持 120 秒超时自动拒绝、防重复提交、版本号校验与撤销配对即时失效。
- **截图、照片与文档分块上传（M4）**：
  - 电脑端新增独立权限开关 **「允许手机上传图片与文件」**（旧配对升级默认关闭）。
  - 手机原生调用系统照片选择器与 SAF 文件选择器（JPEG / PNG / WebP / TXT / Markdown / PDF，单文件 10 MB / 单次 5 个合计 25 MB），512 KiB 二进制分块直传、断点续传、全文件 SHA-256 与魔数/尺寸校验，落地电脑私有临时区并定时清理。
  - 按各 Harness 实测能力原生交付（Codex 原生图片 + 工作区安全子目录引用，Pi Web / ACP 原生图片）；目标工具不支持时发送前明确拦截，绝不静默丢文件。
- **P1 体验升级**：
  - 会话本地管理（置顶、收藏、本地重命名、归档、移出列表，均可一键撤销且不修改电脑原历史）。
  - 浅色 / 深色 / 跟随系统主题（同一套语义 CSS 变量 + 动态系统栏配色）。
  - 明确标识模型「请求值 / 工具已确认」状态，支持读取本机已有额度缓存（未知保持未知）。

## 内置与自定义 Harness

- **6 款内置 Harness 自动识别**：`Codex`、`Antigravity`、`Pi`、`Claude Code`、`OpenCode`、`DeepSeek (dsh)`。
- **可插拔自定义 Harness（手机免升级 APK）**：在电脑控制面板点击「管理 Harness」（或编辑本机数据目录 `harnesses.json`），支持 `acp` / `claude-stream` / `dsh-json` / `cli` 4 种驱动及预设模板。

## 快速部署（Windows 电脑端）

1. 确保目标电脑已安装 **Node.js 22+**（带内置 `node:sqlite`）和 **Python 3.10+**（含 Tk，用于图形化控制面板；纯后台模式仅需 Node.js）。
2. 下载并解压 Release 中的 `AgentHub-Windows-0.6.7.zip`，双击 **`AgentHub.cmd`**（或运行 `desktop\launch.ps1`）。
3. **Cloudflare 隧道模式（推荐）**：
   - 将规划的子域名转发至本地回环端口 `43728`（可用管理员权限运行 `desktop\apply-tunnel.ps1 -Hostname <你的子域名>`）。
   - 在控制面板点击「启动服务」，按需勾选发送 / 审批 / 上传权限后生成配对码，用手机 AgentHub 扫码即可。
4. **旧版无缝升级**：覆盖安装 `0.6.0` 服务端与 APK 会完整保留已有配对；新增的「审批」与「上传」敏感权限默认关闭，可在电脑控制面板随时勾选即时生效。

## 本地构建与测试

```powershell
# 1. 运行后端与 0.6.x 契约回归测试（需先 dot-source desktop/init.ps1）
node --test tests/service.test.mjs tests/v060.test.mjs tests/v061.test.mjs tests/v062.test.mjs tests/v063.test.mjs tests/v064.test.mjs tests/v065.test.mjs

# 2. 运行移动端多视口 UI 与 0.6.x 端到端测试（需 Playwright）
python tests/ui.py
python tests/ui_v060.py
python tests/ui_v061.py
python tests/ui_v062.py
python tests/ui_v063.py
python tests/ui_v064.py

# 3. 按当前设备实测 Codex 图片与文档回读并写入本机 capabilities.json
node desktop/probe-capabilities.mjs --tool Codex --mode all --write

# 3. 编译并签名 Android APK（需 JDK + Android SDK 35 + ZXing 3.5.3）
powershell -ExecutionPolicy Bypass -File android/build.ps1

# 4. 打包 Windows 分发压缩包
powershell -ExecutionPolicy Bypass -File package.ps1
```

## 开源许可与第三方声明

- Android 扫码模块使用 [ZXing 3.5.3](android/assets/ZXing-LICENSE)（Apache License 2.0）。
