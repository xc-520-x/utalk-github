#!/usr/bin/env node
/**
 * Utalk 口语刷课 · 图形界面版
 * ------------------------------------------------------------------
 * 启动后浏览器打开 http://127.0.0.1:7788
 * 填账号密码 → 点登录 → 在弹出的 Edge 窗口拖一次滑块 → 点开始
 */

import express from "express";
import { chromium } from "playwright-core";
import { WebSocketServer } from "ws";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
import { execFile } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 7788);
const PROFILE = path.join(__dirname, ".profile");
const CID = "1064841";
const LOG_DIR = path.join(__dirname, "logs");

fs.mkdirSync(LOG_DIR, { recursive: true });

const COURSES = {
  "286": { id: "course-v1:unipus+kdxyspeaking+2017_05", entry: "u0/u0g1/u0g514/u0g515", nodes: 282, name: "校园情景口语", cid: CID, curriculaId: "361019" },
  "309": { id: "course-v1:Unipus+sxcet4speaking+2017_09", entry: "u1/u1g1/u1g8", nodes: 55, name: "四级口语开口说", cid: CID, curriculaId: "361019" },
};
const TEXT_BASE = ["purecontent", "vocabulary"];

/* ============================================================
 * 课程解析 —— 不再限定 286/309
 * 任何 Utalk 课时链接里都带着 cid + course-v1 + 入口节点，
 * 解析出来就能刷，课程树本身是从页面 redux 里现取的
 * ========================================================== */
const PLAYERS = ["_utalk_default", "_utalk2_default", "_pc_default"];

function parseCourseUrl(raw) {
  let u = String(raw || "").trim();
  if (!u) return null;
  try { u = decodeURIComponent(u); } catch (e) {}

  const cid = (u.match(/[?&]cid=(\d+)/) || [])[1] || "";
  const m = u.match(/(course-v1:[^\/\s]+)\/courseware\/(.+?)\/p_[0-9]+/);
  const courseId = m ? m[1] : "";
  const entry = m ? m[2].replace(/\/+$/, "") : "";
  if (!cid || !courseId) return null;

  let player = "_utalk_default";
  for (const p of PLAYERS) {
    if (u.includes(p)) { player = p; break; }
  }

  const parts = courseId.split("+");
  const slug = (parts[1] || parts[0].split(":").pop() || "course").replace(/[^A-Za-z0-9_\-]/g, "");
  return { cid, courseId, entry, player, slug };
}

function courseKey(cid, slug) {
  const base = (slug || "course").replace(/[^A-Za-z0-9_\-]/g, "").slice(0, 18) || "course";
  return "c" + cid + "_" + base;
}

/* 自定义课程落盘，重启不用重加 */
const COURSES_FILE = path.join(__dirname, "courses.json");

function saveCourses() {
  try {
    const custom = {};
    for (const [k, v] of Object.entries(COURSES)) if (v.custom) custom[k] = v;
    fs.writeFileSync(COURSES_FILE, JSON.stringify(custom, null, 2), "utf8");
  } catch (e) {
    say("自定义课程保存失败：" + String(e && e.message).slice(0, 80), "warn");
  }
}

function loadCourses() {
  try {
    if (!fs.existsSync(COURSES_FILE)) return;
    const saved = JSON.parse(fs.readFileSync(COURSES_FILE, "utf8"));
    for (const [k, v] of Object.entries(saved || {})) {
      if (v && v.id && v.entry) COURSES[k] = { ...v, custom: true };
    }
  } catch (e) {
    say("自定义课程读取失败，忽略：" + String(e && e.message).slice(0, 80), "warn");
  }
}

/* ============================================================
 * 日志与广播
 * ========================================================== */
let clients = new Set();
function broadcast(obj) {
  const s = JSON.stringify(obj);
  for (const c of clients) { try { c.send(s); } catch (e) {} }
}
function say(text, kind) {
  console.log(text);
  broadcast({ type: "log", text: String(text), kind: kind || "" });
}

/* ============================================================
 * 全局状态
 * ========================================================== */
let ctx = null;
let page = null;
let attached = false;      // true = 接管了用户已有的浏览器
let running = false;
let stopFlag = false;
let loginAbort = false;    // true = 用户点了「暂停」，中断登录等待
let paused = false;        // true = 当前处于暂停态
let profile = { name: "", ok: false };
let courseState = { "286": null, "309": null };
let micBlocked = false;      // true = 本轮遇到过麦克风权限失败

/* ============================================================
 * 浏览器
 * ========================================================== */
/* ============================================================
 * 浏览器 —— 优先接管已开的 Edge（CDP），没有再自己启动
 * ========================================================== */
const CDP_PORT = Number(process.env.CDP_PORT || 9222);
const CDP_URL = `http://127.0.0.1:${CDP_PORT}`;

async function tryAttach() {
  let b = null;
  try {
    b = await chromium.connectOverCDP(CDP_URL, { timeout: 4000 });
  } catch (e) {
    return { ok: false, reason: "connect-failed", error: String(e.message || e).slice(0, 120) };
  }

  try {
    // 1) 确认是不是浏览器（有些工具占着 9222 但不是 Chromium）
    let ver = "";
    let ua = "";
    try {
      const r = await fetch(`${CDP_URL}/json/version`, { signal: AbortSignal.timeout(3000) });
      const j = await r.json();
      ver = j.Browser || "";
      ua = j["User-Agent"] || "";
    } catch (e) {
      try { await b.close(); } catch (e2) {}
      return { ok: false, reason: "not-browser" };
    }

    // 无头浏览器不是用户真正在用的窗口，接管没意义
    if (/HeadlessChrome/i.test(ua)) {
      try { await b.close(); } catch (e) {}
      return { ok: false, reason: "headless", version: ver };
    }

    // 2) 拿页面
    const contexts = b.contexts();
    if (!contexts.length) {
      try { await b.close(); } catch (e) {}
      return { ok: false, reason: "no-context" };
    }
    const ctx0 = contexts[0];
    const pages = ctx0.pages();
    const urls = pages.map((p) => { try { return p.url(); } catch (e) { return ""; } });
    const hasUnipus = urls.some((u) => /unipus\.cn/.test(u));

    return {
      ok: true,
      browser: b,
      context: ctx0,
      version: ver,
      urls,
      hasUnipus,
      pageCount: pages.length,
    };
  } catch (e) {
    try { await b.close(); } catch (e2) {}
    return { ok: false, reason: "error", error: String(e.message || e).slice(0, 120) };
  }
}

/** 供 ensureBrowser 用的简化版：只返回能用的 context */
async function attachUsable() {
  const r = await tryAttach();
  if (!r.ok) return null;
  // 浏览器名必须是 Edge 或 Chrome，否则说明连错了东西
  if (r.version && !/Edg|Chrome|Chromium/i.test(r.version)) {
    try { await r.browser.close(); } catch (e) {}
    return null;
  }
  return r;
}

/* ============================================================
 * 标签页选择
 * 登录经常发生在新开的标签页里，只认「第一个 unipus 页面」
 * 会一直选中旧的登录页 / 选学校页，导致识别不到登录态
 * ========================================================== */

const PROBE_EMPTY = { name: "", jwtLen: 0, hasLoginForm: false, hasSchool: false, hasCourse: false, bodyLen: 0 };

/* 给每个 Page 分配一个稳定 id。
   ctx.pages() 的数组顺序不保证稳定，用下标选页会选错。 */
const pageIds = new WeakMap();
let pageSeq = 0;
function pid(p) {
  if (!pageIds.has(p)) pageIds.set(p, ++pageSeq);
  return pageIds.get(p);
}

/** 读单个页面的登录线索；页面正在跳转就返回空，不抛错 */
async function probePage(p) {
  try {
    if (!p || p.isClosed()) return { ...PROBE_EMPTY };
    await p.waitForLoadState("domcontentloaded", { timeout: 3000 }).catch(() => {});
    return await p.evaluate(() => {
      const t = (document.body.innerText || "").replace(/\s+/g, " ");
      return {
        name: (t.match(/欢迎，(\S+)/) || [])[1] || "",
        jwtLen: (localStorage.jwtToke || "").length,
        hasLoginForm: !!document.querySelector('input[name="username"]'),
        hasSchool: /选择学校|学校暂未支持/.test(t),
        hasCourse: /我的课程|课程列表|单元|课时|学习进度/.test(t),
        bodyLen: t.length,
      };
    });
  } catch (e) {
    return { ...PROBE_EMPTY };
  }
}

