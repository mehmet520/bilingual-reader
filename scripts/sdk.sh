# sdk.sh - the macOS SDK the app, its helpers and the tests are built with: the newest 26.x of the Command Line Tools, else the one of the developer folder
# chosen with xcode-select (a Mac that has only Xcode). Read with ". scripts/sdk.sh"; SDK="$(macos_sdk)"

macos_sdk() {
  # no match is no error: under "set -euo pipefail" the assignment ended the build here without a word
  local sdk
  sdk="$(ls -d "${CLT_SDKS:-/Library/Developer/CommandLineTools/SDKs}"/MacOSX26.*.sdk 2>/dev/null | sort -V | tail -1 || true)"
  [ -n "$sdk" ] || sdk="$(xcrun --show-sdk-path)"
  printf '%s\n' "$sdk"
}
