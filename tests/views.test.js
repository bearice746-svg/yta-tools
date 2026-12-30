const test = require('node:test');
const assert = require('node:assert/strict');
const { parseViews } = require('./load')(['views.js'], 'parseViews');

// Card texts copied from YouTube in December 2026.
const cases = {
  'English, new layout': ['7:47\nOnePlus 16 Review\n4M\n6d ago\n7 minutes, 47 seconds\n4 million views\n6 days ago', 4e6],
  'English, live stream': ['3:38:11\nWAN Show\n1.6M\nStreamed 3mo ago', 1.6e6],
  'English, search': ['Title\n4,071,711 views\n6 days ago', 4071711],
  'English, Shorts': ['10Gbps!\n2.4M views', 2.4e6],
  'English, no views': ['Title\nNo views\n2 minutes ago', 0],
  'English, live now': ['lofi\n3.2K watching', null],
  'Indonesian, new layout': ['7.47\nOnePlus 16 Review\n4 jt\n6 h lalu\n7 menit, 47 detik\n4 juta x ditonton\n6 hari yang lalu', 4e6],
  'Indonesian, decimals': ['13.41\nJudul\n6,5 jt\n11 h lalu', 6.5e6],
  'Indonesian, no-break space': ['13.41\nJudul\n6,5\u00a0jt\n11\u00a0h lalu', 6.5e6],
  'Indonesian, thousands': ['2.56\nJudul\n23 rb\n2 mgg lalu', 23000],
  'Indonesian, live stream': ['3.38.11\nWAN Show\n1,6 jt\nStreaming 3 bln lalu', 1.6e6],
  'Indonesian, search': ['7.47\nJudul\n318.059 x ditonton\n3 thn lalu', 318059],
  'Indonesian, Shorts': ['10Gbps!\n757 rb x ditonton', 757000],
  'Indonesian, M is a billion': ['Judul\n1,2 M x ditonton\n8 thn lalu', 1.2e9],
  'Indonesian, title about the past': ['7.47\nKisah kelam masa lalu\n23 rb\n2 mgg lalu', 23000],
  'Indonesian, title that looks like an age': ['7.47\n5 tahun lalu\n23 rb\n2 mgg lalu', 23000],
  'Indonesian, duration is not a view count': ['7.47\nKisah masa lalu', null]
};
for (const [name, [text, want]] of Object.entries(cases)) test(name, () => assert.equal(parseViews(text), want));