/** 给一个标签页打「已是登录态」的分，分数越高越可能是用户在用的那个 */
function scorePage(url, probe) {
  const u = String(url || "");
  const x = probe || PROBE_EMPTY;
  let s = 10;                                        // 是 unipus 域，基础分
  if (/\/page\/homePage\.html/.test(u)) s -= 6;      // 门户页，最容易被丢回登录
  if (/sso|login|logout=true/i.test(u)) s -= 12;     // 明确是登录/登出
  if (/ucontent\.unipus\.cn/.test(u)) s += 6;        // 课程内容站
  if (x.jwtLen > 0) s += 30;                         // 有会话令牌，最强信号
  if (x.hasCourse) s += 8;                           // 页面出现课程字样
  if (x.hasLoginForm) s -= 20;                       // 还停在登录表单
  if (x.hasSchool) s -= 10;                          // 卡在学校验证
  return s;
}

/** 列出所有 utalk 标签页，带索引、标题、登录线索和分数 */
async function listPages() {
  if (!ctx) return [];
  let all = [];
  try { all = ctx.pages(); } catch (e) { return []; }

  const out = [];
  for (let i = 0; i < all.length; i++) {
    const p = all[i];
    let url = "";
    try { url = p.url(); } catch (e) { continue; }
    if (!/unipus\.cn/.test(url)) continue;

    let title = "";
    try { title = await p.title(); } catch (e) {}
    const probe = await probePage(p);
    out.push({ id: pid(p), index: i, url, title, ...probe, score: scorePage(url, probe) });
  }
  return out;
}

/** 从所有标签页里挑最像「已登录」的那一个，并设为当前页 */
async function pickBestPage() {
  const list = await listPages();
  if (!list.length) return null;
  list.sort((a, b) => b.score - a.score);
  const best = list[0];
  let all = [];
  try { all = ctx.pages(); } catch (e) { return null; }
  const target = all.find((p) => pid(p) === best.id);
  if (!target) return null;
  page = target;
  return best;
}

/** 按稳定 id 找页面 */
function pageById(id) {
  let all = [];
  try { all = ctx ? ctx.pages() : []; } catch (e) { return null; }
  return all.find((p) => pid(p) === Number(id)) || null;
}

/** 接管还活着吗；浏览器被关掉就顺手清状态 */
function ctxAlive() {
  if (!ctx) return false;
  try {
    ctx.pages();
    return true;
  } catch (e) {
    ctx = null;
    page = null;
    attached = false;
    return false;
  }
}

const NO_BROWSER = "浏览器已关闭或还没接管。先双击「启动Edge.bat」，再点「接管已开的浏览器」。";

/* ============================================================
 * 麦克风权限
 * 口语题（shortAnswer / roleplay / sentence record）要录音，
 * 没有麦克风权限就会报「没有权限」，整轮全废
 * ========================================================== */
const MIC_ORIGINS = [
  "https://ucontent.unipus.cn",
  "https://utalk.unipus.cn",
  "https://www.unipus.cn",
  "https://unipus.cn",
];

/** 给这些站点直接授权麦克风，不等用户点弹窗 */
async function grantMic() {
  if (!ctx) return { ok: false, error: "还没接管浏览器" };
  const results = {};
  let anyOk = false;
  for (const origin of MIC_ORIGINS) {
    try {
      await ctx.grantPermissions(["microphone"], { origin });
      results[origin] = "granted";
      anyOk = true;
    } catch (e) {
      results[origin] = String((e && e.message) || e).slice(0, 90);
    }
  }
  return { ok: anyOk, results };
}

/** 读当前页面的麦克风权限状态 */
async function micState() {
  if (!pageAlive()) return { ok: false, state: "nopage", error: "没有可用的页面" };
  try {
    return await page.evaluate(async () => {
      const out = { state: "unknown", origin: location.origin, href: location.href.slice(0, 80) };
      try {
        const st = await navigator.permissions.query({ name: "microphone" });
        out.state = st.state; // granted / denied / prompt
      } catch (e) {
        out.state = "unsupported";
      }
      return out;
    });
  } catch (e) {
    return { ok: false, state: "error", error: String((e && e.message) || e).slice(0, 80) };
  }
}

async function ensureBrowser() {
  if (ctx) {
    try { await ctx.pages(); return ctx; } catch (e) { ctx = null; page = null; }
  }

  // 1) 先试接管已开的浏览器
  const att = await attachUsable();
  if (att) {
    ctx = att.context;
    attached = true;
    page = ctx.pages()[0] || (await ctx.newPage());
    const best = await pickBestPage();
    if (best) say(`选中标签页：${best.title || best.url.slice(0, 60)}`, "ok");
    say(`已接管你打开的浏览器（${att.version || "CDP"}）`, "ok");
    broadcast({ type: "attached", port: CDP_PORT, browser: att.version || "" });
    return ctx;
  }

  // 2) 没有就自己启动
  attached = false;
  say("没有检测到已开的 Edge，正在启动新窗口…");
  ctx = await chromium.launchPersistentContext(PROFILE, {
    channel: "msedge",
    headless: false,
    viewport: { width: 1280, height: 820 },
    permissions: ["microphone"],
    args: [
      "--disable-blink-features=AutomationControlled",
      "--start-maximized",
      // 口语题要录音：自动同意麦克风授权弹窗，否则整轮报「没有权限」
      "--use-fake-ui-for-media-stream",
    ],
  });
  page = ctx.pages()[0] || (await ctx.newPage());
  await grantMic().catch(() => {});
  say("浏览器已启动", "ok");
  return ctx;
}

async function readName() {
  if (!page) return "";

  // 1) 先看当前页
  const cur = await probePage(page);
  if (cur.name) return cur.name;
  if (cur.jwtLen > 0 && !cur.hasLoginForm) return "已登录";

  // 2) 当前页没线索 → 扫其它标签页（用户可能在新标签页里登录成功）
  let all = [];
  try { all = ctx ? ctx.pages() : []; } catch (e) { all = []; }
  for (const p of all) {
    if (p === page) continue;
    let u = "";
    try { u = p.url(); } catch (e) { continue; }
    if (!/unipus\.cn/.test(u)) continue;

    const r = await probePage(p);
    if (r.name) { page = p; return r.name; }
    if (r.jwtLen > 0 && !r.hasLoginForm) { page = p; return "已登录"; }
  }
  return "";
}

/* ============================================================
 * 页面存活保护 —— 用户手动关掉 Edge 窗口后 page 会失效
 * ========================================================== */
function pageAlive() {
  try { return !!page && !page.isClosed(); } catch (e) { return false; }
}

async function revivePage() {
  say("检测到浏览器窗口已关闭，正在重新打开…", "warn");
  try { await ctx?.close(); } catch (e) {}
  ctx = null;
  page = null;
  await ensureBrowser();
  return page;
}

/** 安全等待：page 挂了就重建，不抛异常 */
async function sleep(ms) {
  if (!pageAlive()) await revivePage();
  try { await page.waitForTimeout(ms); } catch (e) { await revivePage(); }
}

/** 安全导航 */
async function go(url) {
  if (!pageAlive()) await revivePage();
  try { await page.goto(url, { waitUntil: "commit" }); return true; }
  catch (e) {
    await revivePage();
    try { await page.goto(url, { waitUntil: "commit" }); return true; } catch (e2) { return false; }
  }
}

/** 安全求值 */
async function evalPage(fn, arg) {
  if (!pageAlive()) await revivePage();
  try { return await page.evaluate(fn, arg); }
  catch (e) { await revivePage(); try { return await page.evaluate(fn, arg); } catch (e2) { return null; } }
}

