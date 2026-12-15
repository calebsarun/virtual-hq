#!/usr/bin/env sh
# Called by the Render cron job "fiber-leaderboard" at 01:00 and 02:00 UTC every day.
# The HQ only posts when it is the 9 PM hour in Eastern time, so exactly one of the two runs posts.
#
# Retries (3 tries, 30 s apart) only when a retry can help: the free HQ server waking up,
# a network error, the feed or the chat being briefly down. It does NOT retry when a person
# has to fix something (webhook not set, wrong token, numbers that don't add up, chat link
# rejected) — it fails at once so the cron run shows red with the reason in the log.
set -eu
: "${HQ_URL:?HQ_URL is not set}"
: "${LEADERBOARD_TOKEN:?LEADERBOARD_TOKEN is not set}"
out="$(mktemp)"
trap 'rm -f "$out"' EXIT
for attempt in 1 2 3; do
  code="$(curl -sS -o "$out" -w '%{http_code}' --max-time 120 -X POST \
    -H "Authorization: Bearer ${LEADERBOARD_TOKEN}" "${HQ_URL%/}/api/leaderboard?scheduled=1" || echo 000)"
  cat "$out"; echo
  case "$code" in
    2??) exit 0 ;;
    401) echo "HQ refused the token (LEADERBOARD_TOKEN differs between the cron job and the HQ)" >&2; exit 1 ;;
  esac
  if grep -qE '"code":"(not_configured|invalid_numbers|chat_rejected)"' "$out"; then
    echo "not retrying: needs a person to fix (HTTP ${code})" >&2
    exit 1
  fi
  [ "$attempt" -lt 3 ] && { echo "attempt ${attempt} failed (HTTP ${code}), retrying in 30s" >&2; sleep 30; }
done
echo "gave up after 3 attempts" >&2
exit 1
