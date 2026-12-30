// YTA Tools: reads view counts from the text on YouTube's video cards, in English and Indonesian.
// Loaded before content.js.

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
