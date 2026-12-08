#!/bin/sh
# Runs SST with credentials from `aws login` (SST can't read login sessions itself).
export AWS_REGION="${AWS_REGION:-us-west-2}"
creds="$(aws configure export-credentials --profile "${SST_AWS_PROFILE:-carriage}" --format env)" || {
  echo "Sign in first: aws login --profile ${SST_AWS_PROFILE:-carriage}" >&2; exit 1; }
eval "$creds"
unset AWS_PROFILE

# Next 16's image optimizer requires these WebAssembly fallbacks, and OpenNext fails to bundle
# without them. npm skips them by platform, so add them here (not saved to package.json).
if [ "$1" = "deploy" ] && [ ! -d node_modules/@next/safe-image-optimization-freebsd-wasm ]; then
  v="$(node -p 'require("@next/safe-image-optimization/package.json").version')"
  npm install --no-save --force \
    "@next/safe-image-optimization-wasm32@$v" \
    "@next/safe-image-optimization-freebsd-wasm@$v" \
    "@next/safe-image-optimization-webcontainers-wasm@$v" >/dev/null || exit 1
fi
exec npx sst "$@"
