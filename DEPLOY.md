# 部署提示词

把下面整段复制给你的 AI agent（DSH / Claude Code / Cursor / Codex 都行），它会自己装好并跑起来。

---

```text
帮我把这个项目部署到本机并跑起来：
https://github.com/xc-520-x/utalk-github

按顺序做，每步失败就停下来告诉我具体报错，不要自己绕过：

1. 检查环境
   - node -v（要 18 以上）
   - 找到 Microsoft Edge 的安装路径
   没有 Node 就告诉我，别自己装。

2. 克隆并安装
   git clone https://github.com/xc-520-x/utalk-github
   cd utalk-github
   npm install --registry=https://registry.npmmirror.com
   如果 npm install 卡住超过 3 分钟，换回官方源重试一次，还不行就告诉我。

3. 启动浏览器（带调试端口）
   运行 启动Edge.bat，或者直接执行：
   msedge.exe --remote-debugging-port=9223 --user-data-dir="%LOCALAPPDATA%\utalk-edge-profile" "https://utalk.unipus.cn/page/homePage.html"
   等 10 秒，然后验证：
   curl http://127.0.0.1:9223/json/version
   返回 JSON 里有 "Browser": "Edg/..." 就算成功。
   如果 User-Agent 里有 HeadlessChrome，说明是无头模式，不算成功，要重开普通窗口。

4. 启动面板
   set CDP_PORT=9223
   npm start
   然后在浏览器打开 http://127.0.0.1:7788
   看到「Utalk 刷课面板」深色界面就算成功。

5. 把结果告诉我
   - Node 版本
   - Edge 路径
   - 9223 端口是否通
   - 面板地址
   - 哪一步需要我手动操作

需要我手动做的事只有一个：在那个 Edge 窗口里登录 utalk（用手机验证码登录）。
登录完之后你点面板上的「接管已开的浏览器」，确认显示「已登录：XXX」。

登录成功后再问我一句「现在开始刷课吗」，我确认了你再点「开始刷课」。
```

---

## 部署完之后

告诉用户走这三步：

| 步骤 | 做什么 |
|---|---|
| 1 | 在弹出的 Edge 窗口里用**验证码登录** utalk |
| 2 | 回面板 http://127.0.0.1:7788 点「接管已开的浏览器」 |
| 3 | 切「开始刷课」，勾课程，点开始 |

## 如果 agent 报错

| 报错 | 让它怎么做 |
|---|---|
| `node: command not found` | 让用户装 Node.js 18+ |
| `npm install` 超时 | 换官方源重试，或让用户挂代理 |
| `9223 上不是浏览器` | 端口被占，让用户换 9224 |
| `HeadlessChrome` | 让 agent 重开普通窗口，别用 headless |
| `playwright-core` 找不到 | 检查 node_modules 是否装成功 |
| 面板打不开 | 检查 7788 端口是否被占 |
