# AnkiVocab - Cloud-Synced & Offline-First Vocabulary Flashcard App

An Anki-inspired vocabulary learning PWA hosted on **GitHub Pages** and backed by **Supabase** for automatic phone ↔ computer synchronization and offline studying.

---

## 🚀 Setup & Deployment Guide

### Step 1: Configure Supabase (Cloud Database & Auth)

1. Go to [Supabase](https://supabase.com) and create a free project.
2. Open **SQL Editor → New Query**:
   - **New setup**: run [`supabase_setup.sql`](supabase_setup.sql) (creates `cards`, `folders`, `card_folders`, RLS policies, grants, and Realtime).
   - **Existing setup upgrading to folders**: run [`supabase_folders_migration.sql`](supabase_folders_migration.sql).
3. Go to **Project Settings → API** and copy:
   - **Project URL**
   - **anon / publishable public key**
4. Open [`config.js`](config.js) and fill in your values:
   ```js
   window.ANKI_CONFIG = {
     SUPABASE_URL: "https://your-project-id.supabase.co",
     SUPABASE_ANON_KEY: "your-publishable-or-anon-key"
   };
   ```
5. **Required for Username Login**: Go to Supabase **Authentication → Providers → Email** — keep **Enable Email provider = ON**, and turn **OFF** **Confirm email**, so username-only sign-ups log in immediately without an email inbox.

### Step 2: Publish on GitHub Pages

1. Create a new public repository on GitHub and push this folder to your branch (`main` or `master`).
2. In your GitHub repository, go to **Settings → Pages**:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` (or `master`) / `/ (root)` → click **Save**.
3. In Supabase **Authentication → URL Configuration**, add your GitHub Pages URL (`https://<your-username>.github.io/<your-repo>/`) to **Site URL** and **Redirect URLs**.
4. Open your GitHub Pages URL on both your computer and phone, sign in with the same username & password, and install it to your mobile home screen as a PWA.

---

## 🌟 Key Features

- **Multi-Level Folders & Exam Scope Selection**:
  - Create nested folders inside **Word List** (e.g., `課本 / Unit 1`, `多益單字書`).
  - Words can belong to multiple folders simultaneously while sharing one mastery level.
  - Check any combination of folders (with automatic tri-state parent/child checkboxes) or `📂 未分類` to customize your **🎯 考試範圍** and live statistics.
  - Deleting a folder safely preserves all words (orphaned words return to `📂 未分類`).
- **Tinder-Style Swipe Rating (Anytime on Front or Back)**:
  - **Swipe Left (←)**: 🔴 Level 1 — Unfamiliar (不熟悉)
  - **Swipe Up (↑)**: 🟡 Level 2 — Familiar (已熟悉)
  - **Swipe Right (→)**: 🟢 Level 3 — Mastered (已掌握)
  - **Tap Card / Space**: 3D flip between English and Chinese.
- **Smart Priority Ordering & Shuffle**:
  - **🧠 Smart**: Prioritizes Unfamiliar → Familiar → Mastered, oldest/never-reviewed first, and fewest reviews first.
  - **🔀 Shuffle**: Randomizes the current deck on demand.
- **Batch Organization & Single-Word Add/Edit**:
  - Click **➕ Add Word** to add individual cards with folder tags, or use checkboxes inside **Word List** to batch-assign/remove folders.
- **Client-Side CSV Import (with Optional `folder` Column)**:
  - Supports `english_vocabs,chinese_translation` and an optional `folder` column (e.g. `課本/Unit 1;多益單字書` automatically creates nested folders and links cards).
  - Supports UTF-8 / GBK encoding and preserves existing mastery progress on duplicate words.
- **Offline-First & PWA Support**:
  - Installable to iOS/Android home screens (`manifest.json` + `sw.js`).
  - Caches cards, folders, and links in `localStorage` and queues offline edits/ratings/imports for automatic cloud sync upon reconnection.
