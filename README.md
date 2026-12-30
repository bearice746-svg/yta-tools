# YTA Tools

A browser extension for YouTube research: download thumbnails in one click, save frames, copy video info + hidden tags, get transcripts, spot outlier videos, test thumbnails in the real feed, check where titles get cut off, find out how a niche does, find similar videos and keywords, monitor reference channels, and keep a library of saved ideas.

![Outlier scores in YouTube search results](docs/search.jpg)

Free, with no account, API key, or server. Everything runs in your own browser, and files are saved to your Downloads folder. Optionally, sign in with Google to sync your data across browsers through your own Google Drive.

## Install

### Chrome, Edge, Brave, Comet, Opera, and other Chromium browsers

1. Download the `.zip` file (`yta-tools-v…`) from the [latest release](https://github.com/bearice746-svg/yta-tools/releases/latest) and extract it. (Or `git clone` this repo.)
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** → select the extracted folder (the one containing `manifest.json`).
5. Pin the green icon with the three bars to the toolbar. If a YouTube tab is already open, press F5 once.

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
| **Research panel** | Automatic beside every video | The video's outlier score, views per day, views, and the channel's median and subscribers, with buttons for everything below. Click **YTA** to hide it |
| **Save channel** | Research panel → button next to the channel's name | Saves the channel to your Studio library. Click the name to see its page in Studio |
| **Save with a reason** | **Save** in the research panel or popup | Saves the video to your Studio library and copies `ref: <link>`. Type why it is interesting and press Enter: the note is saved, and `ref: <link> <reason>` is copied |
| **Transcript** | Research panel or popup | `YTA/transcript/<channel>/<title> [id].md` + copied: a timestamped version (by chapter) and plain text |
| **Bulk download** | Popup → **All thumbnails** (can be stopped halfway) | Every thumbnail loaded on the page + `_list.csv` (id, title, views, multiple of median, url) |
| **Outlier badge** | Automatic on a channel's Videos / Shorts / Live tabs | A number such as "3.4x" = the video's views ÷ the median of the channel's latest uploads of the same kind (videos, Shorts, or live streams). It stays the same when you sort by Popular. Red ≥3x, orange ≥1.5x. Next to it: about how many views the video got per day since the upload |
| **Outlier badge in the feed** | Automatic on home, search, suggestions, and subscriptions | The same number for videos from any channel. Point at the badge to see the median |
| **Fade the rest** | Research panel → **Dim below**, or Settings | On home, search, and suggestions, videos with a lower score fade so the outliers stand out. Point at one to see it normally. Off by default |

<img src="docs/panel.jpg" width="420" alt="Research panel beside a video, and outlier badges on the suggestions">

## Studio
Open it from the popup (Alt+Shift+Y) → **Library**. It follows your browser's light or dark theme; change that in **Settings**.

How to read a card: the number is the outlier score, bright green from 3x and dark green from 1.5x. The line next to it shows how far that is from the channel's median, which is the small tick: each sixth of the line is a doubling. In tables, a dot is the number and the line its likely range.

| Tab | What it does |
|---|---|
| **Niche finder** | Type a topic, or several to compare. Searches YouTube without your account, reads the channels it finds, and shows how many views new videos get, how often uploads of small channels take off, how much the biggest channels take, and every video behind those numbers |
| **Similar videos** | Paste a video's link, or click **Similar** in the research panel or in the details of a video. Finds videos on the same idea without your account, and scores each one against its own channel, so you see which versions of the idea worked |
| **Keywords** | Type a word: lists the phrases YouTube suggests for it, often a few hundred, with a filter for questions. Pick up to 8 to look into: how many of the videos YouTube shows come from small channels, how many views they get, and how many have the keyword in the title |
| **Seen on YouTube** | Search and filter the videos and channels YouTube showed you while you browsed: by score, views per day, channel size, age, and type. Good for finding one again, not for judging a niche, because they follow your own taste |
| **Page of a channel** | Click a channel: subscribers, median views, uploads per month, how many of its latest uploads were hits, and a chart of them. Save it, monitor it, or see all its collected videos |
| **Feed test** | Add up to 5 thumbnail + title variants. Your cards appear on the **real YouTube** home page, search, suggestions, and channel tabs, among competing videos, so you can see which one stands out most. Only visible in your browser; nothing is uploaded |
| **Title check** | Previews titles in 5 layouts (desktop home, search, suggestions, mobile home, Shorts shelf) using YouTube's font, and shows where each title gets cut off |
| **Channel monitor** | Add reference channels. The extension checks their latest uploads every 2 hours. When a new video gets far more views than usual (default ≥3x the median), you get a notification and a red number on the icon |
| **Library** | Every video and channel you saved. Videos show their views, views per day, and multiple of the channel's median as they were when you saved them, and how much the views grew since. Your folders are in the menu on the left. Search, filter by status, channel, or score, sort, or switch to a gallery of thumbnails only. Use **Select** to move, remove, download, or export several at once. To remove one, point at it and click the trash icon; **Undo** stays for 10 seconds and brings it back with its note, folders, and thumbnail |
| **Add by link** | Paste video, Shorts, or channel links to save them without opening them, straight into a folder if you like |
| **Details of a video** | Click a video in Studio: its numbers, folders, note, and status (New idea, Planned, Made), and what to do next: put it in the feed test, check its title, find similar videos, monitor its channel, or download the thumbnail. Ctrl+click opens it on YouTube |
| **Sync & backup** | Syncs your library, monitored channels, outliers, feed test, and settings across browsers through your own Google Drive, or saves them to a backup file and restores them |

![Niche finder: three topics side by side, each number with its likely range](docs/niches.jpg)

![Niche finder: the report about one topic](docs/niche.jpg)

![Similar videos: other takes on one idea, each scored against its own channel](docs/similar.jpg)

![Keywords: YouTube's suggestions for a phrase, and what three of them look like](docs/keywords.jpg)

![Seen on YouTube: every video you came across, sorted by outlier score](docs/explore.jpg)

![The page of a channel, with a chart of its latest 30 uploads](docs/channel.jpg)

![Title check: where a title gets cut off across five YouTube layouts](docs/title-check.jpg)

![Channel monitor: outlier uploads from your reference channels](docs/monitor.jpg)

![Feed test: thumbnail and title variants to drop into the real YouTube feed](docs/feed-test.jpg)

![The library of saved videos in Studio](docs/library.jpg)

### How the Niche finder counts
1. It searches YouTube for your topic four times, with YouTube's own filters: this week, this month, this year, and any time. No account and no cookies, so what you watch has no effect.
2. It reads the page of up to 60 channels behind those videos: subscribers and the latest 30 uploads, the failed ones too.
3. It counts. A **hit** is a video from the past year with 3x the channel's median views or more, and 5,000 views or more. A channel is **small** under 50,000 subscribers (you can change that).

| Number | Meaning |
|---|---|
| **New videos get** | Median views per day of the videos about the topic from the last 30 days |
| **Small channel uploads that hit** | How many uploads of small channels became a hit. Videos the search picked are not counted, because a search mostly shows winners |
| **Reach 10K views** | The same uploads: how many got 10,000 views. This differs most between niches |
| **Small channels usually get** | The middle one of their median views |
| **Top 3 channels take** | Their share of the views on the past year's videos |

What to keep in mind:
- **It is a sample, not all of YouTube.** Every number comes with the range it is likely in, and a topic with too little data says so. When the ranges of two topics overlap, they may be just as good.
- YouTube shows different videos for the same search each time. **Read again** adds to the sample instead of replacing it.
- Your country and the language of the topic do have an effect. YouTube hardly reacts to asking for another country, so there is no setting for it.
- Channels that never show up in a search are missing, so the real chances are somewhat lower.
- **Leave out** channels that have nothing to do with the topic; the numbers are counted again.
- To go easy on YouTube, it reads one page at a time, about a minute per topic, and at most 8 topics an hour. When YouTube wants fewer requests, it waits 10 minutes.
- There is no search volume and no RPM, because YouTube doesn't publish them.
- Shorts and live streams are not counted. Reports stay in this browser: not synced, not in backups.

### How Similar videos and Keywords work
**Similar videos** searches YouTube for the video's title, once for any time and once for the past year, without your account. Videos that share no word with the title are dropped. Then it reads the channels behind the rest, about half a minute in all. A search mostly shows videos that did well, so it tells you which versions of an idea worked, not how likely yours is to work.

**Keywords** asks YouTube's own suggestions for your word, for your word with question words, and for your word followed by each letter. The first time, your browser asks whether YTA Tools may read `suggestqueries-clients6.youtube.com`; everything else works without it. Looking into a keyword is one search plus the channels in it, about 15 seconds each.

| Column | Meaning |
|---|---|
| **From small channels** | How many of the videos shown come from channels under 50,000 subscribers (the same setting as in the Niche finder), and the views of the best one |
| **Videos shown get** | The middle one of their views per day, with its likely range |
| **Say it in the title** | How many have every word of the keyword in the title. Few means hardly anyone aims at it |
| **From the past year** | Few means mostly old videos |

What to keep in mind:
- **There is no search volume.** YouTube doesn't publish it. A suggestion means people type it, not how many do.
- It is one search per keyword, and YouTube changes its results all the time: the same keyword can show 1 small channel now and 5 later. Trust big differences, not small ones. To judge a topic properly, click **Research niche**.
- Suggestions depend on your country.
- Both share the Niche finder's limits: at most 32 searches an hour (2 for similar videos, 1 per keyword, 4 per niche topic). The results stay in this browser: not synced, not in backups.

### Where "Seen on YouTube" gets its videos
It starts empty and fills up while you browse YouTube. When a video gets its outlier badge, the extension keeps that video and the latest uploads of its channel, which it had already read for the badge.

- It stays in that one browser: not synced, not in backups, and nothing from private windows. Turn it off or empty it in **Settings**.
- It keeps up to 20,000 videos. After that, the ones not seen for the longest time go first.
- The numbers are from the last time YouTube showed the video. **Refresh** on a channel's page reads its latest uploads again.

### How the channel monitor works
Example: channel A usually gets 10,000 views per video. Then a 2-day-old video reaches 50,000 views. That is 5x the usual, so it is added to the outlier list and you are notified.

Details:
- Data comes from the channel's public RSS feed (last 15 uploads).
- New videos (≤48 hours old) are compared with the median of older videos; Shorts are compared with Shorts.
- The threshold, time window, check interval, and notifications can all be changed.
- Checks only run while the browser is open.

### Sync across browsers
Open **Studio → Sync & backup → Sign in with Google** in each browser where you use YTA Tools (Chrome, Edge, Firefox, and others), with the same Google account. Your library, monitored channels, outliers, feed test, and settings then stay the same everywhere. "Seen on YouTube" and the results of Niche finder, Similar videos, and Keywords are not synced.

- Data goes straight from your browser to a hidden app folder in **your own** Google Drive. YTA Tools can only see that folder, not your other files, and there is no YTA Tools server. See [PRIVACY.md](PRIVACY.md).
- It syncs a few seconds after each change, every 30 minutes, and when you open Studio, while the browser is open.
- The first sign-in in a browser combines its library and channels with the ones in Drive and takes the settings and feed test from Drive. After that, the most recent change wins, item by item. Removing a video in one browser removes it everywhere.
- Titles typed in Title check stay in the browser where you typed them.
- **Sign out** stops syncing and withdraws the access. To delete the copy in Drive: Google Drive → Settings → Manage apps → YTA Tools → Options → Delete hidden app data.

### Folders in the library
- A video or channel can be in several folders, for example "Good thumbnails" and "January ideas".
- Add one in the details of a video, in the panel that opens after you save a video on YouTube, in the popup, or with **New folder** for several videos at once.
- A folder exists as long as something is in it. Deleting a folder keeps its videos and channels in the library.
- Folders are part of the sync and of backup files.

### Backup and restore
Your data lives in your browser (and in your Google Drive if you sync), and removing the extension deletes the copy in the browser. Open **Studio → Sync & backup → Save backup** now and then, and before you move the extension to another browser. The file is saved to `Downloads/YTA/backup`.

Restoring adds what is missing and deletes nothing. If a video or channel is already there, the one in your browser is kept. Settings are replaced by the ones in the backup.

## Settings
Studio → **Settings** (or the icon at the top of the popup): theme, research panel, buttons on thumbnails, badges (channel tabs and feed separately), fading of low scores, "Seen on YouTube", folder name, subfolder per channel, 9:16 Shorts. Shortcuts can be changed at `chrome://extensions/shortcuts` (Firefox: `about:addons` → gear icon → **Manage Extension Shortcuts**).

## Limitations
- Outlier badges need YouTube's display language set to **English** or **Indonesian**.
- If a channel's latest videos can't be looked up, the badges on its tabs use the median of the videos on screen instead. Point at a badge to see which one was used.
- Transcripts only work for videos with a "Show transcript" button. Shorts don't have one.
- Feed badges appear one by one for the videos on screen, not for Shorts. To go easy on YouTube, the extension looks up at most 60 new channels per hour, remembers each for 3 days, and pauses for 10 minutes after an error. The research panel uses the same lookups. Each one loads one channel page, so turn the badges and the panel off in Settings if your data is limited.
- An old video had more time to collect views than the channel's latest ones, so its feed score can look very high.
- Views per day on YouTube's cards and in "Seen on YouTube", Niche finder, Similar videos, and Keywords is an estimate, often on the high side for videos of 1 to 2 months or years, because YouTube only says "1 month ago" there. The research panel and the library use the exact upload date. Videos you saved before version 1.7.0 get theirs a few at a time, whenever you open Studio.
- Shorts have no upload date and views per day in "Seen on YouTube", because YouTube doesn't show their age on the channel page.
- "Views since you saved it" is looked up at most once a day per video, for the 20 videos looked up longest ago each time you open Studio.
- The research panel has no numbers on Shorts pages; open the popup to see them.
- A saved video has no "x median" score if the channel has too few similar uploads or YouTube can't be reached.
- YouTube changes its layout often. If a button goes missing, please open an issue.

## Privacy
- No data is sent to any server other than YouTube's own (`youtube.com` and its suggestions, `i.ytimg.com`) and, only if you sign in to sync, your own Google Drive (`googleapis.com`). Channel lookups for badges are sent without your YouTube sign-in.
- Settings, test variants, the channel list, and your library are stored in your browser's `chrome.storage`, and "Seen on YouTube" and research results in its IndexedDB. Removing the extension removes that data too, unless you synced it or saved a backup.
- Sync only asks Google for access to its own hidden app folder in your Drive. Full details: [PRIVACY.md](PRIVACY.md).

## Permissions
| Permission | Used for |
|---|---|
| `downloads` | saving thumbnails, frames, transcripts, library lists, and backups |
| `storage`, `unlimitedStorage` | settings, test variant images, the monitored channel list, your library, "Seen on YouTube", research results |
| `contextMenus` | the "Download thumbnail" right-click menu |
| `activeTab`, `clipboardWrite` | reading the open tab, copying info |
| `alarms`, `notifications` | scheduling channel monitor checks and sync, and showing monitor notifications |
| `identity` | the Google sign-in window for sync |
| Access to `youtube.com`, `i.ytimg.com` | reading pages and thumbnail images |
| Access to `suggestqueries-clients6.youtube.com` (optional) | YouTube's suggestions in Keywords. Asked the first time you use it |
| Access to `www.googleapis.com` | syncing with your Google Drive, only after you sign in |

## Files
`manifest.json` (MV3) · `background.js` (downloads, right-click menu, shortcuts) · `monitor.js` (channel monitor) · `library.js` (library, restore) · `folders.js` (library folders) · `score.js` (channel pages and medians) · `db.js` (the "Seen on YouTube" collection) · `niche.js` (niche finder, similar videos, keywords: reading and counting) · `auth.js` (Google sign-in) · `sync.js` (sync through Google Drive) · `views.js` (reads view counts and ages on cards) · `icons.js` · `theme.js` (light and dark) · `content.js` + `content.css` (buttons, research panel, badges, transcript, feed test) · `page.js` (reads player data for tags/description) · `popup.*` · `studio.*` · `finder.js` (niche finder page) · `research.js` (Similar videos and Keywords pages) · `explore.js` (Seen on YouTube and channel pages in Studio) · `build-firefox.js` (creates the Firefox version) · `tests/` (run them with `node --test`) · `fonts/` (Archivo, and Roboto for the title check; OFL license) · `icons/`

## License
MIT, see `LICENSE`. The fonts use the SIL Open Font License 1.1: Roboto (`fonts/OFL.txt`) and Archivo (`fonts/OFL-Archivo.txt`).

This extension is not affiliated with YouTube or Google.
