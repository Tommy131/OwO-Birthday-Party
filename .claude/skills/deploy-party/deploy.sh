#!/usr/bin/env bash
# Deploys the committed HEAD of this repository to the party server, with a backup, a rehearsal
# on a copy of the database, automatic rollback and an outside check. Read SKILL.md first.
#
#   deploy.sh status            read-only look at the server
#   deploy.sh release           back up, upload HEAD, build the image (does NOT touch the live app)
#   deploy.sh rehearse          start the new image on a copy of the database (port 3999)
#   deploy.sh switch            switch the live app to the new image; rolls back if unhealthy
#   deploy.sh verify            check the public site from outside
#   deploy.sh rollback <rel>    switch back to a release, e.g. 20261201-bc16e35
#   deploy.sh all               release + rehearse + switch + verify
#
# Everything above `status` changes the server: run it only after the user asked for a deploy.
set -euo pipefail

SSH_KEY="${DEPLOY_SSH_KEY:-$HOME/.ssh/id_rsa_agent}"
SSH_HOST="${DEPLOY_HOST:-agent@proc-s1.owoserver.com}"
SSH_PORT="${DEPLOY_PORT:-2045}"
PUBLIC_URL="${DEPLOY_URL:-https://party.hanskijay.dev}"
CONTAINER="${DEPLOY_CONTAINER:-owo-birthday-party}"
REMOTE_DIR='$HOME/owo-birthday-party'
STATE="${DEPLOY_STATE:-${TMPDIR:-/tmp}/owo-deploy-state}"

remote() { ssh -i "$SSH_KEY" -p "$SSH_PORT" -o BatchMode=yes -o ConnectTimeout=15 "$SSH_HOST" "$@"; }
# Runs a script from stdin on the server; arguments become $1, $2 …
remote_script() { remote bash -s -- "$@"; }
say() { printf '\n== %s\n' "$*"; }

save_state() { printf '%s %s %s %s\n' "$1" "$2" "$3" "$4" > "$STATE"; }
load_state() {
  [ -f "$STATE" ] || { echo "No release prepared yet: run 'release' first." >&2; exit 1; }
  read -r TS REL OLD SHA < "$STATE"
}

cmd_status() {
  say "Live release, container, disk"
  remote_script <<'REMOTE'
cd "$HOME/owo-birthday-party"
echo "current -> $(readlink current)"
docker ps --filter name=owo-birthday-party --format '{{.Image}}  {{.Status}}'
echo "releases: $(ls releases | grep -v build.log | tr '\n' ' ')"
echo "backups:  $(ls backups | tr '\n' ' ')"
df -h . | tail -1
echo "healthz:  $(curl -s http://127.0.0.1:3000/api/healthz)"
python3 - <<'PY'
import sqlite3
c = sqlite3.connect('file:shared/data/party.db?mode=ro', uri=True)
for table in ('game_sessions', 'side_game_sessions'):
    try:
        print(f'{table}: {c.execute(f"select count(*) from {table}").fetchone()[0]} running or open')
    except sqlite3.Error as error:
        print(f'{table}: {error}')
print('invitations:', c.execute('select count(*) from invitations').fetchone()[0])
PY
REMOTE
}

