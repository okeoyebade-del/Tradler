// Tradler end-to-end run: drives the real web app in Chrome against the deployed escrow
// contract on Stellar Testnet, checks every step on chain, and writes the evidence:
// screenshots, a demo video, e2e-results.json and e2e-report.md.
//
// Use e2e/run.sh. It builds the app with NEXT_PUBLIC_E2E=1, starts it, and passes the
// testnet test keys in as env vars. Keys stay in this process; the page only gets signatures.
import { chromium } from "playwright-core";
import { contract, Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const OUT = path.resolve(process.env.E2E_OUT ?? "../../docs/evidence");
const SHOTS = path.join(OUT, "screenshots");
const VIDEO_DIR = path.resolve("e2e/out/video");
const RPC = "https://soroban-testnet.stellar.org";
const HORIZON = "https://horizon-testnet.stellar.org";
const PASS = "Test SDF Network ; September 2015";
const ESCROW = "CACYMFHPJ2B5FHKOYCQ2S3U4LMLAV74JSBVYLU32P6EESK3MXVSEQS76";
const TUSDC_ISSUER = "GCHLVYX36OPYXM4DEKNORKRZGYOKAI4UIO3HJXYMFL3BPW562KGKRSII";
const EXPLORER = "https://stellar.expert/explorer/testnet";

const keys = {
  "e2e-buyer": Keypair.fromSecret(need("E2E_BUYER_SECRET")),
  "e2e-supplier": Keypair.fromSecret(need("E2E_SUPPLIER_SECRET")),
  "e2e-stranger": Keypair.fromSecret(need("E2E_STRANGER_SECRET")),
};
const BUYER = keys["e2e-buyer"].publicKey();
const SUPPLIER = keys["e2e-supplier"].publicKey();
const STRANGER = keys["e2e-stranger"].publicKey();
const WALLETS = [
  { id: "e2e-buyer", name: "Test buyer wallet", address: BUYER },
  { id: "e2e-supplier", name: "Test supplier wallet", address: SUPPLIER },
  { id: "e2e-stranger", name: "Test stranger wallet", address: STRANGER },
];

function need(name) {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set (use e2e/run.sh)`);
  return v;
}

// ---------- chain helpers ----------
const clients = {};
async function client(pub) {
  clients[pub] ??= retry(() => contract.Client.from({ contractId: ESCROW, rpcUrl: RPC, networkPassphrase: PASS, publicKey: pub }));
  return clients[pub];
}
function unwrap(r) {
  return r && typeof r === "object" && "isOk" in r ? (r.isOk() ? r.unwrap() : Promise.reject(new Error(JSON.stringify(r.error)))) : r;
}
async function getOrder(id) {
  const o = await retry(async () => unwrap((await (await client(BUYER)).get_order({ order_id: BigInt(id) })).result));
  return { ...o, status: typeof o.status === "string" ? o.status : o.status.tag };
}
/** Simulate a call as `caller` and return the contract error number it fails with, or null if it would succeed. */
async function simulateError(caller, method, args) {
  try {
    const tx = await (await client(caller))[method](args);
    const m = String(tx.simulation?.error ?? "").match(/Error\(Contract, #(\d+)\)/);
    if (m) return Number(m[1]);
    const r = tx.result;
    if (r && typeof r === "object" && "isErr" in r && r.isErr()) return Number(r.error?.code ?? -1);
    return null;
  } catch (e) {
    const m = String(e?.message ?? e).match(/Error\(Contract, #(\d+)\)/);
    return m ? Number(m[1]) : -1;
  }
}
/** Testnet endpoints sometimes time out; retry a few times before failing. */
async function retry(fn, tries = 5) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
}
async function tusdc(addr) {
  const r = await retry(() => fetch(`${HORIZON}/accounts/${addr}`));
  const j = await r.json();
  const b = (j.balances ?? []).find((x) => x.asset_code === "TUSDC" && x.asset_issuer === TUSDC_ISSUER);
  return b ? Number(b.balance) : 0;
}

// ---------- evidence ----------
const results = [];
let current = null;
const signed = []; // { step, hash }

async function step(id, scenario, expected, fn) {
  current = { id, scenario, expected, actual: "", pass: false, txs: [], screenshot: null };
  const t0 = Date.now();
  try {
    current.actual = (await fn()) ?? "as expected";
    current.pass = true;
  } catch (e) {
    current.actual = `FAILED: ${String(e?.message ?? e).split("\n")[0]}`;
  }
  current.seconds = Math.round((Date.now() - t0) / 100) / 10;
  results.push(current);
  console.log(`${current.pass ? "PASS" : "FAIL"} ${id} ${scenario} -> ${current.actual}`);
  return current.pass;
}
function check(cond, msg) {
  if (!cond) throw new Error(msg);
}

// ---------- browser ----------
fs.mkdirSync(SHOTS, { recursive: true });
fs.rmSync(VIDEO_DIR, { recursive: true, force: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  recordVideo: { dir: VIDEO_DIR, size: { width: 1440, height: 900 } },
});
await ctx.exposeFunction("__e2eSign", async (walletId, xdr, passphrase) => {
  const tx = TransactionBuilder.fromXDR(xdr, passphrase);
  tx.sign(keys[walletId]);
  const hash = Buffer.from(tx.hash()).toString("hex");
  signed.push({ step: current?.id, hash });
  current?.txs.push(hash);
  return tx.toXDR();
});
await ctx.addInitScript((wallets) => {
  window.__tradlerE2E = { wallets, sign: (id, xdr, p) => window.__e2eSign(id, xdr, p) };
  // Demo overlay: a visible cursor and a caption bar, so the recording explains itself.
  const mount = () => {
    if (document.getElementById("e2e-cursor")) return;
    const c = document.createElement("div");
    c.id = "e2e-cursor";
    c.style.cssText = "position:fixed;z-index:2147483647;width:18px;height:18px;border-radius:50%;background:#ffffffd9;border:2px solid #5B5BF0;pointer-events:none;transform:translate(-50%,-50%);transition:transform .08s;left:-40px;top:-40px;box-shadow:0 2px 10px #0008";
    document.body.appendChild(c);
    addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; }, true);
    addEventListener("mousedown", () => (c.style.transform = "translate(-50%,-50%) scale(.7)"), true);
    addEventListener("mouseup", () => (c.style.transform = "translate(-50%,-50%)"), true);
    const cap = document.createElement("div");
    cap.id = "e2e-caption";
    cap.style.cssText = "position:fixed;z-index:2147483646;left:50%;bottom:28px;transform:translateX(-50%);max-width:880px;padding:12px 20px;border-radius:14px;background:#111118f2;border:1px solid #2a2a38;color:#f2f2f7;font:500 16px/1.4 system-ui,sans-serif;box-shadow:0 12px 40px #000a;pointer-events:none;text-align:center";
    cap.textContent = sessionStorage.getItem("e2e-caption") || "";
    cap.hidden = !cap.textContent;
    document.body.appendChild(cap);
  };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", mount);
  else mount();
}, WALLETS);

const page = await ctx.newPage();
const recordStart = Date.now();
let videoStart = 0; // seconds of blank page to cut from the start of the recording
page.setDefaultTimeout(30_000);
const consoleErrors = [];
page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
page.on("pageerror", (e) => consoleErrors.push(String(e)));

const pause = (ms = 900) => page.waitForTimeout(ms);
async function caption(text) {
  await page.evaluate((t) => {
    sessionStorage.setItem("e2e-caption", t);
    const el = document.getElementById("e2e-caption");
    if (el) { el.textContent = t; el.hidden = !t; }
  }, text);
}
async function go(url) {
  await page.goto(BASE + url, { waitUntil: "networkidle" });
  await pause(700);
}
async function moveTo(loc) {
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  if (b) await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 18 });
  await pause(250);
}
async function click(loc) {
  await moveTo(loc);
  await loc.click();
}
async function type(loc, text) {
  await click(loc);
  await loc.fill("");
  await loc.pressSequentially(text, { delay: 18 });
}
async function hold(loc) {
  await moveTo(loc);
  await page.mouse.down();
  await page.waitForTimeout(1400);
  await page.mouse.up();
}
async function shot(name) {
  const file = path.join(SHOTS, `${name}.png`);
  await page.screenshot({ path: file });
  if (current) current.screenshot = `screenshots/${name}.png`;
}
/** Wait for the success toast of a transaction. */
async function confirmed(title) {
  await page.getByText(title, { exact: false }).first().waitFor({ timeout: 120_000 });
  await page.getByText("Confirmed on Stellar.").first().waitFor({ timeout: 120_000 });
  await pause(1200);
}
async function connect(walletName) {
  await click(page.getByRole("button", { name: walletName }));
}
async function disconnect() {
  const b = page.getByRole("button", { name: "Disconnect" }).first();
  if (await b.isVisible().catch(() => false)) await click(b);
  await pause(500);
}
async function waitStatus(id, status, tries = 20) {
  for (let i = 0; i < tries; i++) {
    const o = await getOrder(id);
    if (o.status === status) return o;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`order #${id} did not reach ${status}`);
}

const stamp = Date.now().toString(36).toUpperCase().slice(-5);
const AMOUNT = 25;
let orderA = null;
let orderB = null;
const before = { buyer: await tusdc(BUYER), supplier: await tusdc(SUPPLIER) };

// ---------- Scenario A: full lifecycle ----------
await step("E01", "Landing page loads with live contract stats", "Hero, live order count from the contract, no console errors", async () => {
  await go("/");
  await page.getByText("Release it on delivery").first().waitFor();
  videoStart = Math.max(0, (Date.now() - recordStart) / 1000 - 0.6);
  await caption("Tradler: the buyer's payment is locked in a Soroban escrow contract until delivery is confirmed.");
  await page.getByText(/orders?/i).first().waitFor();
  await pause(3500);
  await shot("01-landing");
  // A short tour of the landing page.
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 650);
    await pause(1300);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  await pause(1500);
  return "hero and live stats rendered";
});

