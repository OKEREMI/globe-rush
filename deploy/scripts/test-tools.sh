#!/usr/bin/env bash
# Tests for the laptop tools gr-admin.sh and release.sh, with a fake AWS CLI,
# a fake GitHub CLI and a throwaway git remote. Touches no real AWS, GitHub or
# tags. Run: bash deploy/scripts/test-tools.sh (CI runs it too).
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
passed=0
ok() { passed=$((passed + 1)); printf '  ok  %s\n' "$1"; }
bad() { printf '  FAIL %s\n' "$1" >&2; [ -f "$work/out" ] && sed 's/^/       /' "$work/out" >&2; exit 1; }

# ------------------------------------------------------------------ gr-admin
echo "gr-admin.sh"
bin="$work/bin"
mkdir -p "$bin"
# The fake "aws ssm start-session": a tiny web server on the forwarded port.
cat >"$bin/aws" <<'EOF'
#!/usr/bin/env bash
echo "$*" >"$FAKE_DIR/aws-args"
[ -n "${FAKE_TUNNEL_FAILS:-}" ] && { echo "An error occurred (ExpiredToken)" >&2; exit 255; }
port=$(printf '%s' "$*" | sed -E 's/.*localPortNumber":\["([0-9]+).*/\1/')
exec python3 -c '
import http.server, sys
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200 if self.path == "/health" else 404); self.end_headers(); self.wfile.write(b"{}")
    def log_message(self, *a): pass
