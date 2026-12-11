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

【第 4 步：创建桌面图标】
powershell -ExecutionPolicy Bypass -File .\创建桌面图标.ps1
这一步会生成隐藏启动器 + 桌面快捷方式，把输出全部贴给我。
预期看到：
  vbs 是 UTF-16 LE : True
  快捷方式存在      : True
  指向              : C:\Windows\System32\wscript.exe
如果报错，多半是 start.ps1 缺失或 PowerShell 执行策略被拦，把报错贴给我。

【第 5 步：一键启动 + 替我把面板打开】
第一步，起服务：
powershell -ExecutionPolicy Bypass -File .\start.ps1

第二步，由你直接帮我打开面板（这一步必须你做，别指望桌面图标）：
Start-Process 'http://127.0.0.1:7788/'
如果你有自己能控制的浏览器（比如 ego-browser），用它打开 http://127.0.0.1:7788/ 更稳。

为什么这步要你来做：桌面图标在某些机器上会被 Windows 前台锁挡住 ——
服务起来了、窗口也建了，但不弹到最前，用户看着就像「点了没反应」。
你去开，就绕过了这个问题。

打开后确认：
- 页面标题是「Utalk 刷课面板」→ 成功，继续第 6 步
- 打不开 → 先用这个循环等最多 20 秒：
  for ($i=0; $i -lt 40; $i++) { try { (Invoke-WebRequest http://127.0.0.1:7788/api/state -UseBasicParsing -TimeoutSec 2).StatusCode; break } catch { Start-Sleep -Milliseconds 500 } }
- 还是连不上，把 Get-Content .\server.err.log 的内容贴给我。

注意：不要自己另起 Edge，也不要手拼 --remote-debugging-port。
start.ps1 已经处理了端口、profile、麦克风参数，还有这台机器
NO_PROXY/no_proxy 大小写重复导致 Start-Process 崩的坑。

【第 6 步：一键就绪（接管 + 麦克风 + 认登录，一次搞定）】
Invoke-RestMethod http://127.0.0.1:7788/api/auto -Method POST

看返回的 ok / attached / loggedIn / steps：
- attached=false 且 hint 说没有浏览器 → 重新跑一次 .\start.ps1，再调 /api/auto
- loggedIn=true → 已经登录，可以直接开跑，不用再做什么
- loggedIn=false（needLogin=true）→ 告诉我去面板填手机号+密码点「登录」。
  不要代替我输密码。

麦克风由 /api/auto 一并授权，不用单独调。想单独确认：
Invoke-RestMethod http://127.0.0.1:7788/api/mic
预期 state 为 "granted"。不是的话：
Invoke-RestMethod http://127.0.0.1:7788/api/mic/grant -Method POST

【第 7 步：刷课前自检】
已经登录后做这两项，确认能正常跑再开全量。

A. 音频引用池（口语题靠它拿你自己以前的录音地址）：
Invoke-RestMethod http://127.0.0.1:7788/api/pool
看 count。大于 0 就是有货。等于 0 要告诉用户：
"口语题会以空音频提交，平台不复核就能过，复核就不认；建议先在浏览器里手动做一题留个录音。"
不要因为 count=0 就停下，照常可以跑。

B. 打点接口参数（影响学习目标/视频/词汇这类不计分页）：
Invoke-RestMethod http://127.0.0.1:7788/api/mark-test -Method POST -ContentType 'application/json' -Body '{"course":"<课程 course-v1>","leaf":"<某个 leaf>","cid":"<cid>"}'
ok=true 表示参数对。ok=false 时把 raw 字段原样贴给用户，不要自己改成别的参数重试。

【第 8 步：告诉我结果】
汇报这几项：
- Node 版本
- 使用的 Edge 路径
- 9223 端口是否通
- 7788 面板是否通
- 第 6 步 /api/auto 的完整返回（steps 全部贴出来）
- /api/mic 的 state 值
- 第 7 步 /api/pool 的 count
- 第 7 步 /api/mark-test 的 ok 和 raw

然后告诉我：打开 http://127.0.0.1:7788 ，账号密码区填手机号+密码点「登录」，
勾上「记住密码」之后就不用再填了。登录成功会自动开刷。

【注意】
- 第 5 步只跑 start.ps1，不要自己另起 Edge 或手拼 --remote-debugging-port，
  start.ps1 已经处理了 profile、端口、麦克风参数，还有 NO_PROXY 大小写重复的坑
- 不要修改 server.mjs 的任何代码
- 不要代替我输入账号密码
- 每一步验证不通过就停下，不要说"应该可以了"
- 日志里出现 600002 不要直接判成限流。先看日志有没有「600002 但题数已读出」，
  有这句说明不是限流，是接口字段或账号权限问题，把那条原始返回贴给用户
- 日志里出现「失败：没有权限」先查麦克风（面板「授权麦克风」），不要当登录问题处理
- 我说「关掉 / 退出」就调 POST /api/shutdown，它会停任务、关本工具的 Edge、服务退出

【附加一：想刷的课不在内置那两门里】
内置只有 286 和 309。别的课这样加：
1. 让我在 Edge 里打开那门课的任意一个课时
2. 复制地址栏整条链接（要带 cid 和 course-v1）
3. 调这个接口登记：
   Invoke-RestMethod http://127.0.0.1:7788/api/course/add -Method POST -ContentType 'application/json' -Body '{"url":"<整条链接>"}'
   预期返回 ok=true 和一个 key
4. 确认课程表：
   Invoke-RestMethod http://127.0.0.1:7788/api/courses
5. 开始刷课时把那个 key 放进 courses 数组：
   Invoke-RestMethod http://127.0.0.1:7788/api/run -Method POST -ContentType 'application/json' -Body '{"courses":["<key>"]}'
课程树是运行时从页面读的，不写死节点数，所以任何能打开的课时都能跑。

【附加二：跑完之后怎么判断跑没跑成】
1. 计分页看日志里的「[n/total] xxx 成功」
2. 不计分页看最后的「不计分页：成功 N / 失败 M」
3. 整体看「已提交 X 页」那个计数和课程进度百分比
4. 有失败就先看是哪一类：
   - 没有权限 → 麦克风，去面板点「授权麦克风」
   - 频繁 / 操作过于 → 真限流，等 30 分钟重跑，已完成的会自动跳过
   - invalid / 参数 → 结构问题，重跑会重读题数
   - 600002 → 把原始返回贴出来，别等
5. 不要因为个别页失败就说"都跑完了"，按上面的分类说清楚
```

---

# 装完之后你用三步

### 第 1 步：双击桌面「Utalk 刷课」

（第一次要先跑一次 `创建桌面图标.ps1`，见上面「日常使用」。）

自动做完这些，约 **3.7 秒**：

> 起服务 → 起 Edge → 打开面板 → 接管浏览器 → 授权麦克风 → 检测登录

### 第 2 步：填账号密码

面板「账号」区填 **手机号 + 密码** → 点 **「登录」**。

**勾上「记住密码」之后，以后打开就自动登录，这一步永久省掉。**

### 麦克风不用管

`/api/auto` 接管时就自动授权了。面板上显示绿色 **已授权** 就是好的。

万一显示 **被拒绝**，点旁边的「授权麦克风」；再不行就在 Edge 里点开任意口语题，地址栏麦克风图标选「允许」。

### 第 3 步：勾课程，开刷

切到「**开始刷课**」页 → 勾选课程 → 点「**开始刷课**」。

内置两门（默认已勾）：

| 课程 | course-v1 | 节点数 |
|---|---|---|
| 校园情景口语 | `unipus+kdxyspeaking+2017_05` | 282 |
| 四级口语开口说 | `Unipus+sxcet4speaking+2017_09` | 55 |

**想刷别的课**：在「加一门课」框里粘一条课时链接，点「解析并添加」就行，见下面「课程范围」。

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

## 课程范围（能刷哪些）

**不再写死 286/309。** 课程树是从播放器页面的 redux store 现取的，所以只要链接能打开，课程就能跑。

### 怎么加一门课

在 Edge 里打开**任意一个课时**，复制地址栏整条链接：

```
https://ucontent.unipus.cn/_utalk_default/pc.html?cid=1064841#/course-v1:unipus+kdxyspeaking+2017_05/courseware/u0/u0g1/u0g514/u0g515/p_1
```

粘进面板「加一门课」→ 点「解析并添加」。链接里这三个字段是必须的：

| 字段 | 从哪来 | 例子 |
|---|---|---|
| `cid` | `?cid=` 后面 | `1064841` |
| `course-v1:…` | `#/` 后面一段 | `course-v1:unipus+kdxyspeaking+2017_05` |
| 入口节点 | `courseware/` 后面 | `u0/u0g1/u0g514/u0g515` |

加过的课存在 `courses.json` 里，重启不丢。右下角 `×` 可以删。

### 支持三种播放器

| 播放器 | 路径 | 说明 |
|---|---|---|
| utalk 1 | `_utalk_default` | 本工具默认，实测跑通 |
| utalk 2 | `_utalk2_default` | 新版练一练，已支持解析 |
| U校园旧版 | `_pc_default` | 已支持解析 |

播放器从链接里自动识别，不用选。

### 刷不了的情况

| 情况 | 原因 |
|---|---|
| 题目要**真实录音**且平台复核音频 | 本工具提交的是分数，不带真实音频；平台不复算就成，复核就废 |
| 老师批改的主观题 | 服务端不按 `answers[k].score` 入库 |
| U校园 AI 版（`u.unipus.cn`） | 不是一套系统，接口不同，本工具不覆盖 |

前两种在日志里表现为「成功但成绩没变」或返回 `code` 非 0。遇到就把日志发出来。

### 同类项目对比（2026-12 查的）

| 项目 | 星 | 做法 | 能不能刷任意课 |
|---|---|---|---|
| **本工具** | — | 直接提交分数，服务端不复算 | **能**，粘链接即可 |
| `Tat-akat/AutoUtalk` | 2 | TTS 合成人声 → 推 clio 评测 → 提交真实音频 | 能，同样粘链接 |
| `Tat-akat/Utalk-Leaner` | 2 | 同上，做成 agent 技能包 | 能 |
| `yibiya/Unipus-UTalk-score-controller` | 1 | 浏览器脚本，拦截评分请求改分 | 只能改显示 |
| `sharp-heiper/unipus-utalk-helper` | 1 | 浏览器扩展，覆盖 utalk2 多种题型 | 只适配本学期 |

**结论**：想连"要真实录音"的题也刷，得学 AutoUtalk 那条路——用 Windows 内置语音（SAPI）合成朗读，走平台的 clio 评测接口拿真分。本工具走的是"直接写分"，快但依赖服务端不复算。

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

跑完浏览器自动打开面板，在面板里填账号密码点「登录」。剩下的走上面「装完之后你用三步」。

---

## 日常使用（装好之后每次开机）

**第一次：跑一次「创建桌面图标」**

```powershell
powershell -ExecutionPolicy Bypass -File .\创建桌面图标.ps1
```

它做两件事，都有自检输出：

```
1. 在 C:\utalk-launch 生成隐藏启动器 vbs（UTF-16 LE）
2. 桌面生成「Utalk 刷课」快捷方式，指向 wscript.exe
```

> 为什么要 vbs：快捷方式直接指 .bat 会闪黑窗口；`wscript.exe` 是 GUI 程序，天生没有控制台。

**之后每次：双击桌面「Utalk 刷课」图标就行。**

它会自动做完这些：

```
1. 面板服务没起 → 后台起（无窗口）
2. Edge 没起 → 起（带调试端口，用你登录过的 profile）
3. 打开面板页面
4. 面板自己接管浏览器、认登录
5. 没登录 → 把登录页推到前面
6. 登完自动识别 → 按设置自动开始刷课
```

实测从双击到双就绪约 **17 秒**。

### 设置里的「登录成功后自动开始刷课」

勾上（默认勾）：

```
点图标 → 自动登录 → 自动开刷
```

取消勾：登录后停在面板，自己点「开始刷课」。

### 面板上就两个按钮

| 按钮 | 作用 |
|---|---|
| **暂停 / 继续** | 同一个按钮来回切。暂停＝关掉浏览器、任务停住；继续＝重新打开浏览器 |
| **关闭** | 停任务 → 关本工具的 Edge → 服务退出（你自己其他 Edge 窗口不受影响） |

另外：账号区一个「登录」，刷课页一个「开始刷课」（跑起来变「停止」）。

**所有按钮任何时候都能点**，不存在灰掉点不动的情况。

---

## 接口一览（给 agent 用）

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/api/state` | 运行状态、登录信息、课程进度、已登记课程 `registry`、`attached` |
| POST | `/api/auto` | **一键就绪**：接管浏览器 → 认登录 → 没登录返回 `needLogin`（不再跳登录页） |
| POST | `/api/login` | 用账号密码登录（填了手机号+密码才用） |
| POST | `/api/open-login` | 打开登录页，异步等用户登 |
| POST | `/api/pause` | 暂停登录等待并关浏览器 |
| POST | `/api/resume` | 继续，重新打开登录页 |
| GET | `/api/courses` | 列出所有课程（内置 + 自定义） |
| POST | `/api/course/add` | `{"url":"课时链接"}` → 解析并登记课程 |
| POST | `/api/course/remove` | `{"key":"c1088999_xxx"}` → 删自定义课 |
| POST | `/api/attach` | 接管 9223 上的浏览器，返回 `tabs` / `picked` / `mic` |
| GET | `/api/pages` | 列出所有 utalk 标签页，带 `id`、`score`、登录线索 |
| POST | `/api/pick-page` | 选中某页，body `{"id": 3}` 或 `{"index": 0}` |
| POST | `/api/check` | 检测登录态，返回 `state`：`ok` / `login` / `school` / `unknown` / `noctx` / `nopage` |
| GET | `/api/mic` | 麦克风权限：`granted` / `denied` / `prompt` |
| POST | `/api/mic/grant` | 给 unipus 四个域名授权麦克风 |
| GET | `/api/pool` | 音频引用池自检：几条、空没空 |
| POST | `/api/mark-test` | 试跑打点，返回原始响应（`course` / `leaf` / `cid`） |
| POST | `/api/run` | 开始刷课，body `{"courses":["286","c1088999_xxx"]}` |
| POST | `/api/stop` | 停止 |
| POST | `/api/detach` | 断开接管，不关你的浏览器 |
| POST | `/api/reset` | 清状态重新登录 |
| POST | `/api/shutdown` | **随时关闭**：停任务 → 关本工具的 Edge（不动你其他窗口）→ 服务退出 |

---

## 界面说明

左侧四个页签：

| 页签 | 作用 |
|---|---|
| **仪表盘** | 登录状态、两门课进度、本轮已提交页数 |
| **开始刷课** | 选课程、开始/停止、看实时输出 |
| **运行日志** | 全屏日志，可复制 |
| **设置** | 间隔、上限、目标分数、登录后自动开始 |

### 参数怎么填

| 参数 | 默认 | 说明 |
|---|---|---|
| 每页间隔 | `60000` | 毫秒。60 秒是安全值，**别调低**，调低会触发平台限流 |
| 单次上限 | `240` | 分钟。跑满自动停，下次点开始会跳过已完成的 |
| 目标分数 | `0.95` | 95 分。建议 0.90–0.98，别给 1.0 |

---

## 常见问题

**Q：双击桌面图标没反应，屏幕上看不到面板**

服务其实起来了，窗口也建了，只是被 Windows 前台锁挡在别的窗口后面（尤其你的编辑器/IDE 最大化时）。

**不用修图标，直接开**：

```powershell
Start-Process 'http://127.0.0.1:7788/'
```

或者让 agent 帮你开。先确认服务在跑：

```powershell
(Invoke-WebRequest http://127.0.0.1:7788/api/state -UseBasicParsing).StatusCode
# 200 = 服务正常，只是窗口没到前面
```

`200` 但看不到面板，就是纯显示问题，浏览器手动输 `http://127.0.0.1:7788` 一定打得开。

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

两种情况：

**① 登录发生在新标签页里**（最常见）

面板「账号」区域会列出所有 utalk 标签页，每行左边标着状态：

```
已登录   Utalk  ← 点这一行
登录页   Utalk
卡在学校 Utalk
```

点中显示「已登录」的那一行，面板会自动重新检测。

② 只有一个标签页且是登录页

在面板里填手机号+密码点「登录」。

**Q：刷课日志全是「失败：没有权限」**

**这是麦克风没授权，不是登录问题，也不是限流。**

`shortAnswer`、`roleplay`、`scoopforsentencesrecord` 这些口语题要录音，浏览器不给麦克风权限就直接失败。

三步解决：

```
1. 面板「账号」区点「授权麦克风」→ 显示绿色「已授权」
2. 还是不行：在 Edge 里点开任意口语题，地址栏麦克风图标选「允许」
3. 确认 Edge 是用 启动Edge.bat 打开的（它带 --use-fake-ui-for-media-stream）
```

授权后重跑，**已成功的页会自动跳过，不会重复提交**。

**Q：卡在「选择学校」，选完提示「学校暂未支持」**

这不是本工具的问题。统一登录把浏览器带回 utalk 后，平台自己弹的学校验证。

处理顺序：

```
1. 关掉旧标签页，在 Edge 里手动打开 https://utalk.unipus.cn/
2. 用你平时能登进去的方式登录
3. 回面板刷新，它会自动接管并认出登录态
```

如果官网手动打开也是同样提示，说明是账号与学校的关联问题，得找学校教务或外研社客服。

**Q：刷到一半出现「操作过于频繁」**

平台限流。等 30 分钟再点「开始刷课」，已完成的页会自动跳过。

**Q：能关掉面板网页吗**

网页可以关，任务不会停。但**启动服务的黑窗口不能关**。

**Q：我要刷的课不在列表里**

面板「加一门课」粘一条课时链接就能加。链接必须从播放器里复制，带 `cid` 和 `course-v1`。

加完存进 `courses.json`，重启还在。点卡片右上角 `×` 删掉。

**Q：加进去了但取树失败**

三种可能：

```
1. 链接里的入口节点不对 —— 换一个课时重新复制
2. 这门课用的是另一个播放器 —— 链接里 _utalk2_default / _pc_default 会自动识别，
   但页面结构可能不同，目前以 _utalk_default 实测最稳
3. 账号没选这门课 —— 先用浏览器能正常打开那门课，再来加
```

日志会打「节点数 N（异常，重试）」，三次都异常就取树失败。

**Q：日志出现「音频引用池 0 条」**

池子是空的 —— 这门课在你账号下还没留下过录音记录。

```
口语题会用空音频地址提交。平台不复核音频能过，复核就不认。
```

想让池子有货：在浏览器里**手动做一题口语**，录一句就行，然后回来重跑。池子会扫 `localStorage`/`sessionStorage`/redux 里的 `speech-proxy/{你的uid}/` 地址。

自检：

```powershell
Invoke-RestMethod http://127.0.0.1:7788/api/pool
```

**Q：600002 到底是限流还是别的问题**

以前一律当限流等 30 分钟，现在会分类：

| 类别 | 判据 | 处置 |
|---|---|---|
| 权限 | 返回里有 `没有权限` / `401` / `403` | 授权麦克风 |
| 限流 | 有 `频繁` / `rate limit` / `操作过于` | 停 30 分钟 |
| 结构 | 有 `invalid` / `len` / `参数` | 重读题数，跳过这页 |
| **未知 600002** | 题数已读出仍报 600002，且上面都不匹配 | **不是限流**，日志会打原始返回，别傻等 |

**Q：不计分页（学习目标 / 视频 / 词汇）怎么算完成**

刷完计分页后会自动跑一轮打点：

```
POST /api/mobile/user_group/{courseId}/{leaf}/progress/
body { status:1, rid:"flowengine:studyStatus:1:<leaf>", groupId:"<leaf>", version:"default" }
```

286 有 102 个这种页，以前全部跳过、永远不算完成。现在会逐个标记。

先验一次某个 leaf 再跑全量：

```powershell
Invoke-RestMethod http://127.0.0.1:7788/api/mark-test -Method POST -ContentType 'application/json' -Body '{"course":"course-v1:unipus+kdxyspeaking+2017_05","leaf":"u0g1","cid":"1064841"}'
```

返回 `ok=true` 就说明参数对。返回 `raw` 里是原始报文，照它改。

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
├── 创建桌面图标.ps1    生成桌面「Utalk 刷课」图标（跑一次即可）
├── start.ps1           一键启动：服务 + Edge + 面板
├── server.mjs          后端（登录 + 刷课 + 接口）
├── public/index.html   面板界面
├── cli/                命令行版（无界面环境用）
│   ├── utalk.mjs
│   └── check.mjs
├── scripts/
│   └── check-doc-sync.mjs   文档与接口一致性自检
├── courses.json        你自己加的课程（运行时生成，不入库）
├── DEPLOY.md           部署说明（README 里的指令也可单独看这份）
└── package.json
```

---

## 改代码之后（维护者看）

**每次加/删接口，必须同步三处：**

```
1. README 的「接口一览」表
2. README 顶部的 agent 指令块（第 6/7/8 步）
3. DEPLOY.md 的对应步骤
```

忘改会怎样：agent 拿着旧指令跑，调不到的接口报错，用户看到一堆失败。

**跑一次自检，它会挑出来：**

```powershell
npm run check:docs
# 或
node scripts/check-doc-sync.mjs
```

自检查五项：

| 检查 | 内容 |
|---|---|
| 1 | `server.mjs` 里每个 `/api/*` 路由，README 都要提到 |
| 2 | README 写的接口必须在 `server.mjs` 真实存在（防止写了不存在的） |
| 3 | 麦克风参数 `--use-fake-ui-for-media-stream` 在两个 bat 和两份文档都一致 |
| 4 | agent 提示词里接管 / 麦克风 / 池子 / 打点四个自检步骤两份文档都有 |
| 5 | `600002` 和「没有权限」两个易误判点都写进文档 |

退出码 0 = 一致，1 = 有不一致并列出。**提交前必须跑一次。**

---

## 技术说明

- 后端用 `playwright-core` 驱动本机 Edge，不需要下载额外浏览器
- 通过 CDP（Chrome DevTools Protocol）接管已开的窗口，端口默认 9223
- 刷课逻辑：从页面 redux store 读课程树拿真实路径 → 读 `courseSummary` 拿真实题数 → 直接 POST 提交接口
- 平台服务端不复算分数，客户端给多少存多少
- 安全速率实测 60 秒/页，21 页连发零失败
- 标签页选择用 `WeakMap` 分配稳定 id，不依赖 `ctx.pages()` 的数组顺序
- 登录态靠多信号判断：页面用户名 / `localStorage.jwtToke` / 课程字样，任一命中即算登录
- 麦克风权限通过 CDP `grantPermissions` 直接下发，不弹窗
- 音频引用池递归扫 `localStorage` + `sessionStorage` + redux，只收 `speech-proxy/{uid}/` 或音频后缀的地址
- 不计分页（`purecontent` / `vocabulary`）走独立打点接口，只推进度不交分数
- 失败按四类区分：权限 / 限流 / 结构 / 未知 600002，不再一律等 30 分钟

---

PolyForm Noncommercial License 1.0.0