/** 检查登录页是否出现错误提示 */
async function loginError() {
  return await evalPage(() => {
    const t = (document.body.innerText || "").replace(/\s+/g, "");
    if (/密码错误|账号或密码|用户名或密码错误|账号不存在/.test(t)) return "账号或密码错误";
    if (/验证码错误|滑块验证失败|请完成验证/.test(t)) return "验证码 / 滑块未通过";
    if (/账号已锁定|账号被锁/.test(t)) return "账号被锁定";
    if (/网络异常|服务器繁忙/.test(t)) return "平台服务器异常";
    return "";
  }).catch(() => "") || "";
}

/* ============================================================
 * 登录
 * ========================================================== */
async function doLogin(user, pass) {
  await ensureBrowser();

  await go("https://utalk.unipus.cn/page/homePage.html");
  await sleep(6000);

  let n = await readName();
  if (n) {
    profile = { name: n, ok: true };
    broadcast({ type: "login-ok", name: n });
    return { ok: true, name: n, needManual: false };
  }

  // 没登录 → 跳 SSO
  let cur = await evalPage(() => location.href).catch(() => "") || "";
  if (!String(cur).includes("sso")) {
    // 不自己拼 SSO URL —— service 参数必须由平台生成，否则 ticket 校验失败
    await go("https://ucontent.unipus.cn/");
    await sleep(7000);
    const nowUrl2 = await evalPage(() => location.href).catch(() => "") || "";
    if (!String(nowUrl2).includes("sso")) {
      await go("https://utalk.unipus.cn/page/homePage.html");
      await sleep(7000);
    }
    await sleep(5000);
  }

  const filled = await evalPage(([u, p]) => {
    const set = (el, v) => {
      const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      d.set.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const un = document.querySelector('input[name="username"]');
    const pw = document.querySelector('input[name="password"]');
    if (!un || !pw) return "no-form";
    set(un, u); set(pw, p);
    [...document.querySelectorAll('input[type="checkbox"]')]
      .filter((c) => c.offsetParent !== null)
      .forEach((c) => { if (!c.checked) c.click(); });
    return "filled";
  }, [user, pass]);

  if (filled !== "filled") {
    return { ok: false, error: "找不到登录表单，请在弹出的浏览器窗口里手动登录", needManual: true };
  }

  await sleep(600);
  await evalPage(() => {
    const b = document.querySelector("button.btn-login") ||
      [...document.querySelectorAll("button")].find((x) => (x.innerText || "").trim() === "登录");
    if (b) b.click();
  });

  broadcast({
    type: "manual",
    hint: "账号密码已填好。请在弹出的 Edge 窗口里拖动滑块完成验证，完成后这里会自动继续。",
  });

  // 轮询 3 分钟，同时检测错误提示
  const t0 = Date.now();
  while (Date.now() - t0 < 180000) {
    await sleep(1500);

    n = await readName();
    if (n) {
      profile = { name: n, ok: true };
      broadcast({ type: "login-ok", name: n });
      return { ok: true, name: n, needManual: true };
    }

    // 密码错 / 验证码错 → 立即返回，不要傻等 3 分钟
    const err = await loginError();
    if (err) {
      broadcast({ type: "login-fail", error: err });
      return { ok: false, error: err + "（改好之后可以再点一次登录）", needManual: false, retryable: true };
    }

    broadcast({ type: "manual-wait", sec: Math.round((180000 - (Date.now() - t0)) / 1000) });
  }

  return { ok: false, error: "等待超时（3 分钟）。请检查 Edge 窗口里是否还有未完成的验证。", needManual: true, retryable: true };
}

/* ============================================================
 * 课程核心
 * ========================================================== */
async function loadTree(co) {
  const cid = co.cid || CID;
  const player = co.player || "_utalk_default";
  for (let a = 0; a < 3; a++) {
    await page
      .goto(`https://ucontent.unipus.cn/${player}/pc.html?cid=${cid}#/${co.id}/courseware/${co.entry}/p_1`, { waitUntil: "commit" })
      .catch(() => {});
    await sleep(15000);
    if (pageAlive()) { try { await page.reload({ waitUntil: "commit" }); } catch (e) { await revivePage(); } }
    await sleep(14000);

    let tree = [];
    for (let i = 0; i < 8; i++) {
      tree = await evalPage(() => {
        const s = window.withReduxStore((st) => (st.getState ? st.getState() : st))();
        const units = (s.courseStructure && s.courseStructure.data && s.courseStructure.data.units) || [];
        const out = [];
        const walk = (n, p) => {
          if (!n || !n.url) return;
          const q = p ? p + "/" + n.url : n.url;
          if (n.tab_type || n.role === "group") out.push({ leaf: n.url, path: q, base: n.base || "" });
          (n.children || []).forEach((c) => walk(c, q));
        };
        units.forEach((u) => walk(u, ""));
        return out;
      }).catch(() => []);
      if (tree.length > 5) break;
      await sleep(3000);
    }

    // 自定义课程第一次没有节点数基准：取到像样的树就用，并把数量记下来
    const okSize = co.nodes ? Math.abs(tree.length - co.nodes) < co.nodes * 0.3 : tree.length > 5;
    if (!co.nodes && okSize) co.nodes = tree.length;
    say(`  节点数 ${tree.length}${okSize ? "" : "（异常，重试）"}`);
    if (okSize) return tree;
  }
  return [];
}

async function scanState(leaves, courseId) {
  const info = {};
  for (let i = 0; i < leaves.length; i += 25) {
    const chunk = leaves.slice(i, i + 25);
    await evalPage(`window.__C=${JSON.stringify(chunk)};window.__CO=${JSON.stringify(courseId)};`).catch(() => {});
    const r = await evalPage(async () => {
      const tok = localStorage.jwtToke || "";
      const csrf = (/csrftoken=([\w\d%]+)/.exec(document.cookie) || [])[1] || "";
      const H = {
        "X-ANNOTATOR-AUTH-TOKEN": tok, "X-CSRFTOKEN": csrf,
        "Content-Type": "application/json",
        "uni-client-ver": "fcc3421e", "uni-ucontent-ver": "fcc3421e",
      };
      const out = [];
      for (const leaf of window.__C) {
        try {
          const x = await fetch(`https://ucontent.unipus.cn/api/mobile/user_module/${window.__CO}/${leaf}/progress/v2/`, { credentials: "include", headers: H });
          const j = await x.json();
          const s = (j.data && j.data.state) || {};
          out.push({ leaf, st: s.state, pct: s.score_pct });
        } catch (e) { out.push({ leaf, st: -1 }); }
      }
      return out;
    }).catch(() => []);
    r.forEach((x) => { info[x.leaf] = x; });
  }
  return info;
}

async function loadPool() {
  // evalPage 页面读取失败会返回 null，这里必须兜成空数组
  const r = await evalPage(() => {
    const list = [];
    const seen = new Set();

    // 只认真的录音地址：speech-proxy/{uid}/ 或音频文件后缀
    const isRec = (u) =>
      typeof u === "string" &&
      /^https?:\/\//.test(u) &&
      (/speech-proxy\/\d+\//.test(u) || /\.(mp3|wav|m4a|ogg|webm)(\?|$)/i.test(u));

    const push = (rec) => {
      const u = rec && rec.recordUrl;
      if (!isRec(u) || seen.has(u)) return;
      seen.add(u);
      list.push(rec);
    };

    // 递归扫，不限 p_1 这一种结构
    const walk = (node, depth) => {
      if (!node || depth > 6) return;
      if (Array.isArray(node)) {
        for (const n of node) walk(n, depth + 1);
        return;
      }
      if (typeof node !== "object") return;
      if (typeof node.recordUrl === "string") push(node);
      for (const k of Object.keys(node)) {
        const v = node[k];
        if (v && typeof v === "object") walk(v, depth + 1);
      }
    };

    // 1) localStorage + sessionStorage 全量
    for (const store of [localStorage, sessionStorage]) {
      try {
        for (let i = 0; i < store.length; i++) {
          const raw = store.getItem(store.key(i));
          if (!raw || raw.length > 2000000) continue;
          if (raw.indexOf("recordUrl") < 0 && raw.indexOf("speech-proxy") < 0) continue;
          try { walk(JSON.parse(raw), 0); } catch (e) {}
        }
      } catch (e) {}
    }

    // 2) redux store（有的课程数据只活在内存里）
    try {
      const s = window.withReduxStore((st) => (st.getState ? st.getState() : st))();
      walk(s.courseSummary || {}, 0);
      walk(s.courseStructure || {}, 0);
    } catch (e) {}

    return list;
  });

  return Array.isArray(r) ? r : [];
}

async function submitOne(courseId, leaf, nq, rec, rate) {
  await evalPage(`window.__J=${JSON.stringify({ course: courseId, leaf, url: rec.recordUrl || "", sd: rec.scoreDetails || [], type: rec.type || 3, nq, rate, ver: String(Date.now()) })};`).catch(() => {});
  return await evalPage(async () => {
    const j = window.__J;
    const tok = localStorage.jwtToke || "";
    const csrf = (/csrftoken=([\w\d%]+)/.exec(document.cookie) || [])[1] || "";
    const H = {
      "X-ANNOTATOR-AUTH-TOKEN": tok, "X-CSRFTOKEN": csrf,
      "Content-Type": "application/json",
      "uni-client-ver": "fcc3421e", "uni-ucontent-ver": "fcc3421e",
    };
    const SC = { total: j.rate, accuracy: 0.94, fluency: 0.93, integrity: 0.96 };
    const rd = { recordUrl: j.url, score: 95, recordId: 0, smooth: 93, completed: 96, correctness: 94, scoreDetails: j.sd, type: j.type };
    const al = {}, ans = {}, spec = [];
    for (let k = 0; k < j.nq; k++) {
      al[k] = {
        isDone: true, isRight: true, pct: j.rate, score: j.rate,
        signature: "", ext: null, version: "v2",
        specific_scores: SC,
        recordUrlArr: j.url ? [j.url] : [],
        recordDetail: Object.assign({}, rd, { recordId: k }),
        student_answer: { isDone: true, specific_scores: SC, version: "v2", recordDetail: rd, recordUrlArr: j.url ? [j.url] : [] },
      };
      ans[k] = { score: j.rate };
      spec.push(SC);
    }
    const state = { version: j.ver, __EXTEND_DATA__: { __SUMMARY__: { answerList: al } } };
    try {
      const r = await fetch(`https://ucontent.unipus.cn/course/api/v3/submit/${j.course}/${j.leaf}/`, {
        method: "POST", credentials: "include", headers: H,
        body: JSON.stringify({ enable_mistake: false, version: "default", record_version: j.ver, state: JSON.stringify(state), specific_scores: spec, answers: ans }),
      });
      const t = await r.text();
      let code = null;
      let msg = "";
      try {
        const p = JSON.parse(t);
        code = p.code;
        msg = p.msg || p.message || p.error || "";
      } catch (e) {}
      return {
        ok: t.indexOf('"code":0') >= 0,
        code,
        status: r.status,
        msg: String(msg || t).slice(0, 120),
        text: t.replace(/\s+/g, " ").slice(0, 300),
      };
    } catch (e) { return { ok: false, msg: String(e).slice(0, 60), text: "" }; }
  }).catch(() => ({ ok: false, msg: "eval error" }));
}

/** 判失败属于哪一类 —— 600002 不能一律当限流 */
function classifyFail(r) {
  const t = String((r && (r.text || r.msg)) || "");
  const c = String((r && r.code) == null ? "" : r.code);

  if (/没有权限|无权限|permission|unauthor|forbidden|401|403/i.test(t)) return "perm";
  if (/频繁|频率|过快|太快|too many|rate.?limit|操作过于/i.test(t)) return "rate";
  if (/invalid|len|slice|参数|格式|缺少|不存在|not found/i.test(t)) return "shape";
  if (c === "600002" || /600002/.test(t)) return "600002";
  return "other";
}

/** 纯内容 / 词汇页打点：只推进度，不交分数 */
async function markPure(courseId, leaf) {
  await evalPage(`window.__P=${JSON.stringify({ course: courseId, leaf })};`).catch(() => {});
  return await evalPage(async () => {
    const j = window.__P;

    // 打点接口在 ucontent 域，页面不在那儿就是跨域，fetch 直接被拦
    if (!/ucontent\.unipus\.cn$/.test(location.hostname)) {
      const host = location.hostname;
      const why = /sso|login|accounts/i.test(host)
        ? "当前被跳到了登录页（" + host + "），先登录再打点。"
        : "页面不在 ucontent.unipus.cn（当前 " + host + "），跨域会被拦。先导航到播放器页再打点。";
      return { ok: false, code: null, text: why };
    }

    const tok = localStorage.jwtToke || "";
    const csrf = (/csrftoken=([\w\d%]+)/.exec(document.cookie) || [])[1] || "";
    const H = {
      "X-ANNOTATOR-AUTH-TOKEN": tok,
      "X-CSRFTOKEN": csrf,
      "Content-Type": "application/json",
      "uni-client-ver": "fcc3421e",
      "uni-ucontent-ver": "fcc3421e",
    };
    try {
      const r = await fetch(
        `https://ucontent.unipus.cn/api/mobile/user_group/${j.course}/${j.leaf}/progress/`,
        {
          method: "POST",
          credentials: "include",
          headers: H,
          body: JSON.stringify({
            status: 1,
            rid: `flowengine:studyStatus:1:${j.leaf}`,
            groupId: j.leaf,
            version: "default",
          }),
        }
      );
      const t = await r.text();
      let code = null;
      try { code = JSON.parse(t).code; } catch (e) {}
      return { ok: t.indexOf('"code":0') >= 0, code, status: r.status, text: t.replace(/\s+/g, " ").slice(0, 200) };
    } catch (e) {
      return { ok: false, text: String(e).slice(0, 80) };
    }
  }).catch(() => ({ ok: false, text: "eval error" }));
}

/**
 * 等 courseSummary[leaf] 出现就返回题数。
 * 比固定 sleep(10000) 快，而且题数一定读对——读不对时发出去的 answers 长度会错，
 * 平台会回 600002，那种 600002 不是限流。
 * 返回 -1 表示超时没读到。
 */
async function waitForQuestions(leaf, maxMs = 12000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const n = await evalPage((lf) => {
      try {
        const s = window.withReduxStore((x) => (x.getState ? x.getState() : x))();
        const cs = s.courseSummary && s.courseSummary[lf];
        if (!cs) return -1;                        // 课程摘要还没加载
        return (cs.questionsList || []).length;    // 0 也是有效值
      } catch (e) {
        return -1;
      }
    }, leaf).catch(() => -1);

    if (typeof n === "number" && n >= 0) return n;
    await sleep(400);
  }
  return -1;
}

async function runCourse(key, gap, maxMin, rate) {
  const co = COURSES[key];
  if (!co) return { ok: 0, fail: 0 };

  say(`\n=== ${key} ${co.name} ===`);
  broadcast({ type: "course-start", course: key, name: co.name });

  const tree = await loadTree(co);
  if (!tree.length) { say("取树失败", "err"); return { ok: 0, fail: 0 }; }

  const pathMap = Object.fromEntries(tree.map((t) => [t.leaf, t.path]));
  const baseMap = Object.fromEntries(tree.map((t) => [t.leaf, t.base]));

  const info = await scanState(tree.map((t) => t.leaf), co.id);
  const need = tree.filter((t) => {
    if (TEXT_BASE.includes(t.base)) return false;
    const s = info[t.leaf];
    return !s || s.st !== 1 || Number(s.pct) < 0.9;
  });

  const textCount = tree.filter((t) => TEXT_BASE.includes(t.base)).length;
  say(`总节点 ${tree.length}（其中 ${textCount} 个不计分页）`);
  say(`待做 ${need.length} 页`);
  broadcast({ type: "course-scan", course: key, total: tree.length, need: need.length });

  // 不要在这里 return —— 不然计分页都做完时，不计分页永远打不上点
  if (!need.length) say("计分页已全部完成，跳过提交，直接处理不计分页", "ok");

  const pool = await loadPool();
  say(`音频引用池 ${pool.length} 条`);
  if (!pool.length) {
    say("  池子为空：这门课在你账号下还没留下过录音记录。", "warn");
    say("  口语题会以空音频地址提交。平台若不复核音频能过；复核就不认。", "warn");
    say("  想让池子有货：在浏览器里手动做一题口语（录一句就行），再回来重跑。", "warn");
  } else {
    say(`  示例 ${String(pool[0].recordUrl || "").slice(-46)}`, "ok");
  }

  let ok = 0, fail = 0;
  const t0 = Date.now();

  for (let i = 0; i < need.length; i++) {
    if (stopFlag) { say("已手动停止", "warn"); break; }
    if (Date.now() - t0 > maxMin * 60000) { say(`达到 ${maxMin} 分钟上限，本轮结束`, "warn"); break; }

    const t = need[i];
    const p = pathMap[t.leaf];
    if (!p) continue;

    await page
      .goto(`https://ucontent.unipus.cn/${co.player || "_utalk_default"}/pc.html?cid=${co.cid || CID}#/${co.id}/courseware/${p}/p_1`, { waitUntil: "commit" })
      .catch(() => {});

    // 等课程摘要加载完就继续，不固定等 10 秒
    const tLoad = Date.now();
    const qLen = await waitForQuestions(t.leaf, 12000);
    const loadMs = Date.now() - tLoad;

    if (qLen < 0) {
      fail++;
      say(`  [${i + 1}/${need.length}] ${t.leaf} ${baseMap[t.leaf]} 读不到题数（${Math.round(loadMs / 1000)}s），跳过`, "warn");
      broadcast({ type: "progress", course: key, done: i + 1, total: need.length, ok, fail });
      await sleep(Math.max(3000, gap / 4));
      continue;
    }

    if (qLen === 0) {
      fail++;
      say(`  [${i + 1}/${need.length}] ${t.leaf} ${baseMap[t.leaf]} 题数为 0，跳过（下轮再试）`, "warn");
      broadcast({ type: "progress", course: key, done: i + 1, total: need.length, ok, fail });
      await sleep(Math.max(3000, gap / 4));
      continue;
    }

    const rec = pool.length ? pool[i % pool.length] : {};
    const r = await submitOne(co.id, t.leaf, qLen, rec, rate);

    if (r.ok) {
      ok++;
      say(`  [${i + 1}/${need.length}] ${t.leaf} ${baseMap[t.leaf]} ${qLen}题 成功`, "ok");
    } else {
      fail++;
      const msg = String(r.msg || "");
      const kind = classifyFail(r);
      say(`  [${i + 1}/${need.length}] ${t.leaf} ${baseMap[t.leaf]} 失败：${msg}`.slice(0, 140), "err");

      if (kind === "perm") {
        micBlocked = true;
        say("  → 麦克风权限问题：口语题要录音，浏览器没给授权。", "warn");
        say("  → 面板点「授权麦克风」；不行就在浏览器里点开任意口语题，地址栏麦克风图标选「允许」。", "warn");
      } else if (kind === "rate") {
        say("  → 平台限流，停 30 分钟再跑。已完成的页会自动跳过。", "warn");
        break;
      } else if (kind === "shape") {
        say("  → 提交结构和平台对不上（题数或字段）。下一轮会重读题数，先跳过这页。", "warn");
      } else if (kind === "600002") {
        say("  → 600002 但题数已读出 qLen=" + qLen + "，这不是限流。", "warn");
        say("  → 可能是接口字段变了，或这个账号对这门课没权限。别傻等 30 分钟。", "warn");
        say("  → 原始返回：" + String(r.text || "").slice(0, 180), "warn");
        break;
      }
    }
    broadcast({ type: "progress", course: key, done: i + 1, total: need.length, ok, fail });
    await sleep(gap);
  }

  /* ---- 不计分页打点：purecontent / vocabulary 只推进度，不交分 ---- */
  const pure = tree.filter((t) => TEXT_BASE.includes(t.base));
  let pOk = 0;
  let pFail = 0;

  if (pure.length) {
    say(`\n标记不计分页 ${pure.length} 个（学习目标 / 视频 / 词汇）`);
    for (let i = 0; i < pure.length; i++) {
      if (stopFlag) { say("已手动停止打点", "warn"); break; }
      const t = pure[i];
      const p = pathMap[t.leaf];
      if (!p) continue;

      await page
        .goto(`https://ucontent.unipus.cn/${co.player || "_utalk_default"}/pc.html?cid=${co.cid || CID}#/${co.id}/courseware/${p}/p_1`, { waitUntil: "commit" })
        .catch(() => {});
      await sleep(3500);

      const r = await markPure(co.id, t.leaf);
      if (r.ok) {
        pOk++;
        say(`  [${i + 1}/${pure.length}] ${t.leaf} ${t.base} 已标记`, "ok");
      } else {
        pFail++;
        const raw = String(r.text || "");
        say(`  [${i + 1}/${pure.length}] ${t.leaf} ${t.base} 打点失败：${raw.slice(0, 110)}`.slice(0, 150), "warn");

        // 参数被拒说明接口变了，继续跑只是烧时间
        if (/not found|invalid|404|参数|缺少/i.test(raw)) {
          say("  → 打点接口参数可能变了，先停下。把这条返回发出来。", "warn");
          break;
        }
      }

      broadcast({ type: "progress", course: key, done: i + 1, total: pure.length, ok: pOk, fail: pFail });
      await sleep(1200);
    }
    say(`不计分页：成功 ${pOk} / 失败 ${pFail}`, pOk === pure.length ? "ok" : "warn");
  }

  return { ok, fail, pureTotal: pure.length, pureOk: pOk, pureFail: pFail };
}

async function runner(courses, gap, maxMin, rate) {
  running = true;
  stopFlag = false;
  const summary = {};
  try {
    for (const key of courses) {
      summary[key] = await runCourse(key, gap, maxMin, rate);
    }
    // 回读总成绩
    await go("https://utalk.unipus.cn/page/homePage.html").catch(() => {});
    await sleep(9000);
    let final = await evalPage(async () => {
      const out = {};
      for (const id of Object.keys(COURSES)) {
        const co = COURSES[id];
        if (!co || !co.curriculaId) continue;
        try {
          const x = await fetch("/api/stu/tutorial/content", {
            method: "POST", credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tutorialId: id, curriculaId: co.curriculaId, classId: co.cid || CID }),
          });
          const j = await x.json();
          const c = j.rs && j.rs.tutorialContent;
          out[id] = c ? { progress: c.tutorialProgress, correct: c.correctRate } : null;
        } catch (e) { out[id] = null; }
      }
      return out;
    });

    // evalPage 读不到会返回 null，不兜会炸 Object.entries(null)
    if (!final || typeof final !== "object") {
      final = {};
      say("总成绩回读失败（页面可能正在跳转），以进度接口为准", "warn");
    }

    say("\n=== 全部结束 ===", "ok");
    for (const [k, v] of Object.entries(final)) {
      if (v) say(`  ${k} ${COURSES[k].name}：进度 ${v.progress}%  正确率 ${v.correct}%`, "ok");
    }

    if (micBlocked) {
      say("", "warn");
      say("本轮有页面因为麦克风权限失败。", "warn");
      say("处理：面板点「授权麦克风」，或在浏览器里点开任意口语题 → 地址栏麦克风图标 → 允许。", "warn");
      say("授权后重跑即可，已成功的页会自动跳过，不会重复提交。", "ok");
    }
    broadcast({ type: "done", final, summary });
  } catch (e) {
    say("执行出错：" + (e && e.message), "err");
    broadcast({ type: "error", msg: String(e && e.message) });
  } finally {
    running = false;
  }
}

