# 一键部署提示词

把下面**整段**复制给你的 AI agent（DSH / Claude Code / Cursor / Codex 都行），它会从零装到能跑。

---

```text
【任务】
把 https://github.com/xc-520-x/utalk-github 部署到本机并跑通。
目标：最后在 http://127.0.0.1:7788 能看到「Utalk 刷课面板」界面。

【环境】Windows，需要 Node 18+ 和 Microsoft Edge。
【纪律】按顺序做，每步跑验证命令。验证不通过就停下来告诉我具体报错，不要自己猜着绕过，不要跳过验证。

────────────────────────────
第 0 步：前置检查
────────────────────────────
node -v
  预期：v18.x 或更高
  失败：告诉我装 Node.js，我给你链接，这步不用你处理

where msedge
  或者检查这两个路径哪个存在：
  C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe
  C:\Program Files\Microsoft\Edge\Application\msedge.exe
  预期：能找到一个
  失败：告诉我装 Edge

检查端口占用：
netstat -ano | findstr :7788
netstat -ano | findstr :9223
  预期：两个都没输出
  如果 7788 被占，改用 7789 并在后面所有地方替换
  如果 9223 被占，改用 9224 并在后面所有地方替换

────────────────────────────
第 1 步：克隆
────────────────────────────
git clone https://github.com/xc-520-x/utalk-github
cd utalk-github

验证：
dir
  预期：能看到 server.mjs、package.json、启动.bat、public 目录

────────────────────────────
第 2 步：装依赖
────────────────────────────
npm install --registry=https://registry.npmmirror.com --no-audit --no-fund

验证：
dir node_modules\playwright-core
dir node_modules\express
  预期：两个目录都存在

如果 npm install 超过 3 分钟没完成，或者报网络错误：
  改用官方源重试一次：npm install --no-audit --no-fund
  还失败就告诉我，不要反复重试

────────────────────────────
第 3 步：启动带调试端口的 Edge
────────────────────────────
$EDGE = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
（如果这个路径不存在，用 C:\Program Files\Microsoft\Edge\Application\msedge.exe）

$UDD = "$env:LOCALAPPDATA\utalk-edge-profile"
if (-not (Test-Path $UDD)) { New-Item -ItemType Directory -Path $UDD -Force | Out-Null }

Start-Process -FilePath $EDGE -ArgumentList "--remote-debugging-port=9223","--user-data-dir=$UDD","https://utalk.unipus.cn/page/homePage.html"

等 10 秒，然后验证：
curl http://127.0.0.1:9223/json/version

预期：返回 JSON，里面有 "Browser": "Edg/..." 这样的字段

关键检查：看返回里的 "User-Agent"
  如果包含 "HeadlessChrome" → 是无头模式，不算成功，告诉我
  如果没有 "Headless" → 成功

────────────────────────────
第 4 步：启动面板
────────────────────────────
用新开一个后台进程的方式启动，不要阻塞当前会话：
Start-Process -FilePath "cmd.exe" -ArgumentList "/c","cd /d `"$PWD`" && set CDP_PORT=9223 && node server.mjs > server.out.log 2> server.err.log" -WindowStyle Hidden

等 6 秒，然后验证：
netstat -ano | findstr :7788
  预期：有一行 LISTENING

curl http://127.0.0.1:7788/api/state
  预期：返回 JSON，包含 "running":false 和 "profile"

curl -X POST http://127.0.0.1:7788/api/attach
  预期：返回 "ok":true 和 "hasUnipus":true

如果 /api/attach 返回 ok:false，把 error 字段原样告诉我

看启动日志：
type server.out.log
  预期：能看到「Utalk 口语刷课 · 图形界面版」和端口提示
  如果 server.err.log 有内容，也贴给我看

────────────────────────────
第 5 步：报告结果
────────────────────────────
按这个格式告诉我：

  环境
    Node 版本：
    Edge 路径：
    使用端口：面板____ / Edge____

  部署结果
    依赖安装：成功/失败
    Edge 调试端口：通/不通
    面板服务：运行中 PID____
    /api/attach：ok 或 具体错误

  需要我做的一件事
    在弹出的 Edge 窗口里用「验证码登录」登进 utalk
    （手机号 + 短信验证码，不需要密码）

  日志路径
    server.out.log
    server.err.log

────────────────────────────
第 6 步：登录完成后（等我告诉你登好了再执行）
────────────────────────────
curl -X POST http://127.0.0.1:7788/api/check
  预期：返回 "loggedIn":true 和 "name":"你的名字"

如果 loggedIn 是 false，把返回的 url 和 hint 字段告诉我

确认登录成功后，问我一句「现在开始刷课吗」。
我确认了，你再告诉我点哪个按钮，或者用这个接口：
curl -X POST http://127.0.0.1:7788/api/run -H "Content-Type: application/json" -d "{\"courses\":[\"286\"],\"gap\":60000,\"maxMin\":240,\"rate\":0.95}"
  注意：gap 不能低于 60000，这是安全速率

────────────────────────────
【失败对照表】遇到这些直接按右列处理
────────────────────────────
node 找不到               → 告诉我装 Node 18+
npm install 超时          → 换官方源重试一次，再失败告诉我
9223 上不是浏览器         → 端口被占，换 9224，同步改 CDP_PORT
User-Agent 有 Headless    → 重开普通窗口，别用无头
playwright-core 缺失      → 重跑 npm install，检查 node_modules
7788 起不来               → 看 server.err.log 内容贴给我
/api/attach 连不上        → 确认 Edge 还开着，端口一致

【不要做的事】
- 不要自己改 server.mjs 的代码
- 不要在没验证的情况下说"应该可以了"
- 不要跳过任何一步验证
- 不要替我在浏览器里填账号密码
```

---

## 部署完之后怎么用

告诉用户这三步：

### 1. 登录

在弹出的 Edge 窗口里：

```
点「验证码登录」→ 输手机号 → 点获取验证码 → 填短信码 → 登录
```

### 2. 接管

浏览器打开 **http://127.0.0.1:7788**，点「**接管已开的浏览器**」。

面板会显示「已登录：你的名字」。

### 3. 开始

切到「**开始刷课**」页：

```
勾选 286 校园情景口语
点「开始刷课」
```

下面「实时输出」会滚动显示每页结果：

```
[18:30:05] === 286 校园情景口语 ===
[18:30:20]   节点数 282
[18:30:45] 总节点 282（其中 102 个不计分页）
[18:30:45] 待做 148 页
[18:30:46] 音频引用池 122 条
[18:31:56]   [1/148] u0g18 roleplay_old 1题 成功
```

---

## 日常使用（部署完之后每次开机）

```
① 双击 启动Edge.bat      （开浏览器）
② 双击 启动.bat          （开面板）
③ 等浏览器里 utalk 页面加载出来
④ 面板点「接管已开的浏览器」
⑤ 点「开始刷课」
```

**登录一次能管很久**，Edge 的 profile 目录会记住会话。

---

## 手动部署（不想用 agent 的话）

```powershell
# 1. 克隆
git clone https://github.com/xc-520-x/utalk-github
cd utalk-github

# 2. 装依赖
npm install --registry=https://registry.npmmirror.com

# 3. 开浏览器（另开一个窗口跑）
.\启动Edge.bat

# 4. 开面板（当前窗口跑，别关）
$env:CDP_PORT="9223"
npm start

# 5. 浏览器访问
start http://127.0.0.1:7788
```