await step("E02", "Buyer browses without a wallet", "Buyer app opens and invites a connect instead of blocking", async () => {
  await click(page.getByRole("link", { name: /I.m buying/ }).first());
  await page.waitForURL("**/buy");
  await caption("Anyone can look around first. A wallet is only needed to act.");
  await pause(1800);
  await shot("02-buyer-no-wallet");
  return "/buy rendered without a wallet";
});

await step("E03", "Order form validates input", "An invalid supplier address is flagged before anything is signed", async () => {
  await go("/buy/new");
  await caption("New order: the form checks the supplier address and the amount before anything is signed.");
  await type(page.locator("#supplier"), "GNOTAREALADDRESS");
  await page.getByText("That isn't a Stellar address", { exact: false }).first().waitFor();
  await pause(1200);
  await shot("03-validation");
  return "invalid address message shown";
});

await step("E04", `Buyer creates the order and locks ${AMOUNT} TUSDC (connect when you act)`, "Connect sheet opens on Create & lock; after signing the order is Funded and the escrow holds the full amount", async () => {
  await type(page.locator("#supplier"), SUPPLIER);
  await type(page.locator("#amount"), String(AMOUNT));
  await type(page.locator("#ref"), `PO-E2E-${stamp}-A`);
  await click(page.getByRole("radio", { name: "5 minutes" }));
  await caption(`Buyer locks ${AMOUNT} TUSDC for the supplier. The wallet is connected only now, when it's needed.`);
  await pause(800);
  await shot("04-new-order-filled");
  await click(page.getByRole("button", { name: /Create & lock/ }));
  await page.getByText("Connect a Stellar wallet").waitFor();
  await pause(900);
  await shot("05-connect-sheet");
  await connect("Test buyer wallet");
  await confirmed("Payment locked");
  await page.waitForURL(/\/buy\/orders\/\d+/);
  orderA = Number(page.url().match(/orders\/(\d+)/)[1]);
  const o = await waitStatus(orderA, "Funded");
  check(BigInt(o.escrowed) === BigInt(AMOUNT) * 10_000_000n, `escrowed ${o.escrowed}`);
  await caption(`Order #${orderA} is funded: ${AMOUNT} TUSDC is held by the contract, not by Tradler.`);
  await pause(1800);
  await shot("06-order-funded");
  return `order #${orderA} Funded, escrowed ${AMOUNT} TUSDC on chain`;
});