cmd_release() {
  local sha ts rel old
  sha="$(git rev-parse --short HEAD)"
  ts="$(date -u +%Y%m%dT%H%M%SZ)"
  rel="$(date -u +%Y%m%d)-$sha"
  old="$(remote 'readlink "$HOME/owo-birthday-party/current"' | sed 's|^releases/||')"

  say "Deploying commit $sha as $rel (live now: $old)"
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    echo "NOTE: uncommitted changes exist. Only committed work ships (git archive HEAD):"
    git status --short --untracked-files=no | sed 's/^/   /'
  fi
  if remote "test -e \"\$HOME/owo-birthday-party/releases/$rel\""; then
    echo "Release $rel already exists on the server (same commit deployed today)." >&2
    echo "Remove it first if you really want to rebuild: ssh … 'rm -rf ~/owo-birthday-party/releases/$rel*'" >&2
    exit 1
  fi

  say "Backing up the database, compose file and env file (contents are never printed)"
  remote_script "$ts" <<'REMOTE'
set -e
cd "$HOME/owo-birthday-party"
ts="$1"
umask 077
mkdir -p "backups/$ts"
chmod 700 "backups/$ts"
python3 - "$ts" <<'PY'
import sqlite3, sys
ts = sys.argv[1]
src = sqlite3.connect('shared/data/party.db')
dst = sqlite3.connect(f'backups/{ts}/party.db')
src.backup(dst)          # safe while the app is running
dst.close(); src.close()
print('integrity_check:', sqlite3.connect(f'backups/{ts}/party.db').execute('pragma integrity_check').fetchone()[0])
PY
cp compose.yml "backups/$ts/"
cp shared/party.env "backups/$ts/"
chmod 600 "backups/$ts/"*
ls "backups/$ts"
REMOTE

  say "Uploading the committed sources"
  # Only tracked files of HEAD: nothing from the working tree, no secrets, no node_modules.
  git archive HEAD -- . ':(exclude)tests' ':(exclude)docs' \
    | remote "set -e; mkdir \"\$HOME/owo-birthday-party/releases/$rel\"; tar -x -C \"\$HOME/owo-birthday-party/releases/$rel\"; echo $sha > \"\$HOME/owo-birthday-party/releases/$rel/REVISION\""

  say "Building the image (this does not touch the running app)"
  # The server has no buildx: `docker build` fails, `docker compose build` works.
  printf 'name: owo-birthday-party-build\nservices:\n  app:\n    build:\n      context: /home/agent/owo-birthday-party/releases/%s\n      dockerfile: deploy/Dockerfile\n    image: owo-birthday-party:%s\n' "$rel" "$rel" \
    | remote 'cat > /tmp/build-party.yml'
  if remote "cd \"\$HOME/owo-birthday-party\" && docker compose -f /tmp/build-party.yml build > releases/$rel.build.log 2>&1"; then
    echo "BUILD_OK"
    remote 'rm -f /tmp/build-party.yml'
  else
    echo "BUILD FAILED. Last lines of the log:" >&2
    remote "tail -25 \"\$HOME/owo-birthday-party/releases/$rel.build.log\"" >&2 || true
    remote "rm -f /tmp/build-party.yml; rm -rf \"\$HOME/owo-birthday-party/releases/$rel\" \"\$HOME/owo-birthday-party/releases/$rel.build.log\""
    echo "The failed release was removed; nothing live was touched. See SKILL.md > Troubleshooting." >&2
    exit 1
  fi
  save_state "$ts" "$rel" "$old" "$sha"
  echo "Ready to rehearse and switch: $rel (backup $ts)"
}

cmd_rehearse() {
  load_state
  say "Rehearsing $REL on a copy of the production database (port 3999)"
  remote_script "$TS" "$REL" <<'REMOTE'
set -e
cd "$HOME/owo-birthday-party"
ts="$1"; rel="$2"
if ss -ltn 2>/dev/null | grep -q ':3999 '; then echo "port 3999 is busy" >&2; exit 1; fi
rm -rf /tmp/rehearsal
mkdir -m 777 /tmp/rehearsal
cp "backups/$ts/party.db" /tmp/rehearsal/party.db
chmod 666 /tmp/rehearsal/party.db           # the container runs as uid 1001, not as us
docker rm -f party-rehearsal >/dev/null 2>&1 || true
docker run -d --name party-rehearsal --user 1001:1001 --env-file shared/party.env \
  -e NODE_ENV=production -e HOST=0.0.0.0 -e PORT=3000 -e TRUST_PROXY=true \
  -p 127.0.0.1:3999:3000 -v /tmp/rehearsal:/app/data/runtime \
  --cap-drop ALL --security-opt no-new-privileges:true "owo-birthday-party:$rel" >/dev/null
sleep 7
echo "healthz:   $(curl -s http://127.0.0.1:3999/api/healthz)"
curl -s -o /dev/null -w 'setup:     %{http_code}\n' http://127.0.0.1:3999/api/setup/status
curl -s -o /dev/null -w 'unauth:    %{http_code} (401 expected)\n' http://127.0.0.1:3999/api/access
echo "log lines with error/fatal: $(docker logs party-rehearsal 2>&1 | grep -ci 'error\|fatal' || true)"
docker rm -f party-rehearsal >/dev/null
rm -rf /tmp/rehearsal
REMOTE
}

