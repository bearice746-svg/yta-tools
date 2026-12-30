# YTA Tools privacy policy

Last updated: December 30, 2026

YTA Tools is a free, open-source browser extension for YouTube research. There is no YTA Tools server, and the developer never receives any of your data.

## Data stored in your browser
Your settings, saved videos and channels (library), monitored channels, outliers found, and feed test variants are stored in your browser's extension storage. Files you download (thumbnails, frames, transcripts, lists, backups) go to your Downloads folder. Removing the extension deletes the stored data.

**Seen on YouTube** also keeps a list of videos and channels that YouTube showed you while you browsed (title, channel, views, upload date, subscribers), so you can search them later. This list stays in that one browser: it is not synced, not part of backups, and nothing is added from private windows. It does not record which videos you watched. Turn it off or empty it in Studio → Settings → Seen on YouTube.

**Niche finder**, **Similar videos**, and **Keywords** keep the results you ask for (topics and keywords you typed, videos, channels, and their public numbers) in that one browser too, until you delete them.

## Network requests
- **YouTube** (`youtube.com`, `i.ytimg.com`): to read public video and channel pages, RSS feeds, and thumbnail images. Niche finder and Keywords also send the topics and keywords you type to YouTube's search, and Similar videos sends the title of the video you chose, without your YouTube sign-in or cookies.
- **YouTube's suggestions** (`suggestqueries-clients6.youtube.com`): only if you allow it, the first time you use Keywords. It receives the word you typed, without your sign-in or cookies.
- **Google Drive** (`googleapis.com`): only if you turn on sync by signing in with Google in Studio → Sync & backup.

## Google user data (sync)
Sync is optional and off until you sign in.

- **Access requested:** only `https://www.googleapis.com/auth/drive.appdata`, which lets YTA Tools create and read files in a hidden app folder in your own Google Drive. YTA Tools cannot see, open, or change any of your other Drive files. It also reads your Google account's email address to show which account is signed in.
- **What is stored there:** a copy of your settings, library with notes and thumbnails, monitored channels, outliers, and feed test variants (not the Seen on YouTube list or the research results), so every browser where you sign in has the same data.
- **How it is used:** only to sync that data between your own browsers. It is not used for advertising, analytics, or anything else, it is not sold, and it is not shared with or transferred to anyone. The developer has no access to it: it goes directly between your browser and your Google Drive.
- **Sign-in data:** the access granted by Google is kept in your browser's memory and is gone when the browser closes. Your Google password is never seen by YTA Tools.
- **Stopping and deleting:** click **Sign out** in Studio → Sync & backup to stop syncing and withdraw the access, or remove YTA Tools at https://myaccount.google.com/permissions. To delete the synced copy, open Google Drive → Settings → Manage apps → YTA Tools → Options → **Delete hidden app data**.

YTA Tools' use and transfer of information received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.

## Contact
Questions or requests: open an issue at https://github.com/bearice746-svg/yta-tools/issues
