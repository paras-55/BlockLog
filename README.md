# BlockLog

**BlockLog** is a lightweight, zero-dependency Progressive Web App (PWA) for tracking daily habits in a month-wise consistency grid and plotting body weight changes over time. It works offline out of the box and supports optional cross-device sync using a private GitHub Gist.

---

## Features

- **Month-Wise Habit Matrix:** View an entire month at a glance with activities pinned on the left, numbered dates across the top, and interactive daily completion blocks.
- **Live Progress Metrics:** Tracks today's completion percentage, your active daily streak, and overall monthly consistency automatically.
- **Daily Weight Trend Graph:** Log daily weight entries (`kg`)—including backdated entries—and visualize progress across `30D`, `90D`, or `ALL` time on an interactive point-and-line graph with latest weight and net change badges.
- **Serverless Cross-Device Sync:** Connect a GitHub Personal Access Token (`gist` scope) and Secret Gist ID to keep your habits, streaks, and weight logs synced between your laptop and phone with no backend server required.
- **Offline-First PWA:** Installable on iOS, Android, and desktop browsers with local caching via a service worker (`sw.js`).

---

## Project Structure

```text
├── index.html      # Application markup, layout styles, SVG weight graph, and Gist sync logic
├── manifest.json   # PWA manifest for mobile and desktop installation
├── sw.js           # Service worker for offline caching
└── icon.png        # App icon
```

---

## Quick Start

### 1. Run Locally
Clone the repository and open `index.html` in any modern browser (or serve the folder with any static server):

```bash
git clone [https://github.com/](https://github.com/)<your-username>/<your-repo-name>.git
cd <your-repo-name>
```

### 2. Deploy on GitHub Pages
1. Push your files to a GitHub repository.
2. Open **Settings → Pages** in your repository.
3. Under **Source**, choose **Deploy from a branch**, select `main` and `/ (root)`, then click **Save**.
4. Open your published GitHub Pages URL on your laptop, or install it to your phone's home screen via **Share → Add to Home Screen** (iOS) or **Install App** (Android/Chrome).

---

## Multi-Device Sync Setup (Optional)

By default, **BlockLog** stores all entries locally in your browser's `localStorage`. To sync across devices:

1. Go to [gist.github.com](https://gist.github.com) and create a **Secret Gist** with a file named `consistency-data.json` containing `{}`.
2. Copy the **Gist ID** from the URL (the alphanumeric string after your username).
3. Go to **GitHub Settings → Developer settings → Personal access tokens** and generate a token with the **`gist`** scope enabled.
4. Open **Sync Setup** in the bottom-right corner of **BlockLog**, paste your token and Gist ID, and click **Save & Sync**.

---

## Data Format

BlockLog stores all state in a single JSON structure (`consistency-data.json`):

```json
{
  "tasks": [
    { "id": "t1", "label": "Code / build 90m" },
    { "id": "t2", "label": "Workout / 10k steps" }
  ],
  "history": {
    "2026-12-15": ["t1", "t2"]
  },
  "weights": {
    "2026-12-15": 72.4
  }
}
```

---

## License

MIT
