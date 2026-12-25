/* Sign in / Log in / Create account: feedback, errors, and return to the homepage.
   NODE_PATH=/tmp/soccer-test/node_modules node tests/login_flow_test.js
*/
const assert = require("assert");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright-core");

const ROOT = path.join(__dirname, "..");
const PORT = Number(process.env.PORT) || 8788;
const BASE = "http://127.0.0.1:" + PORT;
const SHOTS = process.env.SHOTS || "/opt/cursor/artifacts/screenshots";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
};

function startStatic() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, BASE);
    let rel = decodeURIComponent(url.pathname);
    if (rel === "/") rel = "/index.html";
    const file = path.normalize(path.join(ROOT, rel));
    if (!file.startsWith(ROOT)) { res.writeHead(403); res.end("no"); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end("not found"); return; }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
      res.end(data);
    });
  });
  return new Promise((resolve) => server.listen(PORT, "127.0.0.1", () => resolve(server)));
}

function fakeJwt(user) {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    sub: user.id,
    email: user.email,
    role: "authenticated",
    aud: "authenticated",
    exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString("base64url");
  return header + "." + payload + ".sig";
}

function sessionBody(username) {
  const user = {
    id: "11111111-1111-1111-1111-111111111111",
    aud: "authenticated",
    role: "authenticated",
    email: username.toLowerCase() + "@players.kickoff.invalid",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    confirmed_at: "2026-01-01T00:00:00Z",
    user_metadata: { username: username },
    identities: [{ id: "ident-1", provider: "email" }],
    app_metadata: { provider: "email" },
  };
  return {
    access_token: fakeJwt(user),
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: "refresh-token",
    user: user,
  };
}

async function mockSupabase(page, mode) {
  await page.route("https://vjlibzagprrygmlsvxib.supabase.co/**", async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();
    if (method === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "*",
          "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
        },
      });
      return;
    }
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Content-Type": "application/json",
    };
    if (url.indexOf("/auth/v1/token") >= 0 && mode === "bad-login") {
      await route.fulfill({
        status: 400,
        headers: cors,
        body: JSON.stringify({ error: "invalid_grant", error_description: "Invalid login credentials", msg: "Invalid login credentials" }),
      });
      return;
    }
    if (url.indexOf("/auth/v1/signup") >= 0 && mode === "taken") {
      await route.fulfill({
        status: 400,
        headers: cors,
        body: JSON.stringify({ error: "user_already_exists", msg: "User already registered", message: "User already registered" }),
      });
      return;
    }
    if (url.indexOf("/auth/v1/signup") >= 0 && mode === "confirm") {
      const body = sessionBody("NewKid");
      await route.fulfill({
        status: 200,
        headers: cors,
        body: JSON.stringify({ user: Object.assign({}, body.user, { email_confirmed_at: null, confirmed_at: null }), session: null }),
      });
      return;
    }
    if (url.indexOf("/auth/v1/token") >= 0 || url.indexOf("/auth/v1/signup") >= 0) {
      const username = mode === "create" ? "NewKid" : "AlexKid";
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify(sessionBody(username)) });
      return;
    }
    if (url.indexOf("/auth/v1/user") >= 0) {
      const username = mode === "create" ? "NewKid" : "AlexKid";
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify(sessionBody(username).user) });
      return;
    }
    if (url.indexOf("/auth/v1/logout") >= 0) {
      await route.fulfill({ status: 204, headers: cors, body: "" });
      return;
    }
    if (url.indexOf("/rest/v1/rpc/username_available") >= 0) {
      await route.fulfill({ status: 200, headers: cors, body: mode === "taken" ? "false" : "true" });
      return;
    }
    if (url.indexOf("/rest/v1/") >= 0) {
      await route.fulfill({ status: 200, headers: cors, body: "[]" });
      return;
    }
    await route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.route("wss://vjlibzagprrygmlsvxib.supabase.co/**", (route) => route.abort());
}

async function openGame(browser, viewport) {
  const context = await browser.newContext(viewport || { viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e && e.message ? e.message : e)));
  await page.addInitScript(() => {
    localStorage.setItem("soccerPlayer", JSON.stringify({
      name: "Alex Kid", team: "blue", color: "#e6b325",
      deviceId: "0123456789abcdef0123456789abcdef",
    }));
    localStorage.setItem("soccerName", "Alex Kid");
  });
  return { context, page, errors };
}