/* ============================================================
 * Web 服务
 * ========================================================== */
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/state", (req, res) => {
  const list = Object.entries(COURSES).map(([key, co]) => ({
    key,
    name: courseLabel(co),
    id: co.id,
    cid: co.cid || CID,
    nodes: co.nodes || 0,
    custom: !!co.custom,
    builtin: !co.custom,
  }));
  res.json({ running, attached: !!attached, profile, courses: courseState, registry: list });
});

/**
 * 手动登录模式：只把浏览器打开到登录页，不填任何东西。
 * 用户自己用短信验证码 / 找回密码 / 扫码等任何方式登进去，
 * 脚本只负责检测登录成功。
 */
async function doOpenLogin() {
  loginAbort = false;
  paused = false;
  await ensureBrowser();

  await go("https://utalk.unipus.cn/page/homePage.html");
  await sleep(6000);

  let n = await readName();
  if (n) {
    profile = { name: n, ok: true };
    broadcast({ type: "login-ok", name: n });
    return { ok: true, name: n, needManual: false };
  }

  const cur = await evalPage(() => location.href).catch(() => "") || "";
  if (!String(cur).includes("sso")) {
    // 不自己拼 SSO URL —— service 参数必须由平台生成，否则 ticket 校验失败
    await go("https://ucontent.unipus.cn/");
    await sleep(7000);
    const nowUrl2 = await evalPage(() => location.href).catch(() => "") || "";
    if (!String(nowUrl2).includes("sso")) {
      await go("https://utalk.unipus.cn/page/homePage.html");
      await sleep(7000);
    }
    await sleep(5000);
  }

  broadcast({
    type: "manual",
    hint:
      "浏览器已打开登录页。请在窗口里完成登录。" +
      "登录成功后这里会自动继续，不用回来点任何东西。",
  });

  // 轮询 5 分钟（手动登录可能慢一些）
  const t0 = Date.now();
  while (Date.now() - t0 < 300000) {
    // 用户点了「暂停」→ 立刻退出，不报错
    if (loginAbort) {
      broadcast({ type: "paused" });
      return { ok: false, paused: true, error: "已暂停" };
    }

    await sleep(2000);

    if (loginAbort) {
      broadcast({ type: "paused" });
      return { ok: false, paused: true, error: "已暂停" };
    }

    n = await readName();
    if (n) {
      profile = { name: n, ok: true };
      broadcast({ type: "login-ok", name: n });
      return { ok: true, name: n, needManual: true };
    }

    // 账号被锁这种硬失败直接报
    const err = await loginError();
    if (err && err.includes("锁定")) {
      broadcast({ type: "login-fail", error: err });
      return { ok: false, error: err, needManual: false, retryable: true };
    }

    broadcast({ type: "manual-wait", sec: Math.round((300000 - (Date.now() - t0)) / 1000) });
  }

  return { ok: false, error: "等待登录超时（5 分钟）。再点一次「打开浏览器登录」重试。", needManual: true, retryable: true };
}

