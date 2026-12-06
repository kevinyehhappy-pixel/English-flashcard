# AnkiVocab - Cloud-Synced Vocabulary Flashcard App

An Anki-inspired vocabulary learning web application hosted on **GitHub Pages** and backed by **Supabase** for automatic phone ↔ computer synchronization.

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
5. *(Optional)* In Supabase **Authentication → Providers → Email**, if you don't want to verify emails when registering on your own app, you can turn off **Confirm email**.

### Step 2: Publish on GitHub Pages

1. Create a new public repository on GitHub.
2. Push this folder to the `main` branch:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: GitHub Pages + Supabase sync"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
3. In your GitHub repository, go to **Settings → Pages**:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` / `/ (root)` → click **Save**.
4. In Supabase **Authentication → URL Configuration**, add your GitHub Pages URL (`https://<your-username>.github.io/<your-repo>/`) to **Site URL** and **Redirect URLs**.
5. Open your GitHub Pages URL on both your computer and phone, sign in with the same account, and your vocabulary deck & mastery progress will sync automatically.

---

## 🌟 Key Features

- **Cross-Device Cloud Sync**: Automatic real-time sync between phone and computer via Supabase Auth + PostgreSQL + Realtime.
- **3D Flip Flashcard**: English vocabulary with Web Speech API pronunciation (🔊) on the front; Chinese translation and review counter on the back.
- **3-Level Memory Evaluation**:
  - 🔴 **Level 1: Unfamiliar (不熟悉)** `<Key: 1>`
  - 🟡 **Level 2: Familiar (已熟悉)** `<Key: 2>`
  - 🟢 **Level 3: Mastered (已掌握)** `<Key: 3>`
- **Client-Side CSV Import**: Drag & drop `.csv` files (`english_vocabs,chinese_translation`) with UTF-8 / GBK support and automatic deduplication.
- **Word List Manager**: Instant search and delete controls.