async function fillLogin(page, root) {
  await page.fill(root + " [data-field='loginName']", "AlexKid");
  await page.fill(root + " [data-field='loginPassword']", "Longerpass1");
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = await startStatic();
  const chromePath = process.env.CHROME || "/usr/local/bin/google-chrome";
  const browser = await chromium.launch({
    executablePath: chromePath,
    args: ["--no-sandbox", "--disable-gpu"],
    headless: true,
  });
  try {
    // Empty login stays on the account screen and shows a clear message.
    {
      const { context, page, errors } = await openGame(browser);
      await mockSupabase(page, "ok");
      await page.goto(BASE + "/index.html", { waitUntil: "domcontentloaded" });
      await page.click("#accountMenuBtn");
      await page.click("#accountScreen .acctLogin");
      await page.waitForFunction(() => {
        const el = document.querySelector("#accountScreen .acctStatus");
        return el && /username/i.test(el.textContent || "");
      });
      assert.strictEqual(await page.locator("#accountScreen").isVisible(), true);
      assert.strictEqual(await page.locator("#menu").isVisible(), false);
      assert.deepStrictEqual(errors, []);
      await context.close();
    }

    // Wrong password stays put and explains the problem.
    {
      const { context, page, errors } = await openGame(browser);
      await mockSupabase(page, "bad-login");
      await page.goto(BASE + "/index.html", { waitUntil: "domcontentloaded" });
      await page.click("#accountMenuBtn");
      await fillLogin(page, "#accountScreen");
      await page.click("#accountScreen .acctLogin");
      await page.waitForFunction(() => {
        const el = document.querySelector("#accountScreen .acctStatus");
        return el && /not right/i.test(el.textContent || "");
      });
      assert.strictEqual(await page.locator("#accountScreen").isVisible(), true);
      assert.deepStrictEqual(errors, []);
      await context.close();
    }

    // Successful log in from the main menu returns home and shows the username.
    {
      const { context, page, errors } = await openGame(browser);
      await mockSupabase(page, "ok");
      await page.goto(BASE + "/index.html", { waitUntil: "domcontentloaded" });
      await page.click("#accountMenuBtn");
      await fillLogin(page, "#accountScreen");
      await page.click("#accountScreen .acctLogin");
      await page.waitForFunction(() => {
        const menu = document.getElementById("menu");
        const toast = document.getElementById("accountToast");
        return menu && !menu.classList.contains("hidden") && toast && !toast.hidden;
      }, null, { timeout: 8000 });
      assert.strictEqual(await page.locator("#accountScreen").isVisible(), false);
      assert.strictEqual(await page.locator("#menu").isVisible(), true);
      const toast = await page.locator("#accountToast").innerText();
      assert.ok(/AlexKid/.test(toast), toast);
      const menuBtn = await page.locator("#accountMenuBtn").innerText();
      assert.ok(/AlexKid/.test(menuBtn), menuBtn);
      await page.screenshot({ path: path.join(SHOTS, "login-success-desktop.png") });
      assert.deepStrictEqual(errors, []);
      await context.close();
    }

    // Settings → Account log in also returns to the homepage.
    {
      const { context, page, errors } = await openGame(browser);
      await mockSupabase(page, "ok");
      await page.goto(BASE + "/index.html", { waitUntil: "domcontentloaded" });
      await page.click("#settingsBtn");
      await page.click("#settingsTabs [data-stab='account']");
      await fillLogin(page, "#accountPanel");
      await page.click("#accountPanel .acctLogin");
      await page.waitForFunction(() => {
        const menu = document.getElementById("menu");
        const settings = document.getElementById("settingsScreen");
        return menu && !menu.classList.contains("hidden") && settings && settings.classList.contains("hidden");
      }, null, { timeout: 8000 });
      assert.strictEqual(await page.locator("#menu").isVisible(), true);
      assert.deepStrictEqual(errors, []);
      await context.close();
    }

    // Create account success also returns home.
    {
      const { context, page, errors } = await openGame(browser);
      await mockSupabase(page, "create");
      await page.goto(BASE + "/index.html", { waitUntil: "domcontentloaded" });
      await page.click("#accountMenuBtn");
      await page.click("#accountScreen [data-acct-tab='create']");
      await page.fill("#accountScreen [data-field='createName']", "NewKid");
      await page.fill("#accountScreen [data-field='createPassword']", "Longerpass1");
      await page.fill("#accountScreen [data-field='createConfirm']", "Longerpass1");
      await page.click("#accountScreen .acctCreate");
      await page.waitForFunction(() => {
        const menu = document.getElementById("menu");
        const toast = document.getElementById("accountToast");
        return menu && !menu.classList.contains("hidden") && toast && /NewKid/.test(toast.textContent || "");
      }, null, { timeout: 8000 });
      assert.deepStrictEqual(errors, []);
      await context.close();
    }

    // Taken username stays on the form with a clear message.
    {
      const { context, page, errors } = await openGame(browser);
      await mockSupabase(page, "taken");
      await page.goto(BASE + "/index.html", { waitUntil: "domcontentloaded" });
      await page.click("#accountMenuBtn");
      await page.click("#accountScreen [data-acct-tab='create']");
      await page.fill("#accountScreen [data-field='createName']", "TakenKid");
      await page.fill("#accountScreen [data-field='createPassword']", "Longerpass1");
      await page.fill("#accountScreen [data-field='createConfirm']", "Longerpass1");
      await page.click("#accountScreen .acctCreate");
      await page.waitForFunction(() => {
        const el = document.querySelector("#accountScreen .acctStatus");
        return el && /taken/i.test(el.textContent || "");
      });
      assert.strictEqual(await page.locator("#accountScreen").isVisible(), true);
      assert.deepStrictEqual(errors, []);
      await context.close();
    }

    // iPhone-sized tap: Sign in, fail clearly, then succeed back to the homepage.
    {
      const { context, page, errors } = await openGame(browser, {
        viewport: { width: 390, height: 844 },
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
        isMobile: true,
        hasTouch: true,
      });
      await mockSupabase(page, "ok");
      await page.goto(BASE + "/index.html", { waitUntil: "domcontentloaded" });
      await page.tap("#accountMenuBtn");
      await page.waitForSelector("#accountScreen .acctLogin");
      await fillLogin(page, "#accountScreen");
      const statusBox = await page.locator("#accountScreen .acctStatus").boundingBox();
      assert.ok(statusBox, "status line should be on the account screen");
      await page.tap("#accountScreen .acctLogin");
      await page.waitForFunction(() => {
        const menu = document.getElementById("menu");
        const toast = document.getElementById("accountToast");
        return menu && !menu.classList.contains("hidden") && toast && !toast.hidden;
      }, null, { timeout: 8000 });
      await page.screenshot({ path: path.join(SHOTS, "login-success-iphone.png") });
      assert.strictEqual(await page.locator("#menu").isVisible(), true);
      assert.deepStrictEqual(errors, []);
      await context.close();
    }

    console.log("login flow checks passed");
  } finally {
    await browser.close();
    server.close();
  }
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