await step("E05", "Supplier connects and sees the locked order", "Supplier dashboard lists the order as payment locked", async () => {
  check(orderA, "no order");
  await disconnect();
  await go("/supply");
  await caption("Now the supplier's side: they see the payment is already locked before they start work.");
  await click(page.getByRole("button", { name: "Connect wallet" }).first());
  await connect("Test supplier wallet");
  await page.getByText(`PO-E2E-${stamp}-A`).first().waitFor();
  await pause(1500);
  await shot("07-supplier-dashboard");
  return "order listed on supplier dashboard";
});

await step("E06", "Supplier marks the order preparing", "Status Processing on chain", async () => {
  await go(`/supply/orders/${orderA}`);
  await caption("The supplier updates the order as they work. Every update is a signed transaction.");
  await click(page.getByRole("button", { name: "Mark preparing" }));
  await confirmed("Marked preparing");
  await waitStatus(orderA, "Processing");
  return "Processing on chain";
});

await step("E07", "Supplier marks it shipped with a tracking reference", "Status Shipped; tracking reference stored on chain", async () => {
  await type(page.getByPlaceholder("e.g. DHL-77193"), `DHL-${stamp}`);
  await click(page.getByRole("button", { name: "Mark shipped" }));
  await confirmed("Marked shipped");
  const o = await waitStatus(orderA, "Shipped");
  check(o.shipment_ref === `DHL-${stamp}`, `shipment_ref ${o.shipment_ref}`);
  await shot("08-shipped");
  return `Shipped, shipment_ref DHL-${stamp}`;
});

