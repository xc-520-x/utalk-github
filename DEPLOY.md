# 一键部署

复制下面这段给 AI agent：

```text
把 https://github.com/xc-520-x/utalk-github 部署到本机跑起来。

1. git clone 后进目录，npm install --registry=https://registry.npmmirror.com
2. 双击 启动Edge.bat（开 Edge，调试端口 9223）
3. set CDP_PORT=9223 然后 npm start
4. 浏览器打开 http://127.0.0.1:7788 确认能看到深色面板界面

每步失败就停下来告诉我具体报错，不要自己改代码或跳过验证。
装好后提醒我在 Edge 窗口里用验证码登录 utalk。
```

---

装完后怎么用：

```
① 在弹出的 Edge 窗口里点「验证码登录」，输手机号 → 收短信 → 登录
② 回面板 http://127.0.0.1:7788 点「接管已开的浏览器」
③ 切「开始刷课」，勾课程，点开始
```

日常开机：`启动Edge.bat` → `启动.bat` → 点接管 → 点开始。

---

<details>
<summary>详细版（需要排查时展开）</summary>

```text
【任务】把 https://github.com/xc-520-x/utalk-github 部署到本机并跑通。
目标：http://127.0.0.1:7788 能看到「Utalk 刷课面板」。

【纪律】按顺序做，每步验证。失败就停下告诉我报错，不要猜着绕过。

第 0 步 前置检查
  node -v                     → 要 v18+，没有就告诉我
  where msedge                → 找不到就检查 C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe
  netstat -ano | findstr :7788 → 有输出说明被占，改用 7789
  netstat -ano | findstr :9223 → 有输出说明被占，改用 9224

第 1 步 克隆
  git clone https://github.com/xc-520-x/utalk-github
  cd utalk-github
  验证：dir 能看到 server.mjs、package.json、public

第 2 步 装依赖
  npm install --registry=https://registry.npmmirror.com --no-audit --no-fund
  验证：dir node_modules\playwright-core 和 dir node_modules\express 都存在
  超过 3 分钟或网络错误 → 换官方源重试一次，再失败告诉我

第 3 步 起 Edge
  $UDD="$env:LOCALAPPDATA\utalk-edge-profile"
  if (-not (Test-Path $UDD)) { New-Item -ItemType Directory -Path $UDD -Force | Out-Null }
  Start-Process "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" -ArgumentList "--remote-debugging-port=9223","--user-data-dir=$UDD","https://utalk.unipus.cn/page/homePage.html"
  等 10 秒，验证：curl http://127.0.0.1:9223/json/version
  预期返回 JSON 里有 "Browser":"Edg/..."
  看 User-Agent：含 HeadlessChrome 说明是无头模式，不算成功，重开普通窗口

第 4 步 起面板
  Start-Process cmd.exe -ArgumentList "/c","cd /d `"$PWD`" && set CDP_PORT=9223 && node server.mjs > server.out.log 2> server.err.log" -WindowStyle Hidden
  等 6 秒，验证：
    netstat -ano | findstr :7788         → 有 LISTENING
    curl http://127.0.0.1:7788/api/state → 返回 JSON
    curl -X POST http://127.0.0.1:7788/api/attach → "ok":true 且 "hasUnipus":true
  失败就看 type server.err.log 的内容告诉我

第 5 步 报告
  Node 版本 / Edge 路径 / 使用的端口 / 各步验证结果 / server.out.log 尾部
  然后提醒我：去 Edge 窗口用验证码登录 utalk

第 6 步 登录后（等我确认再执行）
  curl -X POST http://127.0.0.1:7788/api/check
  预期 "loggedIn":true
  确认后问我「现在开始刷课吗」

【失败对照】
  node 找不到            → 让我装 Node 18+
  npm 超时              → 换官方源重试一次
  9223 上不是浏览器      → 换 9224，同步改 CDP_PORT
  User-Agent 有 Headless → 重开普通窗口
  7788 起不来            → 贴 server.err.log
  /api/attach 连不上     → 确认 Edge 还开着

【禁止】
  不改 server.mjs 代码
  不说「应该可以了」
  不跳过验证
  不替我填账号密码
```

</details>

---

## 手动部署（不用 agent）

```powershell
git clone https://github.com/xc-520-x/utalk-github
cd utalk-github
npm install --registry=https://registry.npmmirror.com
.\启动Edge.bat
$env:CDP_PORT="9223"; npm start
start http://127.0.0.1:7788
```
