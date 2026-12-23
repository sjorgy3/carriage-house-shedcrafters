#!/bin/sh
# Runs SST with credentials from `aws login` (SST can't read login sessions itself). In GitHub Actions
# it uses the short-lived credentials the workflow already set (.github/workflows/deploy.yml).
# `deploy` runs the automated tests first and stops if any fail, then checks the live site
# afterwards. SKIP_TESTS=1 skips both (emergencies only).
if [ "$1" = "deploy" ] && [ "${SKIP_TESTS:-}" != "1" ]; then
  echo "Running tests before deploying (SKIP_TESTS=1 to skip)…"
  npm test || { echo "Tests failed, so nothing was deployed." >&2; exit 1; }
fi
export AWS_REGION="${AWS_REGION:-us-west-2}"
if [ "${GITHUB_ACTIONS:-}" = "true" ]; then
  [ -n "${AWS_ACCESS_KEY_ID:-}" ] && [ -n "${AWS_SESSION_TOKEN:-}" ] || {
    echo "No AWS credentials. Run configure-aws-credentials before this step." >&2; exit 1; }
else
  # On a computer, always use the named profile. Ignore any other AWS credentials that happen to be set.
  creds="$(aws configure export-credentials --profile "${SST_AWS_PROFILE:-carriage}" --format env)" || {
    echo "Sign in first: aws login --profile ${SST_AWS_PROFILE:-carriage}" >&2; exit 1; }
  eval "$creds"
fi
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
npx sst "$@" || exit $?

# After a production deploy, check the live site (read-only: no leads, emails or tracking data)
case " $* " in *" --stage production "*|*" --stage=production "*)
  if [ "$1" = "deploy" ] && [ "${SKIP_TESTS:-}" != "1" ]; then
    echo "Checking the live site…"
    npm run test:smoke || { echo "The deploy finished, but the live site check FAILED. Look at it now." >&2; exit 1; }
  fi;;
esac