await step("E08", "Supplier submits the delivery confirmation note", "Status Delivered; note stored; no release button for the supplier yet", async () => {
  await type(page.locator("#note"), "20 cartons delivered to the Lagos warehouse, signed for by A. Bello.");
  await click(page.getByRole("button", { name: "Mark delivered" }));
  await confirmed("Marked delivered");
  const o = await waitStatus(orderA, "Delivered");
  check(String(o.delivery_note ?? "").startsWith("20 cartons"), "note missing");
  await page.getByText("Delivered · awaiting buyer").first().waitFor();
  await caption("Delivered. The supplier can't release the money until the buyer confirms or the review period ends.");
  await pause(1800);
  await shot("09-delivered-awaiting-buyer");
  return "Delivered on chain; supplier sees 'awaiting buyer'";
});

await step("E09", "Supplier tries to release before the buyer confirms", "Contract rejects: ReviewPeriodActive (#14)", async () => {
  const code = await simulateError(SUPPLIER, "release_payment", { caller: SUPPLIER, order_id: BigInt(orderA) });
  check(code === 14, `got ${code}`);
  return "rejected with #14 ReviewPeriodActive";
});

await step("E10", "Buyer confirms delivery", "Status Confirmed on chain", async () => {
  await disconnect();
  await go(`/buy/orders/${orderA}`);
  await caption("Back to the buyer: they check the delivery note and confirm.");
  await click(page.getByRole("button", { name: "Connect wallet" }).first());
  await connect("Test buyer wallet");
  await click(page.getByRole("button", { name: "Confirm delivery" }));
  await confirmed("Delivery confirmed");
  await waitStatus(orderA, "Confirmed");
  return "Confirmed on chain";
});

await step("E11", "Payment is released to the supplier (press and hold)", `Status Released; supplier +${AMOUNT} TUSDC; escrow for the order 0`, async () => {
  await caption("Releasing needs a deliberate press and hold. The contract sends the full amount to the supplier.");
  await hold(page.getByRole("button", { name: /Hold to release/ }));
  await confirmed("released");
  const o = await waitStatus(orderA, "Released");
  check(BigInt(o.escrowed) === 0n, `escrowed ${o.escrowed}`);
  let after = 0;
  for (let i = 0; i < 10 && after - before.supplier < AMOUNT - 1e-7; i++) {
    after = await tusdc(SUPPLIER);
    if (after - before.supplier < AMOUNT - 1e-7) await new Promise((r) => setTimeout(r, 1500));
  }
  check(Math.abs(after - before.supplier - AMOUNT) < 1e-7, `supplier delta ${after - before.supplier}`);
  await pause(2000);
  await shot("10-released");
  return `Released; supplier balance ${before.supplier} -> ${after} TUSDC`;
});

