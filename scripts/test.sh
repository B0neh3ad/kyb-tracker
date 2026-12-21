#!/bin/bash
set -eu
set -a
. .local/env
set +a
export CRON_SECRET=$(node -p "crypto.randomUUID()")
export APP_ORIGIN=http://localhost:3000
node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000 >.local/server.log 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
sleep 2
kill -0 "$pid"
node_modules/.bin/tsx --test tests/*.test.ts
node tests/mobile.mjs
node tests/guest-donation.mjs
node scripts/gallery.mjs
