#!/usr/bin/env node
/**
 * 文档同步自检
 * 改完代码跑一次：node scripts/check-doc-sync.mjs
 *
 * 查这几件事：
 *  1. server.mjs 里每个 /api/* 路由，README 里都要提到
 *  2. README 提示词里写的 /api/* 路由，server.mjs 里必须真实存在（防止文档写了不存在的接口）
 *  3. 两个 bat 和两份文档里的启动命令都要带麦克风参数
 *  4. README / DEPLOY 的 agent 指令块都要含关键验证步骤
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

let server, readme, deploy, bat1, bat2;
try {
  server = read("server.mjs");
  readme = read("README.md");
  deploy = read("DEPLOY.md");
  bat1 = read("启动Edge.bat");
  bat2 = read("安装.bat");
} catch (e) {
  console.error("读取文件失败：" + e.message);
  process.exit(1);
}

let fail = 0;
const ok = (name, detail = "") => console.log(`  [OK]   ${name}${detail ? "  " + detail : ""}`);
const bad = (name, detail = "") => {
  fail++;
  console.log(`  [FAIL] ${name}${detail ? "  " + detail : ""}`);
};

/* ---------- 1. 抽出 server.mjs 的路由 ---------- */
const routes = [];
const reRoute = /app\.(get|post|put|delete)\(\s*["'](\/api\/[^"']+)["']/g;
let m;
while ((m = reRoute.exec(server))) {
  routes.push({ method: m[1].toUpperCase(), path: m[2] });
}
const uniqRoutes = [...new Map(routes.map((r) => [r.method + " " + r.path, r])).values()];

console.log(`server.mjs 路由：${uniqRoutes.length} 个`);
uniqRoutes.forEach((r) => console.log(`  ${r.method.padEnd(5)} ${r.path}`));
console.log("");

/* ---------- 2. 每条路由都要在 README 出现 ---------- */
console.log("检查 1：路由是否都写进 README");
const missingInReadme = uniqRoutes.filter((r) => !readme.includes(r.path));
if (!missingInReadme.length) {
  ok("README 覆盖全部路由", `${uniqRoutes.length}/${uniqRoutes.length}`);
} else {
  bad("README 漏了接口", missingInReadme.map((r) => r.method + " " + r.path).join(", "));
}

/* ---------- 3. README 里写的接口必须真实存在 ---------- */
console.log("");
console.log("检查 2：README 写的接口是否都存在");
const docPaths = new Set();
const reDoc = /\/api\/[a-zA-Z0-9_\-\/]+/g;
let d;
while ((d = reDoc.exec(readme))) docPaths.add(d[0].replace(/\/$/, ""));

const ghost = [...docPaths].filter((p) => {
  // 平台自己的接口（ucontent 域的 /api/mobile、/api/stu、/course/api）不算我们的路由
  if (/^\/api\/(mobile|stu)\b/.test(p)) return false;
  if (/^\/course\/api\b/.test(p)) return false;

  if (routes.some((r) => r.path === p)) return false;
  // 前缀匹配也算（文档里可能写 /api/mic 指代 /api/mic/grant）
  if (routes.some((r) => r.path.startsWith(p) || p.startsWith(r.path))) return false;
  return true;
});

if (!ghost.length) {
  ok("没有幽灵接口", `README 里出现 ${docPaths.size} 个 /api 路径`);
} else {
  bad("README 写了不存在的接口", ghost.join(", "));
}

/* ---------- 4. 麦克风参数一致性 ---------- */
console.log("");
console.log("检查 3：麦克风参数是否三处一致");
const FLAG = "--use-fake-ui-for-media-stream";
const flagChecks = [
  ["启动Edge.bat", bat1.includes(FLAG)],
  ["安装.bat", bat2.includes(FLAG)],
  ["README", readme.includes(FLAG)],
  ["DEPLOY.md", deploy.includes(FLAG)],
];
flagChecks.forEach(([name, has]) => (has ? ok(name + " 带参数") : bad(name + " 缺参数" + FLAG)));

/* ---------- 5. 提示词关键步骤 ---------- */
console.log("");
console.log("检查 4：agent 提示词关键步骤");
const promptMust = [
  ["一键就绪", "/api/auto"],
  ["麦克风检查", "/api/mic"],
  ["麦克风授权", "/api/mic/grant"],
  ["音频池自检", "/api/pool"],
  ["打点自检", "/api/mark-test"],
  ["关闭", "/api/shutdown"],
];
promptMust.forEach(([label, route]) => {
  const inReadme = readme.includes(route);
  const inDeploy = deploy.includes(route);
  if (inReadme && inDeploy) ok(`${label}（${route}）两份都有`);
  else bad(`${label}（${route}）`, `README=${inReadme} DEPLOY=${inDeploy}`);
});

/* ---------- 6. 600002 说明 ---------- */
console.log("");
console.log("检查 5：易误判点是否写进文档");
const pitfalls = [
  ["600002 不是必然限流", "600002"],
  ["没有权限 = 麦克风", "没有权限"],
];
pitfalls.forEach(([label, key]) => {
  const r = readme.includes(key);
  const p = deploy.includes(key);
  if (r && p) ok(label);
  else bad(label, `README=${r} DEPLOY=${p}`);
});

/* ---------- 汇总 ---------- */
console.log("");
if (fail === 0) {
  console.log("全部通过。文档和代码一致。");
  process.exit(0);
} else {
  console.log(`有 ${fail} 项不一致。改完这些再提交。`);
  process.exit(1);
}