http.server.HTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()' "$port"
EOF
printf '#!/usr/bin/env bash\nexit 0\n' >"$bin/session-manager-plugin"
printf '#!/usr/bin/env bash\necho "$*" >"$FAKE_DIR/opened"\n' >"$bin/cmd.exe"
chmod +x "$bin"/*
export FAKE_DIR="$work"
port=$((34000 + RANDOM % 1000))
tool_path="$bin:/usr/local/bin:/usr/bin:/bin"

# Starts gr-admin like a terminal does (Ctrl+C reaches it), waits for "ready",
# presses Ctrl+C, and reports whether the tunnel closed.
python3 - "$here/gr-admin.sh" "$port" "$tool_path" >"$work/out" 2>&1 <<'EOF' || bad "opens the console and Ctrl+C closes the tunnel"
import os, signal, subprocess, sys, time, socket
script, port, path = sys.argv[1], sys.argv[2], sys.argv[3]
env = dict(os.environ, PATH=path, GR_LOCAL_PORT=port, GR_WAIT_SECONDS="20")
p = subprocess.Popen(["bash", script], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                     preexec_fn=lambda: (os.setpgrp(), signal.signal(signal.SIGINT, signal.SIG_DFL)))
lines = []
for line in p.stdout:
    lines.append(line); print(line, end="")
    if "Press Ctrl+C" in line: break
else:
    sys.exit("never became ready")
os.killpg(p.pid, signal.SIGINT)           # what Ctrl+C in the terminal does
rest = p.stdout.read(); print(rest, end="")
p.wait(timeout=10)
time.sleep(0.5)
s = socket.socket()
closed = s.connect_ex(("127.0.0.1", int(port))) != 0
s.close()
if not closed: sys.exit("port still open after Ctrl+C")
if "tunnel closed." not in rest: sys.exit("no 'tunnel closed' message")
EOF
grep -q -- "--profile globerush --region eu-north-1 --target i-0e16817a8ed5b9ec9 --document-name AWS-StartPortForwardingSession" "$work/aws-args" || bad "uses the owner's profile and the staging server"
grep -q "localPortNumber\":\[\"$port\"\]" "$work/aws-args" && grep -q 'portNumber":\["3000"\]' "$work/aws-args" || bad "forwards the chosen port to the server's 3000"
grep -q "start  http://localhost:$port/admin-ui" "$work/opened" || bad "opens /admin-ui in the Windows browser"
ok "opens the tunnel, waits for /health, opens /admin-ui in the browser, Ctrl+C closes the tunnel"

python3 -m http.server "$port" --bind 127.0.0.1 >/dev/null 2>&1 &
busy=$!
sleep 1
if PATH="$tool_path" GR_LOCAL_PORT="$port" bash "$here/gr-admin.sh" >"$work/out" 2>&1; then kill "$busy"; bad "refuses a port that is already in use"; fi
kill "$busy"; wait "$busy" 2>/dev/null || true
grep -q "already answering on port $port" "$work/out" || bad "says why it stopped (port busy)"
ok "refuses a port another tunnel is using"

if PATH="$tool_path" GR_LOCAL_PORT="$port" FAKE_TUNNEL_FAILS=1 bash "$here/gr-admin.sh" >"$work/out" 2>&1; then bad "stops when the tunnel fails"; fi
grep -q "the tunnel stopped" "$work/out" || bad "explains a failed tunnel"
ok "explains a tunnel that fails (expired keys, wrong profile)"

if PATH="/usr/bin:/bin" bash "$here/gr-admin.sh" >"$work/out" 2>&1; then bad "needs the AWS CLI"; fi
grep -q "AWS CLI isn't installed" "$work/out" || bad "says the AWS CLI is missing"
ok "says when the AWS CLI or plugin is missing"

# ------------------------------------------------------------------ release
echo "release.sh"
git init --quiet --bare --initial-branch=main "$work/origin.git"
git clone --quiet "$work/origin.git" "$work/repo" 2>/dev/null
repo="$work/repo"
git -C "$repo" config user.email test@example.com
git -C "$repo" config user.name Test
mkdir -p "$repo/deploy/scripts"
cp "$here/release.sh" "$repo/deploy/scripts/"
git -C "$repo" add . && git -C "$repo" commit --quiet -m "first" && git -C "$repo" push --quiet origin main 2>/dev/null
# The fake "gh run list": prints $FAKE_CI ("completed success", "none", ...).
cat >"$bin/gh" <<'EOF'
#!/usr/bin/env bash
echo "$*" >"$FAKE_DIR/gh-args"
echo "${FAKE_CI:-completed success}"
EOF
chmod +x "$bin/gh"
release() { (cd "$repo" && PATH="$bin:/usr/local/bin:/usr/bin:/bin" bash deploy/scripts/release.sh "$@") >"$work/out" 2>&1; }
remote_tags() { git -C "$work/origin.git" tag --list | sort -V | tr '\n' ' '; }
commit() { echo "$1" >>"$repo/file" && git -C "$repo" add file && git -C "$repo" commit --quiet -m "$1" && git -C "$repo" push --quiet origin main 2>/dev/null; }

release && bad "needs patch, minor or major"
grep -q "which kind of release" "$work/out" || bad "asks which kind"
ok "asks which kind of release"

FAKE_CI="in_progress " release patch --yes && bad "waits for CI"
grep -q "CI is still running" "$work/out" || bad "says CI is running"
FAKE_CI="completed failure" release patch --yes && bad "refuses red CI"
grep -q "CI failed" "$work/out" || bad "says CI failed"
FAKE_CI="none" release patch --yes && bad "refuses when CI hasn't run"
grep -q "CI hasn't run" "$work/out" || bad "says CI hasn't run"
[ -z "$(remote_tags)" ] || bad "pushed nothing while CI wasn't green"
ok "refuses unless CI passed on this exact commit"
grep -q -- "--commit $(git -C "$repo" rev-parse HEAD)" "$work/gh-args" && grep -q -- "--branch main" "$work/gh-args" || bad "asks CI about this exact commit on main"

echo n | (cd "$repo" && PATH="$bin:/usr/local/bin:/usr/bin:/bin" bash deploy/scripts/release.sh patch) >"$work/out" 2>&1 && bad "a 'no' pushes nothing"
[ -z "$(remote_tags)" ] || bad "pushed after a 'no'"
ok "pushes nothing when you answer no"

echo y | (cd "$repo" && PATH="$bin:/usr/local/bin:/usr/bin:/bin" bash deploy/scripts/release.sh patch) >"$work/out" 2>&1 || bad "first release"
[ "$(remote_tags)" = "v0.1.0 " ] || bad "the first release is v0.1.0 (got $(remote_tags))"
grep -q "journalctl -u globe-rush-pull-deploy -f" "$work/out" || bad "says how to watch the pull deploy"
ok "the first release is v0.1.0, and it says how to watch the deploy"

release patch --yes && bad "refuses a commit that is already released"
grep -q "already released as v0.1.0" "$work/out" || bad "says it's already released"
ok "refuses a commit that is already released"

commit two && release patch --yes || bad "patch"
commit three && release minor --yes || bad "minor"
commit four && release patch --yes || bad "patch after minor"
commit five && release major --yes || bad "major"
[ "$(remote_tags)" = "v0.1.0 v0.1.1 v0.2.0 v0.2.1 v1.0.0 " ] || bad "versions go up correctly (got $(remote_tags))"
ok "patch, minor and major pick the right next version"

echo six >>"$repo/file"
release patch --yes && bad "refuses unsaved changes"
grep -q "unsaved changes" "$work/out" || bad "says there are unsaved changes"
git -C "$repo" checkout --quiet -- file
ok "refuses unsaved changes"

git -C "$repo" commit --quiet --allow-empty -m "not pushed"
release patch --yes && bad "refuses commits GitHub doesn't have"
grep -q "commits GitHub doesn't have" "$work/out" || bad "says to push first"
git -C "$repo" reset --quiet --hard origin/main
git clone --quiet "$work/origin.git" "$work/other" 2>/dev/null
git -C "$work/other" -c user.email=t@e -c user.name=T commit --quiet --allow-empty -m "someone else" && git -C "$work/other" push --quiet origin main 2>/dev/null
release patch --yes && bad "refuses when behind GitHub"
grep -q "behind GitHub" "$work/out" || bad "says to pull"
ok "refuses when main isn't exactly what GitHub has"

git -C "$repo" checkout --quiet -b feature
release patch --yes && bad "refuses other branches"
grep -q "you are on 'feature'" "$work/out" || bad "says which branch"
ok "refuses anything but main"

echo "all $passed tool tests passed"
