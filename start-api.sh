#!/data/data/com.termux/files/usr/bin/bash
cd "$(dirname "$0")"
set -a; . ./config.env; set +a
[ -d node_modules ] || npm install
node server.js
