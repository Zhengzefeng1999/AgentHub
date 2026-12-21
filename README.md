# AgentHub · 多设备可插拔 AI Harness 移动端控制台

用一个轻量 Android App 直连多台 Windows 电脑上的多种 AI 编程代理与本地 Agent 服务，支持 **Cloudflare Tunnel（手机 4G/5G 免开 VPN/Tailscale）** 与 **Tailscale 私网** 双通道，提供多设备实时任务看板、限时后台关注与锁屏隐私通知、手机端单次交互审批、截图与文档分块上传，以及 **App 内一键 OTA 更新**。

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
2. 下载并解压 Release 中的 `AgentHub-Windows-0.6.0.zip`，双击 **`AgentHub.cmd`**（或运行 `desktop\launch.ps1`）。
3. **Cloudflare 隧道模式（推荐）**：
   - 将规划的子域名转发至本地回环端口 `43728`（可用管理员权限运行 `desktop\apply-tunnel.ps1 -Hostname <你的子域名>`）。
   - 在控制面板点击「启动服务」，按需勾选发送 / 审批 / 上传权限后生成配对码，用手机 AgentHub 扫码即可。
4. **旧版无缝升级**：覆盖安装 `0.6.0` 服务端与 APK 会完整保留已有配对；新增的「审批」与「上传」敏感权限默认关闭，可在电脑控制面板随时勾选即时生效。

## 本地构建与测试

```powershell
# 1. 运行后端与 0.6.0 契约回归测试（需先 dot-source desktop/init.ps1）
node --test tests/service.test.mjs tests/v060.test.mjs

# 2. 运行移动端多视口 UI 与 0.6.0 端到端测试（需 Playwright）
python tests/ui.py
python tests/ui_v060.py

# 3. 编译并签名 Android APK（需 JDK + Android SDK 35 + ZXing 3.5.3）
powershell -ExecutionPolicy Bypass -File android/build.ps1

# 4. 打包 Windows 分发压缩包
powershell -ExecutionPolicy Bypass -File package.ps1
```

## 开源许可与第三方声明

- Android 扫码模块使用 [ZXing 3.5.3](android/assets/ZXing-LICENSE)（Apache License 2.0）。
