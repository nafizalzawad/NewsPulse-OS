# NewsPulse OS — Simple Operator Manual (Plain-English Guide)

> **Who is this guide for?**  
> Anyone! It is written in simple, everyday English so even an **8th-grade student** can safely run the entire newsroom in about **10 minutes a day** — no coding needed.

---

## 1. What Is NewsPulse OS? (In 30 Seconds)

Think of NewsPulse OS as a **mini digital newsroom run by 5 careful robot helpers** — and **you are the boss**:

```text
  [1. Reader Robot]     Reads real Bangladesh news feeds (Prothom Alo, Daily Star, TBS, etc.)
          │
          ▼
  [2. Fact Checker]     Groups duplicate stories & double-checks every single number (like ৳, %, bps)
          │
          ▼
  [3. Designer Robot]   Draws clean Bangla + English news cards (no broken Bangla letters!)
          │
          ▼
  [4. Safety Guard]     Blocks ads on sad/tragedy news & keeps rival brands apart (bKash ≠ Nagad)
          │
          ▼
  [5. Posting Helper]   Waits for YOUR tap, then posts to Facebook, Instagram, and Telegram
```

### The 5 Golden Safety Rules (Already Locked Inside!)

1. **You stay in charge:** Nothing posts automatically in practice mode (Days 1–7). Every post waits for **your** approval.
2. **No ads on sad news:** If a story mentions a death, fire, crash, flood, or disaster, the Safety Guard **automatically removes all sponsor logos**.
3. **No rival brand mix-ups:** A story about **Nagad** will **never** carry a **bKash** logo.
4. **No stolen photos:** The robot only reads **text** from news websites — never steals copyrighted photos.
5. **No surprise bills:** A built-in wallet stops AI tools automatically if daily spending ever hits the cap (**\$5.00/day** in practice mode).

---

## 2. Quick Map of the 5 Studio Screens

Open your web dashboard (example: `https://studio.yourdomain.com`).  
On the left side, you will see **5 buttons**:

| Screen                      | Where to click       | What it does (in plain English)                                                               |
| --------------------------- | -------------------- | --------------------------------------------------------------------------------------------- |
| **1. Newsroom Hub**         | `/app/newsroom`      | **Your main desk.** See waiting news cards, check numbers, edit headlines, approve/reject.    |
| **2. Design DNA Studio**    | `/app/design-studio` | **The art room.** Pick brand colors & preview all 6 social media card sizes at once.          |
| **3. PR Ad-Ops Console**    | `/app/ad-ops`        | **The sponsor room.** Add sponsor logos, block rival words, schedule ads, hit Emergency Stop. |
| **4. Proof-of-Performance** | `/app/pop-reports`   | **The report room.** Download clean PDF & Excel reports to show sponsors what they paid for.  |
| **5. System Health**        | `/app/system`        | **The engine room.** Check if news feeds are working, how much money was spent, & pause all.  |

> **Handy shortcut:** Press **`Ctrl + K`** (Windows) or **`Cmd + K`** (Mac) anywhere to jump to any screen instantly.  
> Look at the top bar to see the live **Bangladesh time (BST)** clock — all ad schedules use Dhaka time.

### Easy Keyboard Keys on the Newsroom Desk (`/app/newsroom`)

You do not even need a mouse to check posts!

| Key       | What it does                                                |
| --------- | ----------------------------------------------------------- |
| **`J`**   | Move **down** to the next post                              |
| **`K`**   | Move **up** to the previous post                            |
| **`A`**   | **Approve** the post (you get **5 seconds** to click Undo!) |
| **`R`**   | **Reject** the post (it asks you to confirm)                |
| **`S`**   | **Strip Ad** — removes the sponsor logo and redraws cleanly |
| **`?`**   | Show this key list on screen                                |
| **`Esc`** | Close any open pop-up box                                   |

---

## 3. What the 3 Colored Badges Mean

Every post waiting for you gets a color sticker:

| Badge               | Meaning                                                                 | What you should do                                            |
| ------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------- |
| 🟢 **TIER 1 READY** | Checked by 2+ news sites, all numbers match, safe happy/normal topic.   | Quick look → tap **Approve** if the card looks good.          |
| 🟡 **TIER 2 SOFT**  | Only 1 news site so far, OR a sponsor's very first post.                | Read carefully + check Bangla letters → **Approve**.          |
| 🔴 **TIER 3 HITL**  | Something risky! Wrong/missing number, sad news, court/politics, error. | **Check the original source link.** Fix, Strip Ad, or Reject. |

---

## 4. Your 10-Minute Daily Routine

### Morning Check (5 minutes)

1. Open **Telegram** on your phone and send **`/status`**.
   - Check that **Renderer** says **🟢 Healthy**.
   - Check that **AI Spend** is way below **\$5.00**.