cmd_switch() {
  load_state
  say "Switching the live app from $OLD to $REL (rolls back by itself if unhealthy)"
  remote_script "$OLD" "$REL" <<'REMOTE'
set -e
cd "$HOME/owo-birthday-party"
old="$1"; new="$2"
running="$(python3 - <<'PY'
import sqlite3
c = sqlite3.connect('file:shared/data/party.db?mode=ro', uri=True)
n = 0
for table in ('game_sessions', 'side_game_sessions'):
    try: n += c.execute(f"select count(*) from {table}").fetchone()[0]
    except sqlite3.Error: pass
print(n)
PY
)"
echo "game sessions open right now: $running (a new game-session version drops them)"
sed -i "s|image: owo-birthday-party:.*|image: owo-birthday-party:$new|" compose.yml
ln -sfn "releases/$new" current
docker compose up -d --no-build 2>&1 | tail -2
ok=0
for _ in $(seq 1 30); do
  state="$(docker inspect -f '{{.State.Health.Status}}' owo-birthday-party 2>/dev/null || echo none)"
  [ "$state" = healthy ] && ok=1 && break
  sleep 2
done
if [ "$ok" = 1 ]; then
  echo "HEALTHY on $new"
else
  echo "UNHEALTHY -> rolling back to $old" >&2
  docker logs --tail 40 owo-birthday-party 2>&1 | sed 's/^/   | /' >&2 || true
  sed -i "s|image: owo-birthday-party:.*|image: owo-birthday-party:$old|" compose.yml
  ln -sfn "releases/$old" current
  docker compose up -d --no-build 2>&1 | tail -2
  exit 1
fi
docker ps --filter name=owo-birthday-party --format '{{.Image}}  {{.Status}}'
echo "log lines with error/fatal: $(docker logs --tail 40 owo-birthday-party 2>&1 | grep -ci 'error\|fatal' || true)"
REMOTE
}

cmd_verify() {
  say "Public site: $PUBLIC_URL"
  # Full URLs only: Git Bash would rewrite a bare "/api/..." argument into a Windows path,
  # and MSYS_NO_PATHCONV=1 would in turn break curl's "-o /dev/null" (exit 23).
  for path in / /games /tv /api/setup/status /api/healthz /api/access /api/countdown /og-invite.jpg; do
    printf '%-22s' "$path"
    curl -s -o /dev/null -w '%{http_code}\n' "$PUBLIC_URL$path"
  done
  echo "(expected: 200 for pages, /api/access and /api/countdown 401 without a login)"
  echo "healthz: $(curl -s "$PUBLIC_URL/api/healthz")"
}

cmd_rollback() {
  local target="${1:?usage: deploy.sh rollback <release, e.g. 20261201-bc16e35>}"
  say "Rolling back to $target"
  remote_script "$target" <<'REMOTE'
set -e
cd "$HOME/owo-birthday-party"
target="$1"
test -d "releases/$target" || { echo "no such release: $target" >&2; exit 1; }
docker image inspect "owo-birthday-party:$target" >/dev/null
sed -i "s|image: owo-birthday-party:.*|image: owo-birthday-party:$target|" compose.yml
ln -sfn "releases/$target" current
docker compose up -d --no-build 2>&1 | tail -2
sleep 8
docker ps --filter name=owo-birthday-party --format '{{.Image}}  {{.Status}}'
REMOTE
}

case "${1:-}" in
  status)   cmd_status ;;
  release)  cmd_release ;;
  rehearse) cmd_rehearse ;;
  switch)   cmd_switch ;;
  verify)   cmd_verify ;;
  rollback) shift; cmd_rollback "$@" ;;
  all)      cmd_release; cmd_rehearse; cmd_switch; cmd_verify ;;
  *)        sed -n '2,16p' "$0"; exit 2 ;;
esac
