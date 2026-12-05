#!/bin/bash
# run.sh - runs one GUI scenario with BR Test Driver in the user's login session (works from SSH) and prints result.json.
#   bash tests/driver/run.sh tests/driver/scenarios/services-menu.json [--no-prompt]
# The result folder (result.json, screenshots) is printed at the end; it is a temporary folder.
set -u
D="$(cd "$(dirname "$0")" && pwd)"; S="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; R="$(mktemp -d -t br-driver)"
bash "$D/build_driver.sh" >/dev/null
"$D/BR-Test-Driver.app/Contents/MacOS/BR-Test-Driver" --check "$S" || exit 2
# open -W: the driver runs as its own app (its own permissions), in the GUI session, and open waits until it ends
/usr/bin/open -W -n -a "$D/BR-Test-Driver.app" --args "$S" "$R" "${@:2}"
cat "$R/result.json" 2>/dev/null || echo '{"error": "no result.json"}'
echo "result folder: $R"
