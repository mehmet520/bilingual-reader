#!/bin/bash
# sparkle_keys.sh - once, in Terminal: makes the EdDSA key pair that signs the app's updates. The private key goes into the
# login keychain (Sparkle's generate_keys; never into a file or the repository), the public key into sparkle_public_key.txt
# (committed: build_app.sh writes it into the app's Info.plist, the app accepts only updates signed with the private key).
# Running it again keeps the existing key. Moving to another Mac: generate_keys -x <file> exports, -f <file> imports.
set -euo pipefail
K="$(cd "$(dirname "$0")/.." && pwd)"; . "$K/scripts/sparkle.sh"
SP="$(sparkle_dir)"
"$SP/bin/generate_keys" >/dev/null || true          # makes the key if there is none; asks for keychain access
"$SP/bin/generate_keys" -p > "$K/sparkle_public_key.txt"
echo "public key: $(cat "$K/sparkle_public_key.txt")  ->  sparkle_public_key.txt (commit it)"
