// Landing / docs page served at "/" and "/docs"
module.exports = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>NumCheck API</title>
<style>
:root{--bg:#07090c;--card:#0f1318;--line:#1c2530;--g:#00ff66;--c:#00d4ff;--t:#d7dde5;--m:#7d8896;--r:#ff4d5e;--gold:#ffc83d}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(1200px 500px at 50% -10%,#0b2a2a55,transparent),var(--bg);color:var(--t);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.55}
.w{max-width:880px;margin:0 auto;padding:0 18px}
nav{display:flex;justify-content:space-between;align-items:center;padding:18px 0}
.logo{font:700 20px ui-monospace,Menlo,monospace;letter-spacing:2px;color:var(--g)}.logo span{color:var(--c)}
.pill{font:12px ui-monospace,monospace;color:var(--g);border:1px solid #00ff6655;border-radius:99px;padding:5px 12px}
.pill i{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--g);margin-right:7px;box-shadow:0 0 8px var(--g)}
.hero{padding:46px 0 30px;text-align:center}
h1{font-size:clamp(30px,6vw,48px);margin:0 0 12px;line-height:1.15}h1 em{font-style:normal;background:linear-gradient(90deg,var(--g),var(--c));-webkit-background-clip:text;background-clip:text;color:transparent}
.sub{color:var(--m);max-width:560px;margin:0 auto 22px;font-size:17px}
.btn{display:inline-block;padding:12px 22px;border-radius:12px;border:1px solid var(--g);background:#00ff6614;color:var(--g);font:600 15px ui-monospace,monospace;text-decoration:none;cursor:pointer}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px;margin:26px 0}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px}
.card h3{margin:0 0 6px;font-size:16px}.card p{margin:0;color:var(--m);font-size:14px}
h2{margin:44px 0 14px;font-size:24px}
.plan.pro{border-color:#ffc83d88;box-shadow:0 0 30px #ffc83d14}.plan h3{font-size:20px}.price{font:700 26px ui-monospace,monospace;margin:6px 0 10px}
.plan.pro .price{color:var(--gold)}.plan ul{padding-left:18px;margin:0;color:var(--m);font-size:14px}.plan li{margin:4px 0}
pre{background:#05070a;border:1px solid var(--line);border-radius:12px;padding:14px;overflow-x:auto;font:13px/1.5 ui-monospace,Menlo,monospace;color:var(--g);margin:10px 0}
code.i{background:#0a0d11;border:1px solid var(--line);border-radius:6px;padding:2px 6px;font:13px ui-monospace,monospace;color:var(--c)}
.try input{width:100%;background:#0a0d11;border:1px solid #1d3b4a;border-radius:10px;color:var(--t);font:16px ui-monospace,monospace;padding:12px;margin:6px 0 10px}
.try label{font:12px ui-monospace,monospace;color:var(--c)}
footer{padding:40px 0 50px;text-align:center;color:var(--m);font-size:13px}
</style></head><body><div class="w">
<nav><div class="logo">NUM<span>CHECK</span></div><div class="pill"><i></i>API online</div></nav>
<section class="hero"><h1>Phone number intelligence,<br><em>fast and private.</em></h1>
<p class="sub">Validate numbers, detect country, line type and formats in milliseconds. Offline engine, no third-party lookups, no personal data stored.</p>
<a class="btn" href="#try">Try it live</a></section>
<div class="grid">
<div class="card"><h3>Instant validation</h3><p>Valid, possible, country, line type and E.164 / international / national formats.</p></div>
<div class="card"><h3>Bulk scan</h3><p>Check up to 20 numbers in one request and export clean JSON.</p></div>
<div class="card"><h3>Smart flags</h3><p>Repeated and sequential digit patterns, timezone and carrier hints on Pro.</p></div>
<div class="card"><h3>Privacy first</h3><p>Public metadata only. No owner names, no addresses, no SIM data. Ever.</p></div>
</div>
<h2>Plans</h2>
<div class="grid">
<div class="card plan"><h3>Free</h3><div class="price">100<small style="font-size:13px;color:var(--m)"> /day</small></div>
<ul><li>Validation, country, line type, formats</li><li>Bulk up to 5 numbers</li><li>20 requests / minute</li></ul></div>
<div class="card plan pro"><h3>Pro</h3><div class="price">5,000<small style="font-size:13px;color:var(--m)"> /day</small></div>
<ul><li>Everything in Free</li><li>Carrier, timezone, pattern flags, WhatsApp and Telegram links</li><li>Bulk up to 20 numbers</li><li>120 requests / minute</li><li>Priority support</li></ul></div>
</div>
<h2>Quick start</h2>
<p style="color:var(--m)">Send your key in the <code class="i">x-api-key</code> header.</p>
<pre>curl -H "x-api-key: YOUR_KEY" \\
  "https://YOUR-HOST/v1/scan?number=9876543210"</pre>
<pre>curl -X POST https://YOUR-HOST/v1/bulk \\
  -H "x-api-key: YOUR_KEY" -H "Content-Type: application/json" \\
  -d '{"numbers":["9876543210","+14155552671"]}'</pre>
<div class="card"><h3>Endpoints</h3><p>
<code class="i">GET /v1/scan?number=</code> &nbsp; <code class="i">POST /v1/bulk</code> &nbsp; <code class="i">GET /v1/usage</code> &nbsp; <code class="i">GET /health</code><br><br>
Every response includes a <code class="i">requestId</code> and rate-limit headers (<code class="i">X-RateLimit-Limit</code>, <code class="i">X-RateLimit-Remaining</code>).</p></div>
<h2 id="try">Try it</h2>
<div class="card try"><label>API KEY</label><input id="k" type="password" placeholder="nc_..." autocapitalize="off">
<label>NUMBER</label><input id="n" inputmode="tel" placeholder="9876543210">
<a class="btn" id="go">Scan</a><pre id="out" style="display:none"></pre></div>
<footer>NumCheck API &middot; public metadata only</footer></div>
<script>
document.getElementById('go').onclick=async function(){
 var o=document.getElementById('out');o.style.display='block';o.textContent='> scanning...';
 try{var r=await fetch('/v1/scan?number='+encodeURIComponent(document.getElementById('n').value),{headers:{'x-api-key':document.getElementById('k').value}});
 o.textContent=JSON.stringify(await r.json(),null,2)}catch(e){o.textContent='Error: '+e.message}
};
</script></body></html>`;