app.post("/api/login", async (req, res) => {
  const { user, pass } = req.body || {};
  if (!user || !pass) return res.json({ ok: false, error: "账号或密码为空" });

  // 立即返回，后台执行，结果走 WebSocket
  res.json({ ok: true, needManual: true, async: true });
  try {
    const r = await doLogin(String(user).trim(), String(pass));
    if (!r.ok) broadcast({ type: "login-fail", error: r.error || "登录失败" });
  } catch (e) {
    broadcast({ type: "login-fail", error: String(e && e.message) });
  }
});

app.post("/api/open-login", async (req, res) => {
  // 立即返回，后台等用户登录，结果通过 WebSocket 推送
  res.json({ ok: true, needManual: true, async: true });
  try {
    const r = await doOpenLogin();
    if (!r.ok) broadcast({ type: "login-fail", error: r.error || "登录未完成" });
  } catch (e) {
    broadcast({ type: "login-fail", error: String(e && e.message) });
  }
});

/** 暂停：中断登录等待 + 关掉浏览器（不影响已登录的会话记录） */
app.post("/api/pause", async (req, res) => {
  loginAbort = true;
  paused = true;
  say("已暂停：停止登录等待并关闭浏览器", "warn");

  // 给正在轮询的 doOpenLogin 一点时间退出
  await new Promise((r) => setTimeout(r, 600));

  // 接管模式下不关用户的浏览器，只解除引用
  if (attached) {
    ctx = null; page = null; attached = false;
    say("已解除浏览器接管（你自己的窗口没关）", "warn");
  } else {
    try { await ctx?.close(); } catch (e) {}
    ctx = null; page = null;
  }

  broadcast({ type: "paused" });
  res.json({ ok: true, paused: true, attachedKept: false });
});

