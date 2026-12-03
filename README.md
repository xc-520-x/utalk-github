# Utalk 口语刷课 · 图形界面版

[![Stars](https://img.shields.io/github/stars/xc-520-x/utalk-github?style=social)](https://github.com/xc-520-x/utalk-github)
[![Forks](https://img.shields.io/github/forks/xc-520-x/utalk-github?style=social)](https://github.com/xc-520-x/utalk-github/fork)
[![License](https://img.shields.io/badge/license-PolyForm%20NC%201.0.0-blue)](LICENSE)

**觉得有用就点个 ⭐ Star，让更多人看到。**

外研社 Utalk（`utalk.unipus.cn`）口语题批量提交工具。装好后有界面，鼠标点几下就行。

> **⚠️ 本项目采用 PolyForm Noncommercial 1.0.0 协议，禁止商业使用。** 仅限个人学习研究，不得用于出售、代刷、收费服务或任何商业产品。
> 完整条款见 [DISCLAIMER.md](DISCLAIMER.md)。
>
> 仅用于自己已选修的课程。使用后果自负。

---

# 给你的 Agent 的指令

把下面这一整段复制给你的 AI agent（豆包 / DSH / Claude Code / Cursor / Codex 都行）：

```text
帮我把 https://github.com/xc-520-x/utalk-github 部署到本机并跑起来。

用 PowerShell 执行，一条一条来。每步执行完把输出给我看，我确认后再继续下一步。
任何一步失败就停下来，把完整报错贴给我，不要自己改代码、不要跳过验证。

【第 1 步：检查环境】
node -v
预期看到 v18.x 或更高。如果没有，告诉我装 Node.js。

Test-Path "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
Test-Path "C:\Program Files\Microsoft\Edge\Application\msedge.exe"
两个里必须有一个返回 True。都是 False 就告诉我装 Edge。

【第 2 步：克隆代码】
git clone https://github.com/xc-520-x/utalk-github
cd utalk-github
验证：Test-Path .\server.mjs
预期返回 True。

【第 3 步：装依赖】
npm install --registry=https://registry.npmmirror.com --no-audit --no-fund
这一步可能要 1-3 分钟，等它跑完。
验证：
Test-Path .\node_modules\playwright-core
Test-Path .\node_modules\express
两个都要返回 True。
如果 npm install 报错或超过 5 分钟，去掉 --registry 参数再试一次，还失败就停下来告诉我。

【第 4 步：启动浏览器】
$E = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if (-not (Test-Path $E)) { $E = "C:\Program Files\Microsoft\Edge\Application\msedge.exe" }
$U = "$env:LOCALAPPDATA\utalk-edge-profile"
if (-not (Test-Path $U)) { New-Item -ItemType Directory $U -Force | Out-Null }
Start-Process $E -ArgumentList "--remote-debugging-port=9223","--user-data-dir=$U","https://utalk.unipus.cn/page/homePage.html"
Start-Sleep -Seconds 10
验证：
(Invoke-WebRequest http://127.0.0.1:9223/json/version -UseBasicParsing).Content
预期返回一段 JSON，里面有 "Browser":"Edg/..."。
重点看 User-Agent：如果有 HeadlessChrome 字样，说明是无头模式，告诉我重新开普通窗口。
如果这一步报错连不上 9223，把错误贴给我。

【第 5 步：启动面板服务】
注意：这一步必须用 Start-Process 后台启动，不要直接运行 npm start，那样会卡住会话。
Start-Process cmd.exe -ArgumentList '/c',"cd /d `"$PWD`" && set CDP_PORT=9223 && node server.mjs > server.out.log 2> server.err.log" -WindowStyle Hidden
Start-Sleep -Seconds 6
验证：
(Invoke-WebRequest http://127.0.0.1:7788/api/state -UseBasicParsing).StatusCode
预期返回 200。
如果失败，把 Get-Content .\server.err.log 的内容贴给我。

【第 6 步：验证接管】
Invoke-RestMethod http://127.0.0.1:7788/api/attach -Method POST
预期返回 ok=True 和 hasUnipus=True。
如果 ok=False，把 error 字段原样贴给我。

【第 7 步：告诉我结果】
汇报这几项：
- Node 版本
- 使用的 Edge 路径
- 9223 端口是否通
- 7788 面板是否通
- 第 6 步的完整返回

然后提醒我：去 Edge 窗口里用「验证码登录」登进 utalk。

【注意】
- 第 4 步和第 5 步必须用 Start-Process 后台启动，直接跑会阻塞
- 不要修改 server.mjs 的任何代码
- 不要代替我输入账号密码
- 每一步验证不通过就停下，不要说"应该可以了"
```

---

# 装完之后你用三步

### 第 1 步：在那个 Edge 窗口里登录

点 **「验证码登录」** → 输手机号 → 点获取验证码 → 填短信码 → 登录。

不需要密码。登录完窗口留着别关，刷课要用它。

### 第 2 步：回面板点接管

浏览器打开 **http://127.0.0.1:7788**，点「**接管已开的浏览器**」。

面板会显示「已登录：你的名字」。

### 第 3 步：勾课程，开刷

切到「**开始刷课**」页 → 勾选 286 校园情景口语 → 点「**开始刷课**」。

下面的「实时输出」会滚动显示每页结果：

```
[18:30:05] === 286 校园情景口语 ===
[18:30:20]   节点数 282
[18:30:45] 总节点 282（其中 102 个不计分页）
[18:30:45] 待做 148 页
[18:30:46] 音频引用池 122 条
[18:31:56]   [1/148] u0g18 roleplay_old 1题 成功
```

---

## 不想用 Agent？双击安装

双击 **`安装.bat`**，五步全自动：

```
[1/5] 检查 Node        → 没有会提示下载地址
[2/5] 检查 Edge        → 自动找安装路径
[3/5] 装依赖           → 镜像失败自动换官方源
[4/5] 开浏览器 9223    → 等端口就绪
[5/5] 开面板 7788      → 自动打开网页
```

跑完浏览器自动打开面板，Edge 停在 utalk 登录页。剩下的走上面「装完之后你用三步」。

---

## 日常使用（装好之后每次开机）

```
启动Edge.bat   →  开浏览器
启动.bat       →  开面板
点「接管已开的浏览器」
点「开始刷课」
```

登录一次能管很久，Edge 的 profile 会记住会话。

---

## 界面说明

左侧四个页签：

| 页签 | 作用 |
|---|---|
| **仪表盘** | 登录状态、两门课进度、本轮已提交页数 |
| **开始刷课** | 选课程、开始/停止、看实时输出 |
| **运行日志** | 全屏日志，可复制 |
| **设置** | 间隔、上限、目标分数、重新检测登录 |

### 参数怎么填

| 参数 | 默认 | 说明 |
|---|---|---|
| 每页间隔 | `60000` | 毫秒。60 秒是安全值，**别调低**，调低会触发平台限流 |
| 单次上限 | `240` | 分钟。跑满自动停，下次点开始会跳过已完成的 |
| 目标分数 | `0.95` | 95 分。建议 0.90–0.98，别给 1.0 |

---

## 常见问题

**Q：接管时报「端口 9223 上没有可连接的浏览器」**

先双击 `启动Edge.bat`。它没开，就没人可接管。

**Q：接管时报「无头浏览器（HeadlessChrome）」**

9223 被别的程序占了。换端口：

```cmd
启动Edge.bat 9224
set CDP_PORT=9224
npm start
```

**Q：接管成功了但显示「没检测到登录态」**

在 Edge 窗口里登录 utalk，然后回面板点「重新检测登录状态」。

**Q：刷到一半出现「操作过于频繁」**

平台限流。等 30 分钟再点「开始刷课」，已完成的页会自动跳过。

**Q：能关掉面板网页吗**

网页可以关，任务不会停。但**启动服务的黑窗口不能关**。

**Q：刷完为什么不是 100 分**

课程总评 = 平时成绩 20 + 能力成绩 80。

```
平时成绩 20
├── 教程学习时长 5   ← 要累计 20 小时，只能真实挂机
├── 教程成绩     5   ← 本工具刷的
├── 测试综合成绩 5   ← 看课程有没有配
└── 作业综合成绩 5   ← 看课程有没有配

能力成绩 80
├── 口语成绩 40      ← 本工具刷的
└── 听力成绩 40      ← 看课程有没有配
```

**本工具只能影响「教程成绩」和「口语成绩」。** 学习时长、测试、作业、听力取决于课程配置，未配置就是 0 分。

**Q：账号密码安全吗**

全部在你自己电脑上跑（`127.0.0.1`），不经任何第三方服务器。登录态存在浏览器 profile 目录里，不会上传。

---

## 文件说明

```
utalk-github/
├── 安装.bat            双击一键安装（不用 Agent 时）
├── 启动.bat            只启动面板（装好之后用）
├── 启动Edge.bat        只开浏览器（面板已在跑时用）
├── server.mjs          后端（登录 + 刷课 + 接口）
├── public/index.html   面板界面
├── cli/                命令行版（无界面环境用）
│   ├── utalk.mjs
│   └── check.mjs
├── DEPLOY.md           部署说明（README 里的指令也可单独看这份）
└── package.json
```

---

## 技术说明

- 后端用 `playwright-core` 驱动本机 Edge，不需要下载额外浏览器
- 通过 CDP（Chrome DevTools Protocol）接管已开的窗口，端口默认 9223
- 刷课逻辑：从页面 redux store 读课程树拿真实路径 → 读 `courseSummary` 拿真实题数 → 直接 POST 提交接口
- 平台服务端不复算分数，客户端给多少存多少
- 安全速率实测 60 秒/页，21 页连发零失败

---

PolyForm Noncommercial License 1.0.0
