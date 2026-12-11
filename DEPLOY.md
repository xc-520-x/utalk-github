# 一键部署

## 方式 A：双击安装（不需要 AI）

双击 **`安装.bat`**，它会自己检查环境、装依赖、开浏览器、起面板。

装完浏览器自动打开 http://127.0.0.1:7788

---

## 方式 B：交给 AI agent（豆包 / DSH / Claude Code 等）

复制下面整段：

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
Start-Process $E -ArgumentList "--remote-debugging-port=9223","--user-data-dir=$U","--use-fake-ui-for-media-stream","https://utalk.unipus.cn/page/homePage.html"
Start-Sleep -Seconds 10

--use-fake-ui-for-media-stream 不能省。口语题要录音，少了它会整轮报「没有权限」。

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

【第 6 步：一键就绪（接管 + 麦克风 + 认登录，一次搞定）】
Invoke-RestMethod http://127.0.0.1:7788/api/auto -Method POST

看返回的 ok / attached / loggedIn / steps：
- attached=false 且 hint 说没有浏览器 → 先双击 启动Edge.bat，再调一次 /api/auto
- loggedIn=true → 已经登录，可以直接开跑
- loggedIn=false（needLogin=true）→ 告诉我去面板填手机号+密码点「登录」，
  不要代替我输密码

麦克风由 /api/auto 一并授权。想单独确认：
Invoke-RestMethod http://127.0.0.1:7788/api/mic
预期 state 为 "granted"。不是的话：
Invoke-RestMethod http://127.0.0.1:7788/api/mic/grant -Method POST

【第 7 步：刷课前自检】
登录完成后再做这两项，确认能正常跑再开全量。

A. 音频引用池（口语题靠它拿你自己以前的录音地址）：
Invoke-RestMethod http://127.0.0.1:7788/api/pool
看 count。大于 0 就是有货。等于 0 要告诉用户：
"口语题会以空音频提交，平台不复核就能过，复核就不认；建议先在浏览器里手动做一题留个录音。"
不要因为 count=0 就停下，照常可以跑。

B. 打点接口参数（影响学习目标 / 视频 / 词汇这类不计分页）：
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

然后提醒我：在面板里填 utalk 手机号+密码，点「登录」。

【注意】
- 第 4 步和第 5 步必须用 Start-Process 后台启动，直接跑会阻塞
- 第 4 步的 --use-fake-ui-for-media-stream 不能删，删了口语题全部失败
- 不要修改 server.mjs 的任何代码
- 不要代替我输入账号密码
- 每一步验证不通过就停下，不要说"应该可以了"
- 日志里出现 600002 不要直接判成限流。先看有没有「600002 但题数已读出」，
  有这句说明是接口字段或账号权限问题，把原始返回贴给用户
- 日志里出现「失败：没有权限」先查麦克风（面板「授权麦克风」），不是登录问题
- 我要是说「关掉 / 退出」，调这个（停任务 + 关本工具的 Edge + 服务退出）：
  Invoke-RestMethod http://127.0.0.1:7788/api/shutdown -Method POST
```

---

## 装完怎么用

```
① 双击桌面「Utalk 刷课」图标
   （第一次先跑一次 创建桌面图标.ps1）
② 面板里填手机号 + 密码 → 点「登录」
   勾上「记住密码」，以后就不用再填
③ 登录成功自动开刷
```

**就这三步。** 顶栏只有「暂停 / 继续」和「关闭」，
账号区一个「登录」，刷课页一个「开始刷课」（跑起来变成「停止」）。

所有按钮任何时候都能点。想停就点「暂停」，想退就点「关闭」。

---

## 卡住了看这里

| 现象 | 原因 | 处理 |
|---|---|---|
| `node` 不是命令 | 没装 Node | 装 https://nodejs.org LTS |
| npm install 超时 | 网络 | 去掉 `--registry` 重试，或挂代理 |
| 9223 连不上 | Edge 没起来 | 检查 Edge 路径，或手动双击 `启动Edge.bat` |
| 9223 返回 HeadlessChrome | 无头模式 | 重开普通窗口 |
| 7788 连不上 | 服务崩了 | 看 `server.err.log` |
| `/api/auto` 返回 loggedIn=false | 没登录 | 在面板里填手机号+密码点「登录」 |
| 提示端口被占 | 有别的程序占用 | 换端口：`启动Edge.bat 9224` + `set CDP_PORT=9224` |

---

## 手动部署（最省事的三条命令）

```powershell
git clone https://github.com/xc-520-x/utalk-github
cd utalk-github
npm install --registry=https://registry.npmmirror.com
```

然后双击 `启动Edge.bat`，再双击 `安装.bat`（或 `启动.bat`）。
