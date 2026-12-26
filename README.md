# YTA Tools

A browser extension for YouTube research: download thumbnails in one click, save frames, copy video info + hidden tags, get transcripts, spot outlier videos, test thumbnails in the real feed, check where titles get cut off, and monitor reference channels.

Free, with no account, API key, or server. Everything runs in your own browser, and files are saved to your Downloads folder.

## Install

### Chrome, Edge, Brave, Comet, Opera, and other Chromium browsers

1. Download the ZIP from the [latest release](https://github.com/bearice746-svg/yta-tools/releases/latest) and extract it. (Or `git clone` this repo.)
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** → select the extracted folder (the one containing `manifest.json`).
5. Pin the red ⬇ icon to the toolbar. If a YouTube tab is already open, press F5 once.

To update: download the new version, overwrite the folder, then click ↻ on the extension's card.

### Firefox (temporary install)
Needs Firefox 140 or newer on desktop. There is no Mozilla-signed version yet, so Firefox removes the extension when it restarts, and you have to load it again (steps 3–5).

1. Download the source code (green **Code** button → **Download ZIP**) and extract it, or `git clone` this repo.
2. With [Node.js](https://nodejs.org) installed, open a terminal in that folder and run `node build-firefox.js`.
3. Open `about:debugging#/runtime/this-firefox` in Firefox.
4. Click **Load Temporary Add-on** → select `manifest.json` inside `dist/firefox`.
5. If a YouTube tab is already open, press F5 once.

The ZIP on the releases page is for Chromium browsers and does not work in Firefox.

## Features
| Feature | How | Result |
|---|---|---|
| **1-click thumbnail** | Hover any thumbnail (home, search, channel, suggestions, Shorts) → ⬇ button in the top left corner | `Downloads/YTA/thumbnail/<channel>/<title> [id].jpg`, highest available resolution (1280x720 → SD → HQ) |
| Thumbnail of the open video | Bottom-right toolbar, popup, **Alt+Shift+D**, or right-click a video link → "Download thumbnail (YTA)" | same |
| Shorts | automatic | 9:16 version (360x640); can be switched to 16:9 in Settings |
| **Frame** | Toolbar 📷, popup, or **Alt+Shift+G** | `YTA/frame/<channel>/<title> [id] 01m23s.png`, at the resolution currently playing |
| **Info + tags** | Toolbar 📋 or popup | Copied as Markdown: title, link, channel, upload date, views (+ views/day), duration, category, **hidden tags**, description |
| **Ref** | Toolbar ⭐ or popup | Copies `ref: <link> <reason>` for your reference notes |
| **Transcript** | Toolbar 📝 or popup | `YTA/transcript/<channel>/<title> [id].md` + copied: a timestamped version (by chapter) and plain text |
| **Bulk download** | Popup → "Download all thumbnails on page" | Every thumbnail loaded on the page + `_list.csv` (id, title, views, multiple of median, url) |
| **Outlier badge** | Automatic on a channel's Videos / Shorts / Live tabs | A number such as "3.4x" = the video's views ÷ the median of the channel's visible videos. Red ≥3x, orange ≥1.5x |

## Studio
Open it from the popup (Alt+Shift+Y) → **Studio**.

| Tab | What it does |
|---|---|
| **🧪 Feed test** | Add up to 5 thumbnail + title variants. Your cards appear on the **real YouTube** home page, search, suggestions, and channel tabs, among competing videos, so you can see which one stands out most. Only visible in your browser; nothing is uploaded |
| **🔤 Title check** | Previews titles in 5 layouts (desktop home, search, suggestions, mobile home, Shorts shelf) using YouTube's font, and shows where each title gets cut off |
| **📡 Channel monitor** | Add reference channels. The extension checks their latest uploads every 2 hours. When a new video gets far more views than usual (default ≥3x the median), you get a notification and a red number on the icon |

### How the channel monitor works
Example: channel A usually gets 10,000 views per video. Then a 2-day-old video reaches 50,000 views. That is 5x the usual, so it is added to the outlier list and you are notified.

Details:
- Data comes from the channel's public RSS feed (last 15 uploads).
- New videos (≤48 hours old) are compared with the median of older videos; Shorts are compared with Shorts.
- The threshold, time window, check interval, and notifications can all be changed.
- Checks only run while the browser is open.

## Settings
Popup → **Settings**: folder name, subfolder per channel, 9:16 Shorts, ⬇ button, toolbar, badges. Shortcuts can be changed at `chrome://extensions/shortcuts` (Firefox: `about:addons` → gear icon → **Manage Extension Shortcuts**).

## Limitations
- Outlier badges need YouTube's display language set to **English**.
- The badge median is calculated from the videos already loaded on screen; scrolling further makes it more accurate.
- Transcripts only work for videos with a "Show transcript" button. Shorts don't have one.
- YouTube changes its layout often. If a button goes missing, please open an issue.

## Privacy
- No data is sent to any server other than YouTube's own (`youtube.com`, `i.ytimg.com`).
- Settings, test variants, and the channel list are stored in your browser's `chrome.storage`. Removing the extension removes that data too.

## Permissions
| Permission | Used for |
|---|---|
| `downloads` | saving thumbnails, frames, and transcripts |
| `storage`, `unlimitedStorage` | settings, test variant images, the monitored channel list |
| `contextMenus` | the "Download thumbnail" right-click menu |
| `activeTab`, `clipboardWrite` | reading the open tab, copying info |
| `alarms`, `notifications` | scheduling channel monitor checks and showing their notifications |
| Access to `youtube.com`, `i.ytimg.com` | reading pages and thumbnail images |

## Files
`manifest.json` (MV3) · `background.js` (downloads, right-click menu, shortcuts) · `monitor.js` (channel monitor) · `content.js` + `content.css` (buttons, toolbar, badges, transcript, feed test) · `page.js` (reads player data for tags/description) · `popup.*` · `studio.*` · `build-firefox.js` (creates the Firefox version) · `fonts/` (Roboto, OFL license) · `icons/`

## License
MIT, see `LICENSE`. The Roboto font uses the SIL Open Font License 1.1 (`fonts/OFL.txt`).

This extension is not affiliated with YouTube or Google.
