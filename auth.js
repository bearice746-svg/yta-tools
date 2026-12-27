// YTA Tools: Google sign-in for sync, through identity.launchWebAuthFlow (Chrome, Edge, Brave, Firefox).
// The only permission asked for is drive.appdata: a hidden folder in the user's own Google Drive that
// only this extension can see. Loaded by the background and by Studio (the sign-in window opens from there).

const SYNC_CLIENT_ID = '253877256706-g7mdtri9lm66fjb6gj97mbbgd09ta11j.apps.googleusercontent.com'; // OAuth client ID ("Web application") from Google Cloud; empty = sync is not set up
const SYNC_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const IS_FIREFOX = typeof browser !== 'undefined' && !!browser.runtime?.getBrowserInfo;

// Google wants a click (signed out of Google, access removed): only a visible sign-in can fix it.
class SyncSignedOut extends Error {}

// interactive = false: renew quietly, or throw SyncSignedOut. true: show Google's sign-in window.
async function syncToken(interactive = false) {
  if (!SYNC_CLIENT_ID) throw new SyncSignedOut('sync is not set up in this version');
  const { syncTok } = await chrome.storage.session.get('syncTok');
  if (!interactive && syncTok?.exp > Date.now() + 60e3) return syncTok.token;
  const { syncAccount } = await chrome.storage.local.get('syncAccount');
  if (!interactive && !syncAccount) throw new SyncSignedOut('signed out');

  const state = crypto.randomUUID();
  const q = {
    client_id: SYNC_CLIENT_ID, response_type: 'token', redirect_uri: chrome.identity.getRedirectURL(),
    scope: SYNC_SCOPE, state, prompt: interactive ? 'select_account' : 'none'
  };
  if (!interactive && syncAccount.email) q.login_hint = syncAccount.email;
  const details = { url: 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams(q), interactive };
  // Chrome: let Google's page finish its own redirect when nothing has to be clicked (Firefox rejects these options).
  if (!interactive && !IS_FIREFOX) Object.assign(details, { abortOnLoadForNonInteractive: false, timeoutMsForNonInteractive: 15000 });

  let back;
  try { back = await chrome.identity.launchWebAuthFlow(details); }
  catch { throw interactive ? new Error('the Google window was closed or could not open') : new SyncSignedOut('Google asks you to sign in again'); }
  const p = new URLSearchParams(new URL(back).hash.slice(1));
  if (p.get('state') !== state || !p.get('access_token')) {
    if (!interactive) throw new SyncSignedOut('Google asks you to sign in again');
    throw new Error(p.get('error') === 'access_denied' ? 'access was not allowed' : 'Google did not sign you in (' + (p.get('error') || 'no answer') + ')');
  }
  if (!String(p.get('scope')).includes('drive.appdata')) throw new Error('allow YTA Tools to use its own folder in Google Drive, or sync cannot work');
  const tok = { token: p.get('access_token'), exp: Date.now() + (+p.get('expires_in') || 3600) * 1000 };
  await chrome.storage.session.set({ syncTok: tok });
  return tok.token;
}

// Opens Google's sign-in window and remembers which account was chosen.
async function googleSignIn() {
  await chrome.storage.session.remove('syncTok');
  const token = await syncToken(true);
  const r = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)', { headers: { Authorization: 'Bearer ' + token } });
  if (!r.ok) throw new Error('Google Drive did not answer (' + r.status + ')');
  const { user } = await r.json();
  if (!user?.emailAddress) throw new Error('Google did not say which account this is');
  await chrome.storage.local.set({ syncAccount: { email: user.emailAddress, name: user.displayName || '' } });
  return user.emailAddress;
}

// Forgets the account here and withdraws the access given to YTA Tools. The data stays in Drive and in this browser.
async function googleSignOut() {
  const { syncTok } = await chrome.storage.session.get('syncTok');
  await chrome.storage.session.remove('syncTok');
  await chrome.storage.local.remove(['syncAccount', 'syncState']);
  if (syncTok?.token) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(syncTok.token), { method: 'POST', mode: 'no-cors' }).catch(() => {});
}