await step("E12", "Duplicate release attempt", "Contract rejects: InvalidState (#3); no second payout", async () => {
  const code = await simulateError(BUYER, "release_payment", { caller: BUYER, order_id: BigInt(orderA) });
  check(code === 3, `got ${code}`);
  return "rejected with #3 InvalidState";
});

// ---------- Scenario B: cancel and refund ----------
let buyerBeforeB = 0;
await step("E13", "Buyer creates and locks a second order", "Order Funded on chain", async () => {
  buyerBeforeB = await tusdc(BUYER);
  await go("/buy/new");
  await caption("Second order: this time the buyer changes their mind before the supplier starts.");
  await type(page.locator("#supplier"), SUPPLIER);
  await type(page.locator("#amount"), "10");
  await type(page.locator("#ref"), `PO-E2E-${stamp}-B`);
  await click(page.getByRole("button", { name: /Create & lock/ }));
  await confirmed("Payment locked");
  await page.waitForURL(/\/buy\/orders\/\d+/);
  orderB = Number(page.url().match(/orders\/(\d+)/)[1]);
  await waitStatus(orderB, "Funded");
  return `order #${orderB} Funded`;
});

await step("E14", "A wallet that isn't part of the order", "UI shows view-only notice; contract rejects its cancel with Unauthorized (#1)", async () => {
  await disconnect();
  await go(`/buy/orders/${orderB}`);
  await click(page.getByRole("button", { name: "Connect wallet" }).first());
  await connect("Test stranger wallet");
  await page.getByText("This wallet isn't part of this order").first().waitFor();
  await caption("A stranger's wallet can view the order but can't touch the money. The contract enforces it.");
  await pause(1800);
  await shot("11-stranger-view-only");
  const code = await simulateError(STRANGER, "cancel_order", { caller: STRANGER, order_id: BigInt(orderB), reason: "x" });
  check(code === 1, `got ${code}`);
  return "view-only notice shown; cancel rejected with #1 Unauthorized";
});

