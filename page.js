// YTA Tools: runs in the page world (MAIN) so it can read YouTube's player data.
// Only answers requests from content.js via postMessage; it changes nothing.
(() => {
  if (window.__ytaPage) return;
  window.__ytaPage = true;

  function playerResponse(id) {
    const players = document.querySelectorAll('#movie_player, #shorts-player, .html5-video-player');
    for (const p of players) {
      try {
        const pr = p.getPlayerResponse?.();
        if (pr?.videoDetails?.videoId === id) return pr;
      } catch {}
    }
    const init = window.ytInitialPlayerResponse;
    if (init?.videoDetails?.videoId === id) return init;
    return null;
  }

  window.addEventListener('message', e => {
    if (e.source !== window || e.data?.src !== 'yta-content' || e.data.type !== 'getPR') return;
    let pr = null;
    try {
      const raw = playerResponse(e.data.id);
      // Only the parts we use, so the message stays small and cloneable.
      if (raw) pr = JSON.parse(JSON.stringify({
        videoDetails: raw.videoDetails,
        microformat: raw.microformat
      }));
    } catch {}
    window.postMessage({ src: 'yta-page', type: 'PR', nonce: e.data.nonce, pr }, '*');
  });
})();
