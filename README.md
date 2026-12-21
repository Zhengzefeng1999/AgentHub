# AgentHub · 多设备可插拔 AI Harness 移动端控制台

用一个轻量 Android App 直连多台 Windows 电脑上的多种 AI 编程代理与本地 Agent 服务，支持 **Cloudflare Tunnel（手机 4G/5G 免开 VPN/Tailscale）** 与 **Tailscale 私网** 双通道，提供原生实时流式思考、工具调用耗时监控、按任务请求中止以及 **App 内一键 OTA 更新**。

## 0.5.1 使用说明

- 首页工具标签可横滑，右侧箭头可搜索全部工具。选择工具后新建，只列出可用且可写的电脑。工作区有多个候选时需明确选择，应用运行期间按电脑和工具记住选择。
- 搜索先匹配各电脑已索引的会话，再分页。各工具自身的历史保留范围仍然适用。自定义 CLI 需要配置续聊参数并返回真实会话号才能续聊，旧版无法验证的本地记录只供查看。
- 模型和思考强度按工具支持情况显示。静态推荐不代表账号已开通。显式参数被拒时请重新选择。Antigravity 桌面会话会复查忙碌状态和历史变化，请避免同时在两端发送。
- 流中断后按任务序号续传。每个任务最多保留 8192 个事件及 2 MiB 回放数据，超过上限时以可读历史为准。结果待核实时请先查原会话，避免重复发送。
- 在「设备」页检查更新。应用先校验安装包摘要，再交给安卓系统完成安装。升级保留配对，手机和电脑建议使用相同版本。

## v0.5.1 核心特性

- **6 款内置 Harness 自动识别**：
  - `Codex`（App Server JSON-RPC）
  - `Antigravity`（ACP JSON-RPC，支持 CLI 与桌面端会话，附双端防覆盖提醒）
  - `Pi Web`（原生 HTTP + SSE 实时双向同步）
  - `Claude Code`（`stream-json` 实时思考/正文/工具流 + `--resume` / `--model` / `--effort`）
  - `OpenCode`（原生 `opencode acp` + SQLite 历史 + `opencode models`）
  - `DeepSeek Harness (dsh)`（`dsh --profile headless --json --session-id`）
- **可插拔自定义 Harness（手机免升级 APK）**：
  - 在电脑控制面板点击 **「管理 Harness」**（或编辑本机数据目录下的 `harnesses.json`），即可自由启停内置工具、覆盖非 PATH 工具路径，或按 `acp` / `claude-stream` / `dsh-json` / `cli` 4 种通用驱动新增任意 CLI（内置 `Kimi Code`、`Zcode`、`Gemini CLI` 等一键预设模板）。
  - 手机端首页筛选栏、设备能力标签、新建会话网格与消息徽章均由各电脑动态下发的元数据渲染，新增 Harness 后手机刷新即现。
  - 安全边界：可执行文件与参数仅保存在电脑本地配置，手机只能选用已登记 ID。
- **实时工具调用卡片与中止请求**：
  - 流式展示每个工具名称、参数摘要与实时计时（超过 30 秒自动高亮慢执行提示），点击红色方块请求中止，待电脑确认后再发送。外部启动的任务取决于工具是否提供中止接口。
- **Cloudflare 隧道 + Tailscale 双模式 & App 内 OTA 更新**：
  - 电脑端默认监听本地回环端口 `43728` 供 `cloudflared` 命名隧道转发（绕开 4G/5G 蜂窝网络 Tailscale 海外中继断流），同时兼容原有 Tailscale HTTPS 端口 `43726`。
  - 手机端内置 SHA-256 校验的 OTA 更新器，后续发版在 App 内一键拉取安装。

## 快速部署（Windows 电脑端）

1. 确保目标电脑已安装 **Node.js 22+**（带内置 `node:sqlite`）和 **Python 3.10+**（含 Tk，用于图形化控制面板；纯后台模式仅需 Node.js）。
2. 下载并解压 Release 中的 `AgentHub-Windows-0.5.1.zip`，双击 **`AgentHub.cmd`**（或运行 `desktop\launch.ps1`）。
3. **Cloudflare 隧道模式（推荐）**：
   - 在本机 `cloudflared` 配置中将规划的子域名转发至本地回环端口 `43728`（可用管理员权限运行 `desktop\apply-tunnel.ps1 -Hostname <你的子域名>` 自动写入并重启隧道服务），并完成对应 DNS 路由。
   - 在控制面板选择「Cloudflare 隧道」，填写域名，点击「启动服务」→ 勾选发送权限 → 点击「② 生成配对码」，用手机 AgentHub 扫码即可绑定。
4. **Tailscale 私网模式**：
   - 在控制面板切换至「Tailscale 私网」，选择在线安卓设备并生成配对码扫码。
5. **自定义 Harness**：
   - 点击面板中的「管理 Harness」，按预设或自定义协议新增即可，保存立即生效。

## 本地构建与测试

```powershell
# 1. 运行后端与自定义 Harness 集成测试
node --test tests/service.test.mjs

# 2. 运行移动端多视口 UI 回归测试（需 Playwright）
python tests/ui.py

# 3. 编译并签名 Android APK（需 JDK + Android SDK 35 + ZXing 3.5.3）
powershell -ExecutionPolicy Bypass -File android/build.ps1

# 4. 打包 Windows 分发压缩包
powershell -ExecutionPolicy Bypass -File package.ps1
```

## 开源许可与第三方声明

- Android 扫码模块使用 [ZXing 3.5.3](android/assets/ZXing-LICENSE)（Apache License 2.0）。
