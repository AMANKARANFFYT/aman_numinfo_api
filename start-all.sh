#!/data/data/com.termux/files/usr/bin/bash
# API in background (log: api.log), bot in front
cd "$(dirname "$0")"
set -a; . ./config.env; set +a
[ -d node_modules ] || npm install
nohup node server.js > api.log 2>&1 &
sleep 2
echo "API started (port $PORT), log: api.log"
node bot.js
