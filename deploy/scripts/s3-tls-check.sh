#!/usr/bin/env bash
# Checks that pgBackRest in the database image can reach S3 with TLS
# verification ON (run by smoke-test.sh, so also in CI). It uses fake keys and
# a bucket that doesn't exist, so nothing is read or written: a working TLS
# chain gets as far as S3 refusing the keys (HTTP 403); a missing CA bundle
# fails earlier with "[095] unable to verify certificate".
set -euo pipefail
out=$(docker run --rm -u postgres \
  -e PGBACKREST_REPO1_S3_KEY=AKIAFAKEFAKEFAKEFAKE \
  -e PGBACKREST_REPO1_S3_KEY_SECRET=fakefakefakefakefakefakefakefakefakefake \
  --entrypoint pgbackrest globe-rush-postgres:17 \
  --repo1-type=s3 --repo1-s3-bucket=globe-rush-tls-check-nonexistent --repo1-s3-region=eu-north-1 \
  --repo1-s3-endpoint=s3.eu-north-1.amazonaws.com --log-level-console=error repo-ls 2>&1 || true)
# Here-strings, not "echo | grep -q": with pipefail, grep -q exiting early
# can make the pipe fail and turn a match into a miss.
if grep -q "unable to verify certificate" <<<"$out"; then
  echo "S3 TLS check FAILED: pgBackRest can't verify S3's certificate (CA bundle missing?)"; exit 1
fi
# S3 refused the fake keys: HTTP 403, often with no body ("[039] HTTP request failed with 403").
if grep -qE "\[039\].*403|403 \(Forbidden\)|InvalidAccessKeyId|SignatureDoesNotMatch" <<<"$out"; then
  echo "S3 TLS check: ok (certificate verified; S3 refused the fake keys as expected)"; exit 0
fi
echo "S3 TLS check: unexpected answer:"; head -3 <<<"$out"; exit 1
