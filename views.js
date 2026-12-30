// YTA Tools: reads view counts and ages from the text on YouTube's video cards, in English and Indonesian,
// and turns them into views per day. Loaded before content.js, and used by Studio and the popup.

// "1.7M" / "1.7 million" / "318,059" and "1,7 jt" / "1,7 juta" / "318.059".
// In Indonesian the comma is the decimal mark, and "M" means miliar (billion).
function viewCount(num, unit, id) {
  const n = parseFloat(id ? num.replace(/\./g, '').replace(',', '.') : num.replace(/,/g, ''));
  const units = id
    ? { rb: 1e3, ribu: 1e3, jt: 1e6, juta: 1e6, m: 1e9, miliar: 1e9 }
    : { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, billion: 1e9 };
  return Math.round(n * (units[(unit || '').toLowerCase()] || 1));
}

// text = the visible text of a card plus its aria-labels, one per line. null = no view count found.
function parseViews(text) {
  const last = re => { let x = null; for (const y of text.matchAll(re)) x = y; return x; };
  // Newer layout: "1.7M" with "1y ago" on the next line, without the word "views". Checked first,
  // because a description or title can also say something like "1 million views".
  let m = text.match(/(?:^|\n)[ \t]*(\d[\d.,]*)([KMB])?[ \t]*\n+[^\n]{0,30}\bago\b/);
  if (m) return viewCount(m[1], m[2]);
  // The same in Indonesian: "1,7 jt", then "3 bln lalu" or "Streaming 3 bln lalu". The whole line has to be an
  // age, because durations look like numbers there ("7.47") and the title comes right after them.
  m = last(/(?:^|\n)[ \t]*(\d[\d.,]*)[ \t\u00a0]*(rb|jt|M)?[ \t]*\n+[ \t]*(?:[^\d\n]{1,20} )?\d+[ \u00a0][a-z]+ (?:yang )?lalu[ \t]*(?=\n|$)/g);
  if (m) return viewCount(m[1], m[2], true);
  m = last(/(\d[\d.,]*)\s*(K|M|B|thousand|million|billion)?\s*views?\b/gi);
  if (m) return viewCount(m[1], m[2]);
  m = last(/(\d[\d.,]*)\s*(rb|ribu|jt|juta|M|miliar)?\s*x\s+ditonton\b/gi);
  if (m) return viewCount(m[1], m[2], true);
  if (/no views/i.test(text)) return 0;
  return null;
}

// How old a card says its video is, in days ("3 months ago", "6d ago", "Streaming 3 bln lalu"). null = not found.
// "h" is hours in English and hari (days) in Indonesian. YouTube rounds down, so this is an estimate.
const AGE_EN = { s: 1 / 86400, sec: 1 / 86400, second: 1 / 86400, m: 1 / 1440, min: 1 / 1440, minute: 1 / 1440, h: 1 / 24, hr: 1 / 24, hour: 1 / 24,
  d: 1, day: 1, w: 7, wk: 7, week: 7, mo: 30.4, month: 30.4, y: 365, yr: 365, year: 365 };
const AGE_ID = { dtk: 1 / 86400, detik: 1 / 86400, mnt: 1 / 1440, menit: 1 / 1440, jam: 1 / 24, j: 1 / 24, h: 1, hr: 1, hari: 1, mgg: 7, minggu: 7, bln: 30.4, bulan: 30.4, thn: 365, tahun: 365 };
function parseAge(text) {
  let days = null;
  // The last one wins: a title can also say "5 years ago", and it comes before the age.
  for (const m of text.matchAll(/(?:^|\n|\bviews?|[•·])[ \t\u00a0]*(?:(?:Streamed|Premiered) )?(\d+)[ \u00a0]?([a-z]+?)s? ago[ \t]*(?=\n|$)/gi)) {
    const u = AGE_EN[m[2].toLowerCase()];
    if (u) days = m[1] * u;
  }
  if (days != null) return days;
  for (const m of text.matchAll(/(?:^|\n|\bditonton|[•·])[ \t\u00a0]*(?:[^\d\n]{1,20} )?(\d+)[ \u00a0]([a-z]+) (?:yang )?lalu[ \t]*(?=\n|$)/gi)) {
    const u = AGE_ID[m[2].toLowerCase()];
    if (u) days = m[1] * u;
  }
  return days;
}

// A video younger than a day counts as one day old, so a few busy hours don't turn into a huge number.
function perDay(views, days) {
  return views > 0 && Number.isFinite(days) ? Math.round(views / Math.max(1, days)) : null;
}

function shortNum(n) {
  const cut = (x, unit) => x.toFixed(1).replace(/\.0$/, '') + unit;
  return n >= 1e9 ? cut(n / 1e9, 'B') : n >= 1e6 ? cut(n / 1e6, 'M') : n >= 1e3 ? cut(n / 1e3, 'K') : String(n || 0);
}

// Outlier score as shown everywhere, and its colour.
function ratioText(r) { return r < 0.1 ? '<0.1x' : (r >= 10 ? Math.round(r) : r.toFixed(1)) + 'x'; }
function ratioLevel(r) { r = Math.round(r * 10) / 10; return r >= 3 ? 'hot' : r >= 1.5 ? 'good' : r < 0.5 ? 'low' : 'mid'; }
