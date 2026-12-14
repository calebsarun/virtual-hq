#!/usr/bin/env sh
# Called by the Render cron job "fiber-leaderboard" at 01:00 and 02:00 UTC every day.
# The HQ only posts when it is the 9 PM hour in Eastern time, so exactly one of the two runs posts.
# The free HQ server may be asleep, so give it time to wake up and retry once.
set -eu
: "${HQ_URL:?HQ_URL is not set}"
: "${LEADERBOARD_TOKEN:?LEADERBOARD_TOKEN is not set}"
for attempt in 1 2 3; do
  if curl -fsS --max-time 120 -X POST -H "Authorization: Bearer ${LEADERBOARD_TOKEN}" "${HQ_URL%/}/api/leaderboard?scheduled=1"; then
    echo; exit 0
  fi
  echo "attempt ${attempt} failed, retrying in 30s" >&2
  sleep 30
done
exit 1