/** 继续：重新打开浏览器到登录页 */
app.post("/api/resume", async (req, res) => {
  loginAbort = false;
  paused = false;
  say("继续：正在重新打开登录页…", "warn");
  res.json({ ok: true, resumed: true, async: true });

  try {
    const r = await doOpenLogin();
    if (!r.ok && !r.paused) broadcast({ type: "login-fail", error: r.error || "登录未完成" });
  } catch (e) {
    broadcast({ type: "login-fail", error: String(e && e.message) });
  }
});

/** 自检：音频引用池有多少条、长什么样 */
app.get("/api/pool", async (req, res) => {
  if (!ctxAlive()) return res.json({ ok: false, error: NO_BROWSER, count: 0 });
  const pool = await loadPool();
  res.json({
    ok: true,
    count: pool.length,
    empty: pool.length === 0,
    sample: pool.slice(0, 3).map((r) => ({
      url: String(r.recordUrl || "").slice(-70),
      score: r.score,
      type: r.type,
    })),
    hint:
      pool.length > 0
        ? "池子有货，口语题会复用这些录音地址"
        : "池子为空：口语题会用空音频提交。去浏览器里手动做一题留个录音，再刷新。",
  });
});

/**
 * 自检：对某一页试跑打点，返回原始响应
 * body { "course": "course-v1:...", "leaf": "u1g5", "cid": "1064841", "player": "_utalk_default" }
 * 用来在正式刷课前确认打点接口参数还对
 */
app.post("/api/mark-test", async (req, res) => {
  if (!ctxAlive()) return res.json({ ok: false, error: NO_BROWSER });
  const body = req.body || {};
  const courseId = String(body.course || "");
  const leaf = String(body.leaf || "");
  if (!courseId || !leaf) return res.json({ ok: false, error: "要 course 和 leaf 两个参数" });

  // 打点接口是 ucontent 域的，先把页面挪到播放器页，否则跨域
  const cid = String(body.cid || CID);
  const player = String(body.player || "_utalk_default");
  await page
    .goto(`https://ucontent.unipus.cn/${player}/pc.html?cid=${cid}`, { waitUntil: "commit" })
    .catch(() => {});
  await sleep(7000);

  const r = await markPure(courseId, leaf);
  res.json({
    ok: r.ok,
    code: r.code == null ? null : r.code,
    status: r.status || null,
    raw: r.text || "",
    pageHost: (await evalPage(() => location.hostname)) || "",
  });
});

/** 一键就绪：能接管就接管、能认登录就认、认不到就把登录页推到前面 */
app.post("/api/auto", async (req, res) => {
  const step = [];

  // 1) 还没浏览器就接管；面板自己开的也算可用
  if (!ctxAlive()) {
    const r = await tryAttach();
    if (r.ok) {
      ctx = r.context;
      attached = true;
      page = ctx.pages()[0] || (await ctx.newPage());
      const best = await pickBestPage();
      step.push(best ? "已接管：" + (best.title || best.url.slice(0, 40)) : "已接管浏览器");
      await grantMic().catch(() => {});
    } else {
      step.push("没有可接管的浏览器");
    }
  } else {
    step.push(attached ? "浏览器已接管" : "面板自己开的浏览器");
  }

  if (!ctxAlive()) {
    return res.json({ ok: false, attached: false, loggedIn: false, steps: step, hint: "先双击 启动Edge.bat 打开浏览器，再点「一键就绪」" });
  }

  // 2) 检测登录
  const c = await checkCurrent();
  const loginText = (n) => (n && n !== "已登录" ? "已登录：" + n : "已登录（读到会话，读不到用户名）");

  if (c.ok && c.loggedIn) {
    profile = { name: c.name || "已登录", ok: true };
    step.push(loginText(c.name));
    return res.json({ ok: true, attached: attached, loggedIn: true, name: profile.name, steps: step });
  }

  step.push("未登录（" + (c.state || "unknown") + "）");

  // 3) 不再跳验证码登录页。返回 needLogin，由前端用记住的账号密码登录
  res.json({
    ok: false,
    attached,
    loggedIn: false,
    needLogin: true,
    steps: step,
    hint: "没登录。面板里有账号密码，点「登录」即可（记住密码后会自动登录）。",
  });
});

