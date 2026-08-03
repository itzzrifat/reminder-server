# 🌐 লাইভ সার্ভার — কীভাবে ফ্রিতে চালু করবেন

এই সার্ভারটিই আপনার রিমাইন্ডারকে **লাইভ** করে: অ্যাপ/ফোন বন্ধ থাকলেও সময় হলে এটি নিজেই
CallMeBot দিয়ে WhatsApp-এ মেসেজ পাঠিয়ে দেবে। **কোনো রিমাইন্ডার মিস হবে না।**

## 📁 ফাইলগুলো
| ফাইল | কাজ |
|---|---|
| `server.js` | মূল সার্ভার — API + শিডিউলার (প্রতি ৩০ সেকেন্ডে চেক) |
| `package.json` | ডিপেন্ডেন্সি (express, nodemailer) |
| `render.yaml` | Render-এ এক ক্লিক ডিপ্লয় কনফিগ |
| `Dockerfile` | যেকোনো প্ল্যাটফর্মে ডিপ্লয় করার জন্য |
| `.env.example` | সব এনভায়রনমেন্ট ভেরিয়েবলের নমুনা |

---

## 🚀 উপায় ১: Render.com (ফ্রি — সবচেয়ে সহজ)

**ধাপ ১ — GitHub-এ ফাইল দিন:**
1. [github.com](https://github.com) → **New repository** → নাম দিন যেমন `reminder-server`
2. কম্পিউটারে ফোল্ডার খুলে:
   ```bash
   git init
   git add .
   git commit -m "reminder server"
   git branch -M main
   git remote add origin https://github.com/আপনার-নাম/reminder-server.git
   git push -u origin main
   ```
   (ফাইল আপলোড করার সহজ উপায়: GitHub-এ **"uploading an existing file"** — পুরো `server` ফোল্ডারের ফাইলগুলো টেনে দিলেই হবে!)

**ধাপ ২ — Render-এ ডিপ্লয়:**
1. [render.com](https://render.com) → Google দিয়ে সাইন আপ করুন (ফ্রি)
2. **New +** → **Web Service** → আপনার GitHub রিপো খুঁজে **Connect**
3. `render.yaml` থাকায় কনফিগ অটো হয়ে যাবে — **Create Web Service** চাপুন
4. ২–৩ মিনিট পর আপনার URL তৈরি হবে: `https://reminder-live-server.onrender.com` 🎉

**ধাপ ৩ — UptimeRobot দিয়ে জাগিয়ে রাখুন (ফ্রি টিয়ার ঘুমিয়ে যায়!):**
1. [uptimerobot.com](https://uptimerobot.com) → **Add New Monitor** (ফ্রি ৫০টা)
2. Type: **HTTPS**, URL: `https://আপনার-সাইট.onrender.com/healthz`, Interval: **৫ মিনিট**
3. এতে সার্ভার কখনো ঘুমাবে না — রিমাইন্ডার সবসময় সময়মতো যাবে!

**ধাপ ৪ — অ্যাপে সার্ভার URL বসান:**
1. অ্যাপ খুলুন → **⚙️ সেটিংস** → **🌐 লাইভ সার্ভার** অংশ
2. সার্ভার URL লিখুন: `https://আপনার-সাইট.onrender.com` → **পরীক্ষা** চাপুন
3. **✅ সংযুক্ত** দেখালেই হয়ে গেছে! এরপর **সিঙ্ক** চাপুন — সব রিমাইন্ডার সার্ভারে চলে যাবে

---

## 🚀 উপায় ২: Railway / Fly.io / VPS
- **Railway:** [railway.app](https://railway.app) → New Project → Deploy from GitHub → একই ফাইল
- **Fly.io:** `flyctl launch` (Dockerfile আছে) — [fly.io](https://fly.io)
- **VPS (সবচেয়ে নির্ভরযোগ্য):** যেকোনো VPS-এ:
  ```bash
  git clone আপনার-রিপো
  cd reminder-server && npm install
  npm install -g pm2
  pm2 start server.js
  ```
  তারপর Nginx/Caddy দিয়ে HTTPS। (প্রায় $4-5/মাস)

---

## 📡 ডেটা কোথায় থাকে? (গুরুত্বপূর্ণ!)
- **Render ফ্রি টিয়ারে** ফাইল সিস্টেম স্থায়ী নয় — রিস্টার্টে `data.json` মুছে যেতে পারে
- **সমাধান:** [upstash.com](https://console.upstash.com) → ফ্রি **Redis** বানান → Render-এর
  **Environment**-এ `UPSTASH_REDIS_REST_URL` ও `UPSTASH_REDIS_REST_TOKEN` বসান
  (কোডে অটো সাপোর্ট আছে ✅)
- অথবা অ্যাপে সিঙ্ক বাটন চাপলেই রিমাইন্ডার আবার সার্ভারে চলে যায় — তাই ডেটা হারালেও ভয় নেই

## ⚙️ এনভায়রনমেন্ট ভেরিয়েবল
Render → আপনার Web Service → **Environment** ট্যাবে বসান:

| ভেরিয়েবল | কী করে |
|---|---|
| `DRY_RUN` | `1` = টেস্ট মোড (আসল মেসেজ যায় না) |
| `CALLMEBOT_PHONE`, `CALLMEBOT_APIKEY` | ঐচ্ছিক — না দিলে অ্যাপের সেটিংস থেকেই যাবে |
| `SMTP_HOST/USER/PASS/TO` | ঐচ্ছিক — ইমেইল রিমাইন্ডার পাঠাতে |
| `UPSTASH_REDIS_REST_URL/TOKEN` | ঐচ্ছিক — স্থায়ী ডেটা |

## 🧪 লোকাল টেস্ট (কম্পিউটারে)
```bash
cd server
npm install
DRY_RUN=1 npm start        # আসল মেসেজ ছাড়া টেস্ট (লগে দেখাবে)
# তারপর:  curl http://localhost:3000/healthz
```
DRY_RUN ছাড়া চালাতে `DRY_RUN=0 npm start` — তখন সত্যিকারের WhatsApp মেসেজ যাবে।

## 💡 মনে রাখবেন
- CallMeBot ফ্রি API **শুধু আপনার নিজের নম্বরেই** পাঠায় (ব্যক্তিগত ব্যবহার)
- WhatsApp মেসেজ পেতে ফোনে ইন্টারনেট + WhatsApp চালু থাকতে হবে
- CallMeBot-এর লিমিট: মিনিটে ~১টা মেসেজ (সার্ভার অটো থ্রটল করে)
- মেসেজ না পেলে Render-এর লগ দেখুন — `[sched]` লাইন থেকে সমস্যা বোঝা যাবে
