# YTA Tools

A browser extension for YouTube research: download thumbnails in one click, save frames, copy video info + hidden tags, get transcripts, spot outlier videos, test thumbnails in the real feed, check where titles get cut off, monitor reference channels, and keep a library of saved ideas.

![Outlier scores in YouTube search results](docs/search.jpg)

Free, with no account, API key, or server. Everything runs in your own browser, and files are saved to your Downloads folder. Optionally, sign in with Google to sync your data across browsers through your own Google Drive.

## Install

### Chrome, Edge, Brave, Comet, Opera, and other Chromium browsers

1. Download the `.zip` file (`yta-tools-v…`) from the [latest release](https://github.com/bearice746-svg/yta-tools/releases/latest) and extract it. (Or `git clone` this repo.)
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** → select the extracted folder (the one containing `manifest.json`).
5. Pin the red ⬇ icon to the toolbar. If a YouTube tab is already open, press F5 once.

To update: download the new version, overwrite the folder, click ↻ on the extension's card, then press F5 on open YouTube tabs.

**Updating from 1.3.x or older:** version 1.4.0 has a permanent extension ID (Google sign-in needs it), so your browser sees it as a new extension with empty storage. In the old version, open **Studio → Backup → Save backup** first. Then load the new folder with **Load unpacked**, open **Studio → Sync & backup → Choose backup file**, and remove the old version once everything is there.

### Firefox
Needs Firefox 140 or newer on desktop. The file is signed by Mozilla, so it stays installed after a restart.

1. Download the `.xpi` file from the [latest release](https://github.com/bearice746-svg/yta-tools/releases/latest). In Firefox, right-click the link → **Save Link As**.
2. Open `about:addons`.
3. Click the gear icon → **Install Add-on From File** → select the `.xpi` file, then confirm.
4. If a YouTube tab is already open, press F5 once.

To update: download the new `.xpi` and install it the same way. Firefox does not update it automatically.

To build it from source instead, run `node build-firefox.js` (needs [Node.js](https://nodejs.org)), then load `dist/firefox/manifest.json` as a temporary add-on from `about:debugging#/runtime/this-firefox`.

## Features
| Feature | How | Result |
|---|---|---|
| **1-click thumbnail** | Hover any thumbnail (home, search, channel, suggestions, Shorts) → download button in the top left corner | `Downloads/YTA/thumbnail/<channel>/<title> [id].jpg`, highest available resolution (1280x720 → SD → HQ) |
| Thumbnail of the open video | Research panel, popup, **Alt+Shift+D**, or right-click a video link → "Download thumbnail (YTA)" | same |
| Shorts | automatic | 9:16 version (360x640); can be switched to 16:9 in Settings |
| **Frame** | Research panel, popup, or **Alt+Shift+G** | `YTA/frame/<channel>/<title> [id] 01m23s.png`, at the resolution currently playing |
| **Info + tags** | Research panel or popup | Copied as Markdown: title, link, channel, upload date, views (+ views/day), duration, category, **hidden tags**, description |
| **1-click save** | Hover any thumbnail → save button next to download | Saves the video to your Studio library without opening it, then lets you write a note and pick a folder. The button is red when the video is already there; click it again to change its note and folders |
| **Research panel** | Automatic beside every video | The video's outlier score, views per day, views, and the channel's median, with buttons for everything below. Click **YTA** to hide it |
| **Save with a reason** | **Save** in the research panel or popup | Saves the video to your Studio library and copies `ref: <link>`. Type why it is interesting and press Enter: the note is saved, and `ref: <link> <reason>` is copied |
| **Transcript** | Research panel or popup | `YTA/transcript/<channel>/<title> [id].md` + copied: a timestamped version (by chapter) and plain text |
| **Bulk download** | Popup → **All thumbnails** (can be stopped halfway) | Every thumbnail loaded on the page + `_list.csv` (id, title, views, multiple of median, url) |
| **Outlier badge** | Automatic on a channel's Videos / Shorts / Live tabs | A number such as "3.4x" = the video's views ÷ the median of the channel's latest uploads of the same kind (videos, Shorts, or live streams). It stays the same when you sort by Popular. Red ≥3x, orange ≥1.5x. Next to it: about how many views the video got per day since the upload |
| **Outlier badge in the feed** | Automatic on home, search, suggestions, and subscriptions | The same number for videos from any channel. Point at the badge to see the median |

<img src="docs/panel.jpg" width="420" alt="Research panel beside a video, and outlier badges on the suggestions">

## Studio
Open it from the popup (Alt+Shift+Y) → **Library**. It follows your browser's light or dark theme; change that in **Settings**.

| Tab | What it does |
|---|---|
| **Feed test** | Add up to 5 thumbnail + title variants. Your cards appear on the **real YouTube** home page, search, suggestions, and channel tabs, among competing videos, so you can see which one stands out most. Only visible in your browser; nothing is uploaded |
| **Title check** | Previews titles in 5 layouts (desktop home, search, suggestions, mobile home, Shorts shelf) using YouTube's font, and shows where each title gets cut off |
| **Channel monitor** | Add reference channels. The extension checks their latest uploads every 2 hours. When a new video gets far more views than usual (default ≥3x the median), you get a notification and a red number on the icon |
| **Library** | Every video you saved, with its thumbnail, views, views per day, and multiple of the channel's median as they were when you saved it. Your folders are in the menu on the left. Search, filter by channel or score, sort, or switch to a gallery of thumbnails only. Use **Select** to move, remove, download, or export several at once |
| **Add by link** | Paste video or Shorts links to save them without opening them, straight into a folder if you like |
| **Details of a video** | Click a video in the library: its numbers, folders, and note, and what to do next: put it in the feed test, check its title, search for similar videos, monitor its channel, or download the thumbnail. Ctrl+click opens it on YouTube |
| **Sync & backup** | Syncs your library, monitored channels, outliers, feed test, and settings across browsers through your own Google Drive, or saves them to a backup file and restores them |

![Title check: where a title gets cut off across five YouTube layouts](docs/title-check.jpg)

![Channel monitor: outlier uploads from your reference channels](docs/monitor.jpg)

![Feed test: thumbnail and title variants to drop into the real YouTube feed](docs/feed-test.jpg)

![The library of saved videos in Studio](docs/library.jpg)

### How the channel monitor works
Example: channel A usually gets 10,000 views per video. Then a 2-day-old video reaches 50,000 views. That is 5x the usual, so it is added to the outlier list and you are notified.

Details:
- Data comes from the channel's public RSS feed (last 15 uploads).
- New videos (≤48 hours old) are compared with the median of older videos; Shorts are compared with Shorts.
- The threshold, time window, check interval, and notifications can all be changed.
- Checks only run while the browser is open.

### Sync across browsers
Open **Studio → Sync & backup → Sign in with Google** in each browser where you use YTA Tools (Chrome, Edge, Firefox, and others), with the same Google account. Your library, monitored channels, outliers, feed test, and settings then stay the same everywhere.

- Data goes straight from your browser to a hidden app folder in **your own** Google Drive. YTA Tools can only see that folder, not your other files, and there is no YTA Tools server. See [PRIVACY.md](PRIVACY.md).
- It syncs a few seconds after each change, every 30 minutes, and when you open Studio, while the browser is open.
- The first sign-in in a browser combines its library and channels with the ones in Drive and takes the settings and feed test from Drive. After that, the most recent change wins, item by item. Removing a video in one browser removes it everywhere.
- Titles typed in Title check stay in the browser where you typed them.
- **Sign out** stops syncing and withdraws the access. To delete the copy in Drive: Google Drive → Settings → Manage apps → YTA Tools → Options → Delete hidden app data.

### Folders in the library
- A video can be in several folders, for example "Good thumbnails" and "January ideas".
- Add one in the details of a video, in the panel that opens after you save a video on YouTube, in the popup, or with **New folder** for several videos at once.
- A folder exists as long as a video is in it. Deleting a folder keeps its videos in the library.
- Folders are part of the sync and of backup files.

### Backup and restore
Your data lives in your browser (and in your Google Drive if you sync), and removing the extension deletes the copy in the browser. Open **Studio → Sync & backup → Save backup** now and then, and before you move the extension to another browser. The file is saved to `Downloads/YTA/backup`.

Restoring adds what is missing and deletes nothing. If a video or channel is already there, the one in your browser is kept. Settings are replaced by the ones in the backup.

## Settings
Studio → **Settings** (or the icon at the top of the popup): theme, research panel, buttons on thumbnails, badges (channel tabs and feed separately), folder name, subfolder per channel, 9:16 Shorts. Shortcuts can be changed at `chrome://extensions/shortcuts` (Firefox: `about:addons` → gear icon → **Manage Extension Shortcuts**).

## Limitations
- Outlier badges need YouTube's display language set to **English** or **Indonesian**.
- If a channel's latest videos can't be looked up, the badges on its tabs use the median of the videos on screen instead. Point at a badge to see which one was used.
- Transcripts only work for videos with a "Show transcript" button. Shorts don't have one.
- Feed badges appear one by one for the videos on screen, not for Shorts. To go easy on YouTube, the extension looks up at most 60 new channels per hour, remembers each for 3 days, and pauses for 10 minutes after an error. The research panel uses the same lookups. Each one loads one channel page, so turn the badges and the panel off in Settings if your data is limited.
- An old video had more time to collect views than the channel's latest ones, so its feed score can look very high.
- Views per day on YouTube's cards is an estimate, because YouTube only says "3 months ago" there. The research panel and the library use the exact upload date. Videos you saved before version 1.7.0 get theirs a few at a time, whenever you open Studio.
- The research panel has no numbers on Shorts pages; open the popup to see them.
- A saved video has no "x median" score if the channel has too few similar uploads or YouTube can't be reached.
- YouTube changes its layout often. If a button goes missing, please open an issue.

## Privacy
- No data is sent to any server other than YouTube's own (`youtube.com`, `i.ytimg.com`) and, only if you sign in to sync, your own Google Drive (`googleapis.com`). Channel lookups for badges are sent without your YouTube sign-in.
- Settings, test variants, the channel list, and your library are stored in your browser's `chrome.storage`. Removing the extension removes that data too, unless you synced it or saved a backup.
- Sync only asks Google for access to its own hidden app folder in your Drive. Full details: [PRIVACY.md](PRIVACY.md).

## Permissions
| Permission | Used for |
|---|---|
| `downloads` | saving thumbnails, frames, transcripts, library lists, and backups |
| `storage`, `unlimitedStorage` | settings, test variant images, the monitored channel list, your library |
| `contextMenus` | the "Download thumbnail" right-click menu |
| `activeTab`, `clipboardWrite` | reading the open tab, copying info |
| `alarms`, `notifications` | scheduling channel monitor checks and sync, and showing monitor notifications |
| `identity` | the Google sign-in window for sync |
| Access to `youtube.com`, `i.ytimg.com` | reading pages and thumbnail images |
| Access to `www.googleapis.com` | syncing with your Google Drive, only after you sign in |

## Files
`manifest.json` (MV3) · `background.js` (downloads, right-click menu, shortcuts) · `monitor.js` (channel monitor) · `library.js` (library, restore) · `folders.js` (library folders) · `score.js` (channel medians) · `auth.js` (Google sign-in) · `sync.js` (sync through Google Drive) · `views.js` (reads view counts and ages on cards) · `icons.js` · `theme.js` (light and dark) · `content.js` + `content.css` (buttons, research panel, badges, transcript, feed test) · `page.js` (reads player data for tags/description) · `popup.*` · `studio.*` · `build-firefox.js` (creates the Firefox version) · `tests/` (run them with `node --test`) · `fonts/` (Roboto, OFL license) · `icons/`

## License
MIT, see `LICENSE`. The Roboto font uses the SIL Open Font License 1.1 (`fonts/OFL.txt`).

This extension is not affiliated with YouTube or Google.