app.post("/api/run", async (req, res) => {
  if (running) return res.json({ ok: false, error: "已在运行中" });
  if (!profile.ok) return res.json({ ok: false, error: "请先登录" });

  const { courses = ["286"], gap = 60000, maxMin = 240, rate = 0.95 } = req.body || {};
  const list = courses.filter((c) => COURSES[c]);
  if (!list.length) return res.json({ ok: false, error: "未选择课程" });

  // 开跑先把麦克风授权掉：口语题要录音，没权限会整轮报「没有权限」
  micBlocked = false;
  await grantMic().catch(() => {});
  const micNow = await micState().catch(() => ({ state: "unknown" }));
  if (micNow.state === "denied") {
    say("麦克风被浏览器拒绝：口语题会全部失败。点面板「授权麦克风」，或在浏览器里手动允许。", "warn");
  } else if (micNow.state === "prompt") {
    say("麦克风还没授权，已尝试自动授权。若仍报「没有权限」，去浏览器里允许一次。", "warn");
  }

  // 间隔下限从 30 秒降到 12 秒：愿意冒险就用，遇到 600002 会自动停
  const gapMs = Math.max(12000, Number(gap) || 60000);
  if (gapMs < 30000) say(`间隔 ${Math.round(gapMs / 1000)} 秒（激进档）：一旦出现限流会自动停，已完成的页不会丢`, "warn");

  res.json({ ok: true, mic: micNow.state || "unknown", gap: gapMs });
  runner(list, gapMs, Number(maxMin) || 240, Number(rate) || 0.95);
});

app.post("/api/stop", (req, res) => {
  stopFlag = true;
  res.json({ ok: true });
});

/** 重置：关掉旧浏览器、清状态，允许重新登录 */
app.post("/api/reset", async (req, res) => {
  stopFlag = true;
  running = false;
  profile = { name: "", ok: false };
  try { await ctx?.close(); } catch (e) {}
  ctx = null;
  page = null;
  attached = false;
  say("已重置，可以重新登录", "warn");
  broadcast({ type: "reset" });
  res.json({ ok: true });
});

/** 实际课程名的可读写法：从 course-v1:Org+slug+year 里取 slug */
function courseLabel(co) {
  if (co.name) return co.name;
  const parts = String(co.id || "").split("+");
  return parts[1] || String(co.id || "课程").split(":").pop() || "课程";
}

/** 列出所有已登记的课程（内置 + 用户自己粘的） */
app.get("/api/courses", (req, res) => {
  const list = Object.entries(COURSES).map(([key, co]) => ({
    key,
    id: co.id,
    cid: co.cid || CID,
    entry: co.entry,
    player: co.player || "_utalk_default",
    nodes: co.nodes || 0,
    name: courseLabel(co),
    builtin: !co.custom,
  }));
  res.json({ ok: true, courses: list, cid: CID });
});

/**
 * 粘贴任意课时链接 → 登记成可刷课程
 * 例：https://ucontent.unipus.cn/_utalk_default/pc.html?cid=1064841#/course-v1:unipus+xxx+2017_09/courseware/u1/u1g1/u1g8/p_1
 */
app.post("/api/course/add", (req, res) => {
  const raw = (req.body && (req.body.url || req.body.link)) || "";
  const p = parseCourseUrl(raw);
  if (!p) {
    return res.json({
      ok: false,
      error: "链接里没解析出 cid 和 course-v1。要在播放器里打开某一课时，再复制地址栏整条链接。",
    });
  }

  const key = courseKey(p.cid, p.slug);
  const existed = !!COURSES[key];

  COURSES[key] = {
    id: p.courseId,
    cid: p.cid,
    entry: p.entry,
    player: p.player,
    name: courseLabel({ id: p.courseId }),
    nodes: existed ? COURSES[key].nodes : 0,
    custom: true,
  };

  say(`已登记课程 ${key}（${COURSES[key].name}，cid=${p.cid}，${p.player}）`, "ok");
  saveCourses();
  broadcast({ type: "courses-updated", key });

  res.json({
    ok: true,
    key,
    existed,
    course: {
      key,
      id: COURSES[key].id,
      cid: COURSES[key].cid,
      entry: COURSES[key].entry,
      player: COURSES[key].player,
      name: COURSES[key].name,
    },
  });
});

/** 移除自定义课程（内置两个不能删） */
app.post("/api/course/remove", (req, res) => {
  const key = String((req.body && req.body.key) || "");
  if (!COURSES[key]) return res.json({ ok: false, error: "没有这门课" });
  if (!COURSES[key].custom) return res.json({ ok: false, error: "内置课程不能删" });
  delete COURSES[key];
  saveCourses();
  broadcast({ type: "courses-updated", key });
  res.json({ ok: true });
});

/** 只关「本工具那个 profile」的 Edge，不碰你平时用的浏览器窗口 */
function killOurEdge() {
  return new Promise((resolve) => {
    const ps =
      "Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" -ErrorAction SilentlyContinue | " +
      "Where-Object { $_.CommandLine -like '*utalk-edge-profile*' } | " +
      "ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }";
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps],
      { timeout: 15000 },
      () => resolve()
    );
  });
}

/** 随时关闭：停任务 → 关浏览器 → 退出服务 */
app.post("/api/shutdown", async (req, res) => {
  stopFlag = true;
  running = false;
  const wantBrowser = String((req.query && req.query.browser) || req.body && req.body.browser || "") !== "0";

  say("收到关闭指令，正在退出…", "warn");
  broadcast({ type: "shutdown" });
  res.json({ ok: true, closeBrowser: wantBrowser });

  try { await ctx?.close(); } catch (e) {}
  if (wantBrowser) {
    await killOurEdge().catch(() => {});
    say("浏览器已关闭", "warn");
  }

  setTimeout(() => {
    try { server.close(); } catch (e) {}
    process.exit(0);
  }, 800);
});

/** 试着接管已开的 Edge（不弹新窗口） */
app.post("/api/attach", async (req, res) => {
  // 面板自己 launchPersistentContext 开的窗口没有调试端口，接管必然失败。
  // 这种情况本来就不需要接管，直接说明白。
  if (ctxAlive() && !attached) {
    return res.json({
      ok: true,
      already: true,
      attached: false,
      hint: "当前浏览器是面板自己启动的，没有调试端口，不用接管。直接点「开始刷课」就行。",
    });
  }

  const r = await tryAttach();

  if (!r.ok) {
    const ownBrowser = ctxAlive() && !attached;
    const tip = {
      "connect-failed": ownBrowser
        ? "当前浏览器是面板自己开的，不用接管，直接点「开始刷课」。"
        : `端口 ${CDP_PORT} 上没有可连接的浏览器。先双击「启动Edge.bat」打开浏览器。`,
      "not-browser": `端口 ${CDP_PORT} 被别的程序占用了（不是浏览器）。改个端口：在「启动Edge.bat」里把 9222 改成 9223，然后设环境变量 CDP_PORT=9223 再启动服务。`,
      "headless": `端口 ${CDP_PORT} 上是无头浏览器（HeadlessChrome），不是你正在用的窗口，接管没用。请双击「启动Edge.bat」开一个正常窗口。`,
      "no-context": "连上了但拿不到窗口，重启浏览器试试",
    }[r.reason] || (r.error || "未知错误");
    return res.json({ ok: false, error: tip });
  }

  // 浏览器品牌校验
  const isRealBrowser = !r.version || /Edg|Chrome|Chromium/i.test(r.version);
  if (!isRealBrowser) {
    try { await r.browser.close(); } catch (e) {}
    return res.json({ ok: false, error: `端口 ${CDP_PORT} 上的不是浏览器（返回：${r.version}），换端口试试` });
  }

  ctx = r.context;
  attached = true;
  page = ctx.pages()[0] || (await ctx.newPage());

  // 挑最像「已登录」的那个标签页，而不是第一个 unipus 页面
  const best = await pickBestPage();
  const tabs = await listPages();

  // 接管时顺手把麦克风授权掉，免得刷到口语题才发现「没有权限」
  const mic = await grantMic().catch(() => ({ ok: false, results: {} }));

  res.json({
    ok: true,
    attached: true,
    browser: r.version,
    pages: r.pageCount,
    hasUnipus: r.hasUnipus,
    urls: r.urls.slice(0, 10),
    tabs,
    picked: best || null,
    mic,
    hint: best
      ? `已选中：${best.title || best.url.slice(0, 50)}`
      : r.hasUnipus
        ? "找到 utalk 页面"
        : "浏览器里还没有 utalk 页面，去开一个然后点登录",
  });
});