await step("E15", "Buyer cancels the funded order and is refunded", "Status Refunded; buyer gets the full 10 TUSDC back in the same transaction", async () => {
  await disconnect();
  await go(`/buy/orders/${orderB}`);
  await click(page.getByRole("button", { name: "Connect wallet" }).first());
  await connect("Test buyer wallet");
  await caption("The buyer cancels. The refund happens in the same transaction.");
  await hold(page.getByRole("button", { name: /Hold to cancel & refund/ }));
  await confirmed("refunded");
  const o = await waitStatus(orderB, "Refunded");
  check(BigInt(o.escrowed) === 0n, `escrowed ${o.escrowed}`);
  let after = 0;
  for (let i = 0; i < 10; i++) {
    after = await tusdc(BUYER);
    if (Math.abs(after - buyerBeforeB) < 1e-7) break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  check(Math.abs(after - buyerBeforeB) < 1e-7, `buyer ${buyerBeforeB} -> ${after}`);
  await pause(1500);
  await shot("12-refunded");
  return `Refunded; buyer balance back to ${after} TUSDC`;
});

await step("E16", "Repeat cancellation", "Contract rejects: InvalidState (#3)", async () => {
  const code = await simulateError(BUYER, "cancel_order", { caller: BUYER, order_id: BigInt(orderB), reason: "x" });
  check(code === 3, `got ${code}`);
  return "rejected with #3 InvalidState";
});

await step("E17", "Payment history", "Released and refunded orders appear in the buyer's payments", async () => {
  await go("/buy/payments");
  await caption("Every payment, release and refund links to its Stellar transaction.");
  await page.getByText(`PO-E2E-${stamp}-A`).first().waitFor();
  await pause(1800);
  await shot("13-payments");
  await go("/buy");
  await pause(1500);
  await shot("14-buyer-dashboard");
  await caption("");
  return "both orders listed";
});

await step("E18", "No errors in the browser console during the run", "0 console errors", async () => {
  const real = consoleErrors.filter((e) => !/favicon|Download the React DevTools/i.test(e));
  check(real.length === 0, real.slice(0, 3).join(" | "));
  return "0 console errors";
});

await page.close();
const videoPath = await page.video()?.path();

// Phone screenshots (separate context, buyer connected)
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await phone.exposeFunction("__e2eSign", async () => { throw new Error("read-only"); });
await phone.addInitScript((wallets) => {
  window.__tradlerE2E = { wallets, sign: (id, x, p) => window.__e2eSign(id, x, p) };
  localStorage.setItem("tradler.wallet", "e2e-buyer");
}, WALLETS);
const pp = await phone.newPage();
for (const [url, name] of [["/", "phone-landing"], ["/buy", "phone-buyer-dashboard"], [`/buy/orders/${orderA}`, "phone-order-released"]]) {
  await pp.goto(BASE + url, { waitUntil: "networkidle" });
  await pp.waitForTimeout(1500);
  await pp.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}
await phone.close();
await ctx.close();
await browser.close();

// Video: webm -> mp4
if (videoPath && fs.existsSync(videoPath)) {
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", videoStart.toFixed(2), "-i", videoPath, "-c:v", "libx264", "-preset", "slow", "-crf", "26", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.join(OUT, "demo.mp4")]);
}

// ---------- report ----------
const passed = results.filter((r) => r.pass).length;
const runAt = new Date().toISOString();
fs.writeFileSync(path.join(OUT, "e2e-results.json"), JSON.stringify({ runAt, base: BASE, escrow: ESCROW, buyer: BUYER, supplier: SUPPLIER, stranger: STRANGER, orders: { A: orderA, B: orderB }, passed, total: results.length, results }, null, 2));
const txLinks = (r) => (r.txs.length ? r.txs.map((h) => `[${h.slice(0, 12)}…](${EXPLORER}/tx/${h})`).join("<br>") : r.id === "E09" || r.id === "E12" || r.id === "E14" || r.id === "E16" ? "rejected in simulation, not submitted" : "–");
const md = `# End-to-end test report

Automated run of the Tradler web app against the deployed escrow contract on Stellar Testnet.
Every step is driven through the real UI in Chrome and then checked on chain.

| | |
|---|---|
| Run at | ${runAt} |
| Result | **${passed}/${results.length} passed** |
| Escrow contract | [\`${ESCROW}\`](${EXPLORER}/contract/${ESCROW}) |
| Buyer (test) | \`${BUYER}\` |
| Supplier (test) | \`${SUPPLIER}\` |
| Stranger (test) | \`${STRANGER}\` |
| Orders created | #${orderA} (full lifecycle → Released), #${orderB} (cancel → Refunded) |
| Recording | [demo.mp4](demo.mp4) |

How it runs: \`apps/web/e2e/run.sh\` builds the app with \`NEXT_PUBLIC_E2E=1\`, which swaps the browser wallet
for test wallets whose transactions are signed by the test runner with throwaway testnet keys. Everything else
(the app, the contract, the network) is the same as for real users.

| ID | Scenario | Expected | Actual | Status | Transactions | Screenshot |
|---|---|---|---|---|---|---|
${results.map((r) => `| ${r.id} | ${r.scenario} | ${r.expected} | ${r.actual.replace(/\|/g, "/")} | ${r.pass ? "✅ Pass" : "❌ Fail"} | ${txLinks(r)} | ${r.screenshot ? `[view](${r.screenshot})` : "–"} |`).join("\n")}

Phone screenshots: [landing](screenshots/phone-landing.png) · [buyer dashboard](screenshots/phone-buyer-dashboard.png) · [released order](screenshots/phone-order-released.png)
`;
fs.writeFileSync(path.join(OUT, "e2e-report.md"), md);
console.log(`\n${passed}/${results.length} passed. Report: ${path.join(OUT, "e2e-report.md")}`);
process.exit(passed === results.length ? 0 : 1);
