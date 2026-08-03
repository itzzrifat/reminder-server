/* ============================================================
   🔔 রিমাইন্ডার লাইভ সার্ভার
   অ্যাপ বন্ধ থাকলেও রিমাইন্ডার WhatsApp (CallMeBot) ও ইমেইলে পৌঁছে দেয়
   ------------------------------------------------------------
   চালু করতে:  npm install  →  npm start   (বা DRY_RUN=1 npm start)
   ============================================================ */
"use strict";
const express = require("express");
const fs = require("fs");
const path = require("path");
const https = require("https");

const PORT = process.env.PORT || 3000;
const DRY_RUN = process.env.DRY_RUN === "1"; // 1 হলে আসল মেসেজ যায় না, শুধু লগ দেখায়
const DATA_FILE = path.join(__dirname, "data.json");
const STORE_KEY = "reminder-state-v1";

let state = { reminders: [], config: {} };
let lastSendAt = 0;
const THROTTLE_MS = 45000; // CallMeBot ফ্রি API — মিনিটে ~১টা মেসেজ

/* ---------------- স্টোরেজ (ফাইল অথবা Upstash Redis) ---------------- */
async function persist(){
  const data = JSON.stringify(state);
  const up = process.env.UPSTASH_REDIS_REST_URL;
  try{
    if(up){
      await fetch(up + "/set/" + STORE_KEY, {
        method: "POST",
        headers: { Authorization: "Bearer " + process.env.UPSTASH_REDIS_REST_TOKEN, "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });
    }else{
      fs.writeFileSync(DATA_FILE, data);
    }
  }catch(e){ console.error("[store] save fail:", e.message); }
}
async function load(){
  const up = process.env.UPSTASH_REDIS_REST_URL;
  try{
    if(up){
      const r = await fetch(up + "/get/" + STORE_KEY, { headers: { Authorization: "Bearer " + process.env.UPSTASH_REDIS_REST_TOKEN } });
      const j = await r.json();
      if(j && j.result) state = JSON.parse(j.result);
    }else if(fs.existsSync(DATA_FILE)){
      state = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    }
  }catch(e){ console.error("[store] load fail:", e.message); }
  if(!state || !Array.isArray(state.reminders)) state = { reminders: [], config: {} };
  if(!state.config) state.config = {};
  // এনভায়রনমেন্ট ভেরিয়েবল অগ্রাধিকার পায়
  if(process.env.CALLMEBOT_PHONE) state.config.phone = process.env.CALLMEBOT_PHONE;
  if(process.env.CALLMEBOT_APIKEY) state.config.apikey = process.env.CALLMEBOT_APIKEY;
}

/* ---------------- CallMeBot WhatsApp ---------------- */
function sendCallMeBot(text){
  const { phone, apikey } = state.config;
  if(!phone || !apikey) return Promise.resolve({ ok: false, reason: "no-whatsapp-config" });
  if(DRY_RUN){
    console.log("[DRY-RUN] WhatsApp পাঠানো হতো →", text.replace(/\n/g, " ⏎ "));
    return Promise.resolve({ ok: true, dryRun: true });
  }
  return new Promise(resolve => {
    const url = "https://api.callmebot.com/whatsapp.php?phone=" + encodeURIComponent(phone)
              + "&text=" + encodeURIComponent(text)
              + "&apikey=" + encodeURIComponent(apikey);
    const req = https.get(url, res => {
      let d = "";
      res.on("data", c => (d += c));
      res.on("end", () => resolve({ ok: !/error/i.test(d), resp: d.slice(0, 140) }));
    });
    req.on("error", e => resolve({ ok: false, error: e.message }));
    req.setTimeout(20000, () => { req.destroy(); resolve({ ok: false, error: "timeout" }); });
  });
}

/* ---------------- ইমেইল (ঐচ্ছিক — SMTP এনভ দিলে কাজ করে) ---------------- */
let nodemailer = null;
try{ nodemailer = require("nodemailer"); }catch(e){}
function emailConfig(){
  return {
    host: process.env.SMTP_HOST || "", port: +(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "1", user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "", to: process.env.SMTP_TO || "", from: process.env.SMTP_FROM || ""
  };
}
async function sendEmail(subject, body){
  const c = emailConfig();
  if(!nodemailer || !c.host || !c.user || !c.pass || !c.to) return { ok: false, reason: "no-email-config" };
  if(DRY_RUN){ console.log("[DRY-RUN] ইমেইল পাঠানো হতো →", subject); return { ok: true, dryRun: true }; }
  try{
    const t = nodemailer.createTransport({ host: c.host, port: c.port, secure: c.secure, auth: { user: c.user, pass: c.pass } });
    await t.sendMail({ from: c.from || c.user, to: c.to, subject, text: body });
    return { ok: true };
  }catch(e){ return { ok: false, error: e.message }; }
}

/* ---------------- শিডিউলার ---------------- */
function advanceRepeat(r){
  const d = new Date(r.datetime);
  if(isNaN(d.getTime())) return;
  if(r.repeat === "daily") d.setDate(d.getDate() + 1);
  else if(r.repeat === "weekly") d.setDate(d.getDate() + 7);
  else if(r.repeat === "monthly") d.setMonth(d.getMonth() + 1);
  r.datetime = d.toISOString();
}
async function fire(r){
  const now = Date.now();
  const dueAt = new Date(r.datetime).getTime();
  const missed = !isNaN(dueAt) && dueAt < now - 10 * 60000;
  const lines = [(missed ? "⏰ (মিসড হয়েছিল) " : "🔔 ") + "রিমাইন্ডার: " + (r.title || "")];
  if(r.target) lines.push("👤 " + r.target);
  if(r.message) lines.push("📝 " + r.message);
  const text = lines.join("\n").slice(0, 450);

  const results = [];
  if(state.config.phone && state.config.apikey){
    if(state.config.autoSend){
      const wait = THROTTLE_MS - (now - lastSendAt);
      if(wait > 0){
        console.log("[sched] ⏳ থ্রটল: " + Math.ceil(wait / 1000) + " সেকেন্ড পরে চেষ্টা হবে →", r.title);
        return;
      }
      lastSendAt = Date.now();
      results.push(await sendCallMeBot(text));
    } else {
      results.push({ ok: false, reason: "autoSend-off" });
    }
  }
  if(emailConfig().to) results.push(await sendEmail("🔔 রিমাইন্ডার: " + (r.title || ""), text));

  const anySender = !!state.config.phone || !!emailConfig().to;
  const ok = results.length > 0 && results.every(x => x.ok);
  if(ok){
    if(r.repeat && r.repeat !== "none") advanceRepeat(r);
    else r.done = true;
    r.lastSentAt = new Date().toISOString();
    console.log("[sched] ✅ পাঠানো হয়েছে:", r.title);
  }else{
    r.failedCount = (r.failedCount || 0) + 1;
    console.warn("[sched] ⚠️ ব্যর্থ:", r.title, JSON.stringify(results));
    if(!anySender && r.failedCount === 1) r.done = true; // কোনো পাঠানোর ব্যবস্থাই নেই → ধরে নিই
  }
}
async function checkDue(){
  const now = Date.now();
  for(const r of state.reminders){
    if(r.done || r.sentAt) continue;
    const t = new Date(r.datetime).getTime();
    if(isNaN(t)) continue;
    if(t <= now){ await fire(r); await persist(); }
  }
}

/* ---------------- HTTP API ---------------- */
const app = express();
app.use(express.json({ limit: "1mb" }));
app.use((req, res, next) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type");
  if(req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.get("/", (req, res) => res.type("html").send(
  "<!doctype html><meta charset=utf-8><title>রিমাইন্ডার সার্ভার</title>" +
  "<body style='font-family:sans-serif;text-align:center;padding-top:60px'>" +
  "<h2>🔔 রিমাইন্ডার লাইভ সার্ভার চালু আছে ✅</h2>" +
  "<p>অ্যাপ বন্ধ থাকলেও রিমাইন্ডার এখান থেকে WhatsApp-এ পৌঁছে যাবে।</p>" +
  "<p><a href='/healthz'>/healthz</a></p></body>"
));
app.get("/healthz", (req, res) => res.json({ ok: true, time: new Date().toISOString(), reminders: state.reminders.length, dryRun: DRY_RUN }));

app.get("/api/reminders", (req, res) => res.json({ reminders: state.reminders, config: state.config }));

app.post("/api/sync", async (req, res) => {
  try{
    const { config, ops } = req.body || {};
    if(config && typeof config === "object") state.config = { ...state.config, ...config };
    if(Array.isArray(ops)){
      for(const op of ops){
        if(!op || !op.reminder) continue;
        if(op.op === "delete"){
          state.reminders = state.reminders.filter(r => r.id !== op.reminder.id);
        }else if(op.op === "upsert"){
          const i = state.reminders.findIndex(r => r.id === op.reminder.id);
          if(i >= 0) state.reminders[i] = op.reminder;
          else state.reminders.push(op.reminder);
        }
      }
    }
    await persist();
    res.json({ ok: true, reminders: state.reminders, config: state.config });
  }catch(e){ res.status(500).json({ ok: false, error: e.message }); }
});

app.post("/api/test", async (req, res) => {
  try{
    const { config, text } = req.body || {};
    if(config) state.config = { ...state.config, ...config };
    await persist();
    const t = text || "🔔 টেস্ট! রিমাইন্ডার লাইভ সার্ভার সফলভাবে কাজ করছে।";
    const r1 = state.config.phone && state.config.apikey
      ? await sendCallMeBot(t)
      : { ok: false, reason: "whatsapp-not-configured" };
    res.json({ ok: r1.ok, result: r1 });
  }catch(e){ res.status(500).json({ ok: false, error: e.message }); }
});

app.listen(PORT, async () => {
  await load();
  await persist();
  console.log("🔔 রিমাইন্ডার লাইভ সার্ভার চালু — পোর্ট " + PORT + (DRY_RUN ? " [DRY_RUN মোড — আসল মেসেজ যাবে না]" : ""));
  console.log("📡 রিমাইন্ডার: " + state.reminders.length + "টি");
  setInterval(checkDue, 30000); // প্রতি ৩০ সেকেন্ডে চেক
  checkDue();
});