/** 列出所有 utalk 标签页，供面板显示/选择 */
app.get("/api/pages", async (req, res) => {
  if (!ctxAlive()) {
    return res.json({ ok: false, error: NO_BROWSER, tabs: [] });
  }
  try {
    const tabs = await listPages();
    let cur = null;
    let currentId = null;
    if (pageAlive()) {
      try { cur = page.url(); } catch (e) {}
      try { currentId = pid(page); } catch (e) {}
    }
    res.json({ ok: true, tabs, current: cur, currentId, count: tabs.length });
  } catch (e) {
    res.json({ ok: false, error: String(e && e.message).slice(0, 120), tabs: [] });
  }
});

/** 手动选中某个标签页（按 listPages 返回的 index） */
app.post("/api/pick-page", async (req, res) => {
  if (!ctxAlive()) {
    return res.json({ ok: false, error: NO_BROWSER });
  }

  const body = req.body || {};
  let p = null;

  // 优先用稳定 id；没有就退回 index
  if (body.id !== undefined && body.id !== null) {
    p = pageById(body.id);
    if (!p) return res.json({ ok: false, error: `找不到 id=${body.id} 的标签页（可能已关闭，刷新列表）` });
  } else {
    const idx = Number(body.index);
    if (!Number.isInteger(idx) || idx < 0) {
      return res.json({ ok: false, error: "需要 id 或 index" });
    }
    let all = [];
    try { all = ctx.pages(); } catch (e) { return res.json({ ok: false, error: "拿不到标签页" }); }
    p = all[idx];
    if (!p) return res.json({ ok: false, error: `没有第 ${idx} 个标签页（刷新列表）` });
  }

  let url = "";
  try { url = p.url(); } catch (e) {}
  if (!/unipus\.cn/.test(url)) {
    return res.json({ ok: false, error: "选中的不是 utalk 标签页：" + url.slice(0, 60) });
  }

  page = p;
  const probe = await probePage(p);
  say(`已切换到标签页：${url.slice(0, 60)}`, "ok");
  res.json({ ok: true, id: pid(p), url, ...probe });
});

/** 查麦克风权限状态 */
app.get("/api/mic", async (req, res) => {
  if (!ctxAlive()) return res.json({ ok: false, state: "noctx", error: NO_BROWSER });
  const st = await micState();
  res.json({ ok: true, ...st });
});

/** 一键授权麦克风 */
app.post("/api/mic/grant", async (req, res) => {
  if (!ctxAlive()) return res.json({ ok: false, error: NO_BROWSER, results: {} });
  const r = await grantMic();
  const st = await micState().catch(() => ({}));
  if (r.ok) say("已授权麦克风（口语录音用）", "ok");
  else say("麦克风授权失败：" + JSON.stringify(r.results).slice(0, 120), "warn");
  res.json({ ok: r.ok, results: r.results, state: st.state || "unknown" });
});

/** 纯检测：读当前页面状态，不做任何导航 */
async function checkCurrent() {
  if (!ctx) {
    return { ok: false, state: "noctx", error: "还没有接管浏览器，先点「接管已开的浏览器」" };
  }

  // 当前页可能被关掉，或被用户切到别的标签页 → 重新挑一次
  if (!pageAlive()) {
    const best = await pickBestPage();
    if (!best) {
      return { ok: false, state: "nopage", error: "浏览器里没有 utalk 标签页，先在里面打开 utalk" };
    }
  }

  // 页面可能正在跳转（utalk 首页 → SSO），等它稳定再读
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await page.waitForLoadState("domcontentloaded", { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(attempt === 1 ? 1200 : 2500);

      const info = await page.evaluate(() => {
        const t = (document.body.innerText || "").replace(/\s+/g, " ");
        return {
          url: location.href,
          title: document.title || "",
          name: (t.match(/欢迎，(\S+)/) || [])[1] || "",
          jwtLen: (localStorage.jwtToke || "").length,
          hasLoginForm: !!document.querySelector('input[name="username"]'),
          hasSchool: /选择学校|学校暂未支持/.test(t),
          hasCourse: /我的课程|课程列表|单元|课时|学习进度/.test(t),
          needLogin: /密码登录|验证码登录|账号登录/.test(t) && !/欢迎，/.test(t),
          bodyLen: t.length,
        };
      });

      const u = String(info.url || "");
      const inLoginUrl = /sso|login/i.test(u);

      let state = "unknown";
      if (info.hasSchool) state = "school";
      else if (info.hasLoginForm || info.needLogin || inLoginUrl) state = "login";
      else if (info.name || info.jwtLen > 0 || info.hasCourse) state = "ok";

      const loggedIn = state === "ok";

      const hint =
        state === "ok"
          ? `已登录：${info.name || "（读不到用户名，但有会话）"}`
          : state === "school"
            ? "卡在「选择学校」这步。换官方入口重新登录，或确认这所学校在统一登录里可用"
            : state === "login"
              ? "当前是登录页，请在浏览器里完成登录"
              : "识别不到登录态。可能选错了标签页，用下面的标签页列表选已登录的那一个";

      return { ok: true, state, ...info, attempt, loggedIn, hint };
    } catch (e) {
      const msg = String(e && e.message);
      // 页面正在跳转 → 等一下重试
      if (/Execution context was destroyed|navigat|Target closed|detached/i.test(msg) && attempt < 3) {
        await new Promise((r) => setTimeout(r, 3000));
        continue;
      }
      return { ok: false, state: "error", error: "读取页面失败（重试 " + attempt + " 次）：" + msg.slice(0, 80) };
    }
  }

  return { ok: false, state: "error", error: "页面一直在跳转，读不到状态。等浏览器加载完再点「重新检测登录状态」" };
}

/** 纯检测接口：不导航、不开窗口 */
app.post("/api/check", async (req, res) => {
  const r = await checkCurrent();
  if (r.ok && r.loggedIn) {
    profile = { name: r.name || "已登录", ok: true };
    broadcast({ type: "login-ok", name: profile.name });
  }
  res.json(r);
});

/** 断开接管（不关用户的浏览器） */
app.post("/api/detach", async (req, res) => {
  try {
    if (attached && ctx) { /* 只断开引用，不 close */ }
    ctx = null; page = null; attached = false;
    res.json({ ok: true });
  } catch (e) { res.json({ ok: false, error: String(e && e.message) }); }
});

loadCourses();

const server = app.listen(PORT, "127.0.0.1", () => {
  console.log("");
  console.log("  Utalk 口语刷课 · 图形界面版");
  console.log("  ─────────────────────────────");
  console.log(`  打开浏览器访问： http://127.0.0.1:${PORT}`);
  console.log("");
});

const wss = new WebSocketServer({ server });
wss.on("connection", (ws) => {
  clients.add(ws);
  ws.send(JSON.stringify({ type: "hello", profile, running }));
  ws.on("close", () => clients.delete(ws));
});

process.on("SIGINT", async () => {
  console.log("\n正在关闭…");
  try { await ctx?.close(); } catch (e) {}
  process.exit(0);
});
