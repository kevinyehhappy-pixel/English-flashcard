# AnkiVocab - Cloud-Synced & Offline-First Vocabulary Flashcard App

An Anki-inspired vocabulary learning PWA hosted on **GitHub Pages** and backed by **Supabase** for automatic phone ↔ computer synchronization and offline studying.

---

## 🚀 Setup & Deployment Guide

### Step 1: Configure Supabase (Cloud Database & Auth)

1. Go to [Supabase](https://supabase.com) and create a free project.
2. Open **SQL Editor → New Query**, paste the contents of [`supabase_setup.sql`](supabase_setup.sql), and click **Run**.
   - This creates the `cards` table, enables Row Level Security (RLS), and activates Realtime sync.
3. Go to **Project Settings → API** and copy:
   - **Project URL**
   - **anon public key**
4. Open [`config.js`](config.js) and fill in your values:
   ```js
   window.ANKI_CONFIG = {
     SUPABASE_URL: "https://your-project-id.supabase.co",
     SUPABASE_ANON_KEY: "your-anon-public-key"
   };
   ```
5. **Required for Username Login**: Go to Supabase **Authentication → Providers → Email** and turn **OFF** **Confirm email**, so username-only sign-ups log in immediately without an email inbox.

### Step 2: Publish on GitHub Pages

1. Create a new public repository on GitHub.
2. Push this folder to the `main` branch:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: GitHub Pages + Supabase sync + PWA"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
3. In your GitHub repository, go to **Settings → Pages**:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` / `/ (root)` → click **Save**.
4. In Supabase **Authentication → URL Configuration**, add your GitHub Pages URL (`https://<your-username>.github.io/<your-repo>/`) to **Site URL** and **Redirect URLs**.
5. Open your GitHub Pages URL on both your computer and phone, sign in with the same account, and install it to your mobile home screen as a PWA.

---

## 🌟 Key Features

- **Tinder-Style Swipe Rating (Anytime on Front or Back)**:
  - **Swipe Left (←)**: 🔴 Level 1 — Unfamiliar (不熟悉)
  - **Swipe Up (↑)**: 🟡 Level 2 — Familiar (已熟悉)
  - **Swipe Right (→)**: 🟢 Level 3 — Mastered (已掌握)
  - **Tap Card / Space**: 3D flip between English and Chinese.
- **Smart Priority Ordering & Shuffle**:
  - **🧠 Smart**: Prioritizes Unfamiliar → Familiar → Mastered, oldest/never-reviewed first, and fewest reviews first.
  - **🔀 Shuffle**: Randomizes the current deck on demand.
- **Add & Edit Words**:
  - Click **➕ Add Word** to add individual vocabulary cards anytime, or click **✏️** inside **Word List** to edit existing entries.
- **Offline-First & PWA Support**:
  - Installable to iOS/Android home screens (`manifest.json` + `sw.js`).
  - Caches your deck in `localStorage` and queues ratings, additions, edits, deletions, and CSV imports while offline, syncing automatically to Supabase once back online.
- **Client-Side CSV Import**:
  - Drag & drop `.csv` files (`english_vocabs,chinese_translation`) with UTF-8 / GBK support and automatic deduplication.