2. Open **Newsroom Hub** (`/app/newsroom`) — click the **Pending Review** tab.
3. For each post:
   - Read the headline **out loud** — do all Bangla letters look neat and unbroken?
   - Look at the right side (**Fact-Audit Panel**) — are all numbers **green**?
   - If you aren't sure, click the **original source link** (Prothom Alo / Daily Star / TBS) to compare in 5 seconds.
   - If there's a sponsor logo on a sad story, click **Strip Ad**.
   - Tap **`A`** (Approve) or **`R`** (Reject).

### Afternoon Check (3 minutes)

1. Check **Telegram** for any new approval cards. Tap the buttons right from your phone!
2. Peek at **System Health** (`/app/system`):
   - Make sure no news source shows **3 or more failures** in red.
   - Make sure no social account says **`NEEDS_REAUTH`**.

### Night Check (2 minutes)

1. Send **`/pending`** in Telegram to make sure zero urgent **🔴 TIER 3** stories are stuck overnight.
2. Check today's spending in `/app/system` — it should be well under **\$5.00**.
3. Done! You can close your laptop and sleep.

---

## 5. Using the Telegram Bot on Your Phone

Whenever a new card is ready, the bot sends you a picture with **4 simple buttons** underneath:

| Button                   | What happens when you tap it                                                    |
| ------------------------ | ------------------------------------------------------------------------------- |
| **Approve & Publish**    | Approves the post and puts it in line to publish (spaced **35 minutes** apart). |
| **Strip Ad & Re-render** | Removes any sponsor logo right away and sends you back a brand-new clean card.  |
| **Reject**               | Throws the post away — it will **never** be published.                          |
| **Hold 1h**              | Waits **1 hour** before asking or posting again.                                |

### Commands You Can Type to the Bot

| Type this in Telegram  | What it does                                                              |
| ---------------------- | ------------------------------------------------------------------------- |
| `/status`              | Shows robot health, memory, today's spending, waiting jobs, and live ads. |
| `/pending`             | Counts how many Green, Yellow, and Red posts are waiting for you.         |
| `/pause_sponsor bKash` | **STOP a sponsor immediately!** Removes bKash from every waiting draft.   |
| `/pause_all`           | **BIG FREEZE:** Stops ALL publishing to Facebook, Instagram, & Telegram.  |
| `/resume_all`          | **UNFREEZE:** Turns publishing back on when everything is fixed.          |

> **Security note:** The bot ONLY obeys the owner Telegram User ID listed in `ALLOWED_TELEGRAM_OPERATOR_IDS`. If a stranger messages your bot, it silently ignores them!

---

## 6. How to Manage Sponsors & Reports (No Guessing)

### Adding or Checking a Sponsor (`/app/ad-ops`)

1. **Advertisers tab:** Add the company name (like `bKash`) and type **rival words** in both English (`Nagad`, `Rocket`) and Bangla (`নগদ`, `রকেট`).
   - Use the **Test Firewall Simulator** box! Paste any headline like `"নগদের নতুন ঘোষণা"` — it instantly shows **BLOCKED** for `bKash`!
2. **Creative Kits tab:** Upload the sponsor's SVG logos (one for dark cards, one for light LinkedIn cards, one plain mono version).
   - The app automatically blocks unsafe logo files and checks readability before turning on **WCAG Verified**.
3. **Flight Calendar tab:** Pick the start and end dates in **Dhaka time (BST)**, the **Share of Voice** split (like `60%` bKash / `40%` City Bank), and the daily post limit.
4. **Kill Switch:** If a sponsor asks to stop right now, either type `/pause_sponsor <name>` in Telegram **or** click the red Emergency Pause button here. Every waiting draft strips their logo in **under 5 seconds**.

### Sending Proof Reports to a Sponsor (`/app/pop-reports`)

1. Pick the sponsor, campaign, and date range (Dhaka time).
2. Check the big numbers at the top: **Posts Delivered**, **Reach**, **Impressions**, **Engagements**, and **Effective CPM**.
3. Click **Export PDF** for a nice multi-page presentation (with crisp Bangla text and card pictures).
4. Click **Export CSV** for an Excel spreadsheet (Bangla text displays cleanly — no garbled symbols!).

### Changing Brand Colors (`/app/design-studio`)

1. Edit colors or fonts on the left side.
2. Watch the **6 card previews** update automatically on the right.
3. If a color is too hard to read (low contrast), the **Save/Publish button stays locked** so you can't accidentally make ugly unreadable cards!
4. Click **Publish** to save a new version (like `2.4.1`). Don't like it? Click **Rollback** to snap back to the old version in **1 click**.

---

## 7. Big Red Emergency Playbook

| Emergency!                                     | Do these exact steps right now                                                                                      |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **A bad or wrong sponsor logo showed up**      | 1. Type `/pause_sponsor <name>` in Telegram. 2. Wait 5 seconds. 3. Check waiting cards in `/app/newsroom`.          |
| **A sad/tragedy story has an ad on it**        | Tap **Strip Ad & Re-render** (or press **`S`** in Newsroom Hub). The post immediately turns ad-free.                |
| **Something weird is happening everywhere**    | Type **`/pause_all`** in Telegram right away. Nothing else can post until you figure it out and type `/resume_all`. |
| **Spending hit \$5.00 today**                  | Don't panic — the wallet stopped AI automatically! Check `/app/system` tomorrow or ask a developer to check logs.   |
| **A post has a wrong number (ex: 5% vs 0.5%)** | Click **Reject** (press **`R`**) or open **Quick Edit** inside `/app/newsroom`, fix the number, and re-render.      |

