---
name: ios-pwa-web
description: Publish any plain web app (HTML/JS folder) to the web over https and make it open and install from an iPhone/iPad home screen. Covers hosting on GitHub Pages, PWA files (manifest, service worker, icons, iOS meta tags), the iOS CSS fixes, and the install steps. Use when the user wants a web tool to "work on iOS / iPhone", asks for an .ipa or "iOS file" for something that is really a web page, hits "blocked on http / not a secure context", or wants to put a web app on the internet and tap it from the phone. Thai triggers - ทำให้ใช้บน iPhone, ใช้บน ios, ดึงขึ้นเว็บ, ฝากเว็บ https ฟรี, ลงมือถือ. Not for native Swift/Xcode apps and does not change the app's own features.
category: engineering
priority: 3
---

# Put a web app online and open it from iOS

Scope: **hosting + installability only.** Do not touch the app's own features or logic. Everything here wraps the app that already exists.

## Say this up front (limits)

| User wants | Reality |
|---|---|
| App on iPhone from an existing web tool | Safari installs web apps to the home screen. **Do this skill.** |
| `.ipa` / App Store | Needs a Mac + Xcode + Apple Developer account (~99 USD/yr). Cannot be built on Windows. Offer the web route instead. |
| One `.html` file sent to the phone | `file://` pages cannot use device features or service workers. Not a real option. |

Why https: iOS Safari gives device features (mic, camera, service workers, wake lock) only in a secure context: `https://` or `http://localhost`. `http://192.168.x.x` from the phone is blocked. Hosting on https fixes it with no app code change.

## Steps

1. **Relative paths only** in the app (`style.css`, `./index.html`, never `/style.css`). GitHub Pages serves project sites under `/<repo>/`, a leading slash breaks them.
2. **Copy templates** from this skill into the app folder:
   - `templates/manifest.webmanifest` - set name, short_name, colors.
   - `templates/sw.js` - list every file the app needs in `FILES`; bump `VERSION` on every release.
   - `templates/head-snippet.html` - paste meta/link tags into `<head>`, registration script before `</body>`, CSS lines into the stylesheet.
3. **Icons**: `python -I scripts/make_icons.py <app_dir> --text "AB" --bg "#0b0e11" --fg "#ffffff"` writes `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`. Needs Pillow. Look at the result (Read the PNG); swap in the user's own logo if they have one.
4. **Local check** (localhost counts as secure): `python -m http.server`, every file returns 200, manifest is valid JSON, `node --check` on JS, no horizontal overflow at 375px.
5. **Publish** (below). It is outward-facing: **ask the user to confirm the repo name and that it will be public before creating it.**
6. **Hand over** the live URL and the install steps; say plainly what was not tested on a real iPhone.

## iOS fixes (checklist)

- `viewport-fit=cover` plus `env(safe-area-inset-*)` padding on `body`.
- Inputs/selects/textareas **at least `font-size: 16px`**, otherwise iOS zooms the page on focus.
- `touch-action: manipulation` on buttons; `-webkit-text-size-adjust: 100%`; tap targets >= 44px.
- Installed home-screen app has **separate storage from Safari** (localStorage is not shared). If the app keeps data, tell the user.
- iOS has no automatic "install" prompt; install is manual via Safari.
- Only Safari can install a web app to the iOS home screen (not Chrome).

## Service worker rules

- Network first, cache fallback (template): users get new files when online, app still opens offline.
- **Bump `VERSION` in `sw.js` whenever any cached file changes.** Otherwise installed copies keep old files.
- Stuck on an old version: fully close the app and reopen twice; last resort delete the icon and add it again.

## Publish on GitHub Pages (with `gh`)

Run inside the app folder, which must be its **own** repo. Never push a parent folder containing other projects.

```bash
gh auth status                                    # must be logged in
git init -b main
# Public repo => commit author email is public. Use the GitHub noreply address,
# not the machine's personal git email:
ID=$(gh api user --jq .id); LOGIN=$(gh api user --jq .login)
git config user.name "$LOGIN"; git config user.email "$ID+$LOGIN@users.noreply.github.com"
git add -A && git commit -m "Initial commit"
gh repo create <name> --public --source . --remote origin --push --description "<desc>"
gh api -X POST repos/<owner>/<name>/pages -f "source[branch]=main" -f "source[path]=/" --jq .html_url
gh api repos/<owner>/<name>/pages/builds/latest --jq .status    # poll: building -> built
```

Then check `index.html`, `manifest.webmanifest`, `sw.js` and the icons return 200 at `https://<owner>.github.io/<name>/`.

Update later: edit, **bump `VERSION`**, `git commit`, `git push` (live in about a minute).

Free Pages needs a public repo. If the user will not use public, offer Cloudflare Pages / Netlify instead. Never publish without the user's yes.

## Install steps to give the user (Thai)

1. เปิดลิงก์ใน **Safari** (ไม่ใช่ Chrome)
2. กดปุ่มแชร์ -> "เพิ่มไปยังหน้าจอโฮม"
3. เปิดจากไอคอนบนหน้าจอโฮม

## Report honestly

From Windows you can verify: files served, manifest valid, JS syntax, service worker registers on localhost, layout at phone width. You cannot verify the install flow or device permission prompts on a real iPhone. State that as untested.
