NUMCHECK COMPLETE v4 (API + Telegram bot + APK)

FOLDER
  server.js landing.js panel.html openapi.json -> premium API, docs page, admin panel
  bot.js                 -> Telegram bot (+ admin commands, daily report)
  check.js carriers.json -> shared number logic / carrier table
  import-carriers.js     -> loads a carrier CSV into carriers.json
  config.env             -> your settings (API key, bot token, admin id)
  start-api.sh / start-bot.sh / start-all.sh
  Dockerfile Procfile    -> deploy (Render / Railway / Docker)
  apk/                   -> Android app (own GitHub repo, see apk/README.txt)

1) SETUP (Termux)
  pkg update && pkg install nodejs tmux -y      (Node 18+ needed)
  cd numcheck-complete
  nano config.env     -> set BOT_TOKEN and ADMIN_ID  (API_KEY is YOUR_API_KEY)

2) RUN
  API only : bash start-api.sh     then open http://localhost:3000   (docs)  and /panel  (admin panel)
  Bot only : bash start-bot.sh
  Both     : bash start-all.sh
  24/7: run inside tmux, detach with Ctrl+B then D.

3) ADMIN PANEL
  http://localhost:3000/panel -> enter owner key -> create/revoke/rotate keys, custom limits, block IPs.
  Keys are stored hashed. A new key is shown ONCE, copy it immediately.

4) API
  curl -H "x-api-key: YOUR_API_KEY" "http://localhost:3000/v1/scan?number=9876543210"
  POST /v1/bulk {"numbers":[...]}  (duplicates removed)   GET /v1/usage   GET /openapi.json   GET /health
  Plans: free 100/day (basic fields) | pro 5000/day (+carrier, timezone, spamScore, flags, links) | owner unlimited
  Alerts: when a key hits its daily limit you get a Telegram message (needs BOT_TOKEN + ADMIN_ID).

5) BOT COMMANDS
  Users: number | /scan /bulk /history /clearhistory /profile /referral /premium /leaderboard /lang /help
  Tools: /ip /dns /ssl /whois /email /url /qr /username /weather /currency /yt
  Admin: /admin /stats /top /user /broadcast /ban /unban /unmute /addch /delch /force /limit /credits /grant /setupi /setprice
  API keys from Telegram: /newkey name plan days | /keys | /revokekey id
  Bot uses the API when API_URL is set and falls back to local checking if the API is down.
  Daily report to the owner at REPORT_HOUR (server local time). Force-join: /addch @channel, make bot admin, /force on

6) CARRIER TABLE
  carriers.json is empty on purpose. Get a prefix list (CSV: prefix,carrier,circle) from a source you trust,
  then: node import-carriers.js yourfile.csv      (restart API/bot afterwards)

7) DEPLOY (Render/Railway/Docker)
  Start command: node server.js  (bot: node bot.js). Set env API_KEY (use a long random key, not YOUR_API_KEY).
  keys.json and usage.json must live on a PERSISTENT disk or issued keys are lost on redeploy.

SECURITY
  config.env holds secrets: never upload it. YOUR_API_KEY is easy to guess; for a public server use:
  node -e "console.log('nc_'+require('crypto').randomBytes(12).toString('hex'))"