---

## 8. First-Time Setup Checklist (Before Day 1)

Ask a grown-up or developer to help with the one-time accounts, and check off each box as you go:

- [ ] **Step 1 — Create accounts:** Supabase (database), Cloudflare R2 (photo/card storage — 1 public bucket + 1 private backup bucket), Vercel (dashboard website), and 1 small Linux VPS server (4–8 GB RAM, about \$10–\$20/month).
- [ ] **Step 2 — Copy settings file:** Copy `.env.beta.template` to `.env` and fill in your real keys. **Never share `.env` or upload it to GitHub!**
- [ ] **Step 3 — Set up the database:** Apply migrations `0001` through `0007` and run `seed-solo-beta.ts` (adds 1 test brand, 8 Bangladesh news feeds, and 2 fake practice sponsors: bKash 60% / City Bank 40%).
- [ ] **Step 4 — Connect test pages ONLY:** For your first 14 days, only turn on a **private test Facebook Page**, **private test Instagram**, and **private test Telegram Channel**. Leave LinkedIn, X, and Video Reels **OFF**.
- [ ] **Step 5 — Run the 14-day practice check:**
  - **Days 1–7:** Approve **every single post yourself** (`auto_publish_tier1_enabled = false`).
  - **Days 8–14:** Try exporting a sponsor PDF/CSV report and test `/pause_sponsor bKash` once.
  - Only go live to the real public when you have **0 tragedy ad leaks**, **0 rival brand mix-ups**, and **0 broken Bangla letters** for 14 days straight!

_(For the technical commands behind Step 1–5, open [`infra/production/DEPLOYMENT_RUNBOOK.md`](../infra/production/DEPLOYMENT_RUNBOOK.md) and [`docs/SOLO_BETA_GO_LIVE_PLAYBOOK.md`](SOLO_BETA_GO_LIVE_PLAYBOOK.md).)_

---

## 9. Simple Fix-It Table ("If You See X → Do Y")

| If you see this...                       | It probably means...                               | Do this...                                                                    |
| ---------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------- |
| **`Renderer: 🔴 Degraded`** in Telegram  | The card-drawing helper restarted or is busy.      | Wait 1 minute and send `/status` again. If still red, restart Docker on VPS.  |
| **A news feed shows `3+ failures`**      | That news website changed layout or blocked us.    | Open `/app/system` → click **Test Fetch Now**. Mute it if that site is down.  |
| **A social account says `NEEDS_REAUTH`** | Facebook/Instagram login token expired.            | Open `/app/system` and reconnect the account (takes 2 minutes).               |
| **A post didn't publish immediately**    | Anti-spam timer is waiting **35 minutes**.         | Totally normal! It protects your page from looking like spam.                 |
| **Save button is grey in Design Studio** | Text color is too hard to read against background. | Pick a brighter text color or darker background until contrast passes **AA**. |
| **A card has no photo (just bold text)** | No copyright-safe photo matched the story.         | Totally normal! That's **Pure Typographic Mode** — zero copyright risk.       |
| **A job failed in Dead-Letter Queue**    | A temporary internet glitch happened 3+ times.     | Open `/app/system` → check the error message → click **Retry**.               |

---

## 10. Small Dictionary (Big Words Made Simple)

- **BST (Bangladesh Standard Time):** Dhaka clock time (UTC+6). All ad schedules and daily caps reset at midnight Dhaka time.
- **Conjunct (_juktoborno_):** Joined Bangla letters like **ক্ষ**, **ন্ত্র**, **দ্ব**. NewsPulse uses Linux HarfBuzz so they never break apart.
- **Corroboration:** How many different news sites confirmed the same story (2+ is way safer than 1!).
- **DLQ (Dead-Letter Queue):** The "stuck letters" tray for jobs that failed several times so nothing vanishes silently.
- **HITL (Human-In-The-Loop):** Fancy way of saying **"a real person (you!) checks it before it posts."**
- **PoP Report (Proof-of-Performance):** A PDF or spreadsheet proving to a sponsor that their paid ads actually went live.
- **RLS (Row-Level Security):** Digital padlocks in the database so Team A can **never** peek at Team B's private data.
- **SoV (Share of Voice):** How sponsors split slots — for example `60%` bKash and `40%` City Bank means out of 10 sponsored posts, bKash gets ~6 and City Bank gets ~4.
- **SVG:** A sharp logo file that never gets blurry when zoomed in.
- **Token Version:** A numbered snapshot of your brand colors (like `2.4.0`), so you can always jump back to an older look in 1 click.
