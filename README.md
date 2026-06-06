# AR Memory Palace

A WebXR augmented-reality app that helps you build a **memory palace** in your physical space. Speak a word or phrase to place AI-generated 3D icons anchored in the room, then switch to **Recall** mode to test yourself by speaking answers at hidden silhouettes.

The frontend uses **Three.js** (Vite). The backend uses **Flask** with **Whisper** (speech-to-text), **SDXL-Turbo** (image generation), and **rembg** (background removal).

## Requirements

| Component | Notes |
|-----------|--------|
| **Node.js** | 18+ recommended (for Vite) |
| **Python** | 3.9+ (macOS `python3` is often **3.9.6** from Apple/Xcode CLI tools) |
| **ffmpeg** | Required by Whisper — see [Platform notes](#platform-notes-macos--windows) |
| **GPU (optional)** | macOS Apple Silicon: MPS; Windows/Linux + NVIDIA: CUDA; CPU works but is slow |
| **AR device** | WebXR AR with `hit-test` and `anchors` (e.g. Meta Quest browser) |
| **HTTPS for AR** | WebXR on headsets needs a secure origin; use the tunnel workflow below for local dev |

**Disk & network:** The first backend start downloads models from Hugging Face (Whisper `base`, `stabilityai/sdxl-turbo`, rembg `isnet-general`). Allow several GB of free space and a stable connection.

## Platform notes (macOS & Windows)

The Quest + cloudflared workflow is the same on both systems. Differences are mostly how you install tools and activate the Python venv.

| Task | macOS | Windows |
|------|--------|---------|
| **Terminal** | Terminal.app, iTerm, or VS Code integrated terminal | **PowerShell** or **Command Prompt** (VS Code terminal is fine) |
| **Python command** | `python3` (often 3.9.x, e.g. `3.9.6`) | Often `py -3.9` / `py -3.10` or `python` (install from [python.org](https://www.python.org/downloads/) and check **“Add python.exe to PATH”**) |
| **Activate venv** | `source .venv/bin/activate` | `.venv\Scripts\activate` |
| **Run backend** | `python server.py` (with venv active) or `.venv/bin/python server.py` | `python server.py` (with venv active) or `.venv\Scripts\python.exe server.py` |
| **ffmpeg** | `brew install ffmpeg` | `winget install ffmpeg` or `choco install ffmpeg`, or add a build from [ffmpeg.org](https://ffmpeg.org/download.html) to your `PATH` |
| **HTTPS tunnel** | `npx cloudflared tunnel …` (no separate install; first run downloads the CLI via npm/npx) | Same — run `npx cloudflared tunnel --url http://localhost:5173` |
| **GPU for PyTorch** | Apple Silicon → **MPS** (automatic if MPS is available) | NVIDIA GPU → install a **CUDA** PyTorch build from [pytorch.org](https://pytorch.org) if `pip install -r requirements.txt` does not detect your GPU |
| **One-command dev** | `npm run dev:all` | `npm run dev:all:win` (uses `.venv\Scripts\python.exe`) |

**Windows tips**

- Use **three separate terminal windows** (Option A below) if anything fails to start; it is easier to see which process errored.
- If `python` is not found, try `py -3.9 -m venv .venv` (or `py -3.10`) and the same launcher after activating the venv.
- Allow **Python** and **Node** through Windows Firewall when prompted (Flask on port 3000, Vite on 5173).
- First-time `pip install` can take a long time on Windows; keep the machine awake and on power.

**macOS tips**

- Check your interpreter with `python3 --version` — Apple’s CLI tools often ship **3.9.6**; that version works for this project.
- `npm run dev:all` expects `.venv/bin/python` to exist (create the venv in step 2 first).
- On Apple Silicon, PyTorch should use **MPS** without extra steps in most cases.

## Quick start

### 1. Clone and install frontend dependencies

```bash
git clone https://github.com/Mars3397/ar-palace.git
cd ar-palace
npm install
```

That installs the frontend tooling (`vite`, `concurrently`, etc.). You do **not** need to install Cloudflare Tunnel separately — the dev scripts call `npx cloudflared`, which fetches the tunnel binary on first use (keep internet on the first time you start Terminal 3 or `dev:all`).

### 2. Python virtual environment and backend dependencies

**macOS / Linux:**

```bash
python3 --version   # often 3.9.6 on macOS
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

**Windows (PowerShell):**

```powershell
py -3.9 -m venv .venv
# If `py` is not available, try: python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

On **Apple Silicon**, PyTorch should pick up **MPS** automatically. On **Windows with an NVIDIA GPU**, install the matching **CUDA** wheel from [pytorch.org](https://pytorch.org) if image generation stays on CPU or fails. CPU-only on Windows is supported but slow.

### 3. Run the app (development)

You need **three processes** for local dev on a Quest: the API server (port **3000**), the Vite dev server (port **5173**, which proxies `/api` to the backend), and an HTTPS tunnel via **`npx cloudflared`** so the headset can load the app over `https://….trycloudflare.com`.

**Option A — three terminals (recommended):**

macOS / Linux:

```bash
# Terminal 1 — backend
source .venv/bin/activate
python server.py

# Terminal 2 — frontend
npm run dev

# Terminal 3 — HTTPS tunnel
npx cloudflared tunnel --url http://localhost:5173
```

Windows (PowerShell — open three windows):

```powershell
# Terminal 1 — backend
.venv\Scripts\activate
python server.py

# Terminal 2 — frontend
npm run dev

# Terminal 3 — HTTPS tunnel
npx cloudflared tunnel --url http://localhost:5173
```

In **Terminal 3**, cloudflared prints a URL like `https://xxx-xxx-xxx-xxx.trycloudflare.com`. Copy it and open it in the **Quest browser** — fastest via **Send link** in the desktop **Meta Quest Developer Hub**; you can also paste the URL on the headset. Do not use `http://localhost:5173` on the Quest — WebXR requires HTTPS.

Wait until the backend logs `All models loaded successfully. Server is ready.` before placing objects (first launch can take several minutes).

**Option B — one command (all three in one terminal):**

macOS / Linux:

```bash
npm run dev:all
```

Windows:

```powershell
npm run dev:all:win
```

This runs Flask on `http://localhost:3000`, Vite on `http://localhost:5173`, and `cloudflared tunnel --url http://localhost:5173`. Create the `.venv` in step 2 before running this.

In that terminal, cloudflared prints a URL like `https://xxx-xxx-xxx-xxx.trycloudflare.com`. Copy it and open it in the **Quest browser** — fastest via **Send link** in the desktop **Meta Quest Developer Hub**; you can also paste the URL on the headset.

### 4. Enter AR

1. Open the `https://….trycloudflare.com` URL from cloudflared in the Quest browser.
2. Tap **Enter AR** (WebXR).
3. Read the in-scene intro panel, then pull the **right trigger** to dismiss it.

## Usage (controllers)

| Mode | Action |
|------|--------|
| **Create** | Aim at a surface, **hold right trigger**, speak the item name. An icon is generated and anchored where you aimed. |
| **Create** | **Hold right grip** and aim the red laser at an object to delete it. |
| **Recall** | Press **A** on the right controller to toggle modes. |
| **Recall** | Aim the green laser at a glowing silhouette, **hold right trigger**, and speak your guess (fuzzy matching is enabled). |


## Project layout

```
ar-palace/
├── index.html          # App shell
├── server.py           # Flask API: transcribe + generate image
├── requirements.txt    # Python dependencies
├── package.json        # Node scripts and Three.js
├── vite.config.js      # Dev server + /api → localhost:3000
└── src/
    ├── main.js         # WebXR scene, recording, API calls
    ├── audio.js        # Mode transition sounds
    ├── ui.js           # HUD and intro panel
    ├── shaders.js      # Recall glow effects
    └── utils.js        # localStorage + fuzzy match
```

## API

**`POST /api/transcribe`** (multipart form)

| Field | Description |
|-------|-------------|
| `audio` | Recorded audio file (WebM from the browser) |
| `mode` | `create` (default) — transcribe, generate PNG, return base64 image; `recall` — transcribe only |

**Create response:** `{ "text": "...", "image": "<base64 PNG>" }`  
**Recall response:** `{ "text": "..." }`

## Troubleshooting

**All platforms**

- **Whisper / ffmpeg errors** — Install ffmpeg and ensure `ffmpeg -version` works in the same terminal where you run `server.py`.
- **Slow or OOM on image generation** — Use a GPU (MPS on Mac, CUDA on Windows); CPU uses float32 and is much slower.
- **AR button missing or session fails** — Use the `https://….trycloudflare.com` URL, a WebXR-capable browser, and a device that supports `hit-test` and `anchors`.
- **API errors in the headset** — Confirm `server.py` is running on the PC and you opened the **cloudflared** URL (Vite proxies `/api` to port 3000). Do not open `http://localhost:3000` directly on the Quest.
- **Models re-download** — Hugging Face cache is under your user profile; avoid deleting it between runs unless you intend to re-fetch.

**macOS**

- **`npm run dev:all` fails on Python** — Create `.venv` and install `requirements.txt` so `.venv/bin/python` exists.

**Windows**

- **`npm run dev:all` / `dev:all:win` fails** — Use Option A (three terminals) with `.venv\Scripts\activate` and `python server.py`.
- **`python` / `pip` not recognized** — Reinstall Python with “Add to PATH”, or use `py -3.9` / `py -3.10` instead of `python3`.
- **PowerShell blocks scripts** — Activating the venv is usually fine; if needed, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once in an admin PowerShell.
- **Port already in use** — Close other apps using port 3000 or 5173, or stop leftover `python` / `node` processes in Task Manager.
- **Firewall / antivirus** — Allow local connections for Python and Node on ports 3000 and 5173.
