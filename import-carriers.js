// Import a carrier table into carriers.json.
// Usage: node import-carriers.js numbering.csv
// CSV/TSV columns: prefix,carrier,circle   (header row optional; prefix = first 2-6 digits)
const fs = require('fs');
const file = process.argv[2];
if (!file) { console.log('Usage: node import-carriers.js file.csv'); process.exit(1); }
let cur = { series: {} };
try { cur = JSON.parse(fs.readFileSync('carriers.json', 'utf8')); } catch (e) {}
const series = cur.series || {};
let n = 0, bad = 0;
for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
  if (!line.trim()) continue;
  const c = line.split(/[,\t;]/).map((x) => x.replace(/^["'\s]+|["'\s]+$/g, ''));
  const prefix = (c[0] || '').replace(/\D/g, '');
  if (prefix.length < 2 || prefix.length > 6 || !c[1]) { bad++; continue; }
  series[prefix] = { carrier: c[1], circle: c[2] || '' };
  n++;
}
delete series._example_9999;
fs.writeFileSync('carriers.json', JSON.stringify({ _note: cur._note || 'Carrier table. Approximate (number portability).', series }, null, 2));
console.log('Imported ' + n + ' rows (' + bad + ' skipped). Total prefixes: ' + Object.keys(series).length);
