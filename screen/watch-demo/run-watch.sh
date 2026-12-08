#!/bin/bash
# S10 demo (F9, 3 Dec): watch an empty extensions folder, then copy the unpacked C02 fixture in after 4 s.
# Rules-only by design (src/watch.mjs), no model. Stops after the first event (--once) or 30 s.
cd "$(dirname "$0")/../.."
D=screen/watch-demo
N=$(cat $D/staging/name.txt)
( sleep 4; cp -R "$D/staging/$N" "$D/extensions/" ) &
exec node bin/xcheck.mjs watch --dir "$D/extensions" --pins pins/approved-t3-2026-11-26.json --log "$D/watch-log.jsonl" --once --timeout 30
