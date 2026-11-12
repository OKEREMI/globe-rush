# First deploy on a new server (manual, option C)

On the server through **EC2 → Instances → globe-rush-staging → Connect → Session Manager**. Everything as root (`sudo -i`). No secrets are typed or printed except your own admin login file, which you delete straight after.

## 1. Check the first boot

```bash
sudo -i
cat /var/log/globe-rush-first-boot.log          # "globe-rush first boot done"
docker compose version && docker buildx version # Compose v5.6.1, buildx v0.38.1
```

Servers created before 12 Nov 2026 got Amazon Linux's old buildx (0.12.2): install the pinned one first:

```bash
curl -fsSL -o /usr/local/lib/docker/cli-plugins/docker-buildx \
  https://github.com/docker/buildx/releases/download/v0.38.1/buildx-v0.38.1.linux-arm64
echo "3b83b3731916ba433feccaaa689fe5bcdc81c641d92c8e6c2ea865dfa141c97a  /usr/local/lib/docker/cli-plugins/docker-buildx" | sha256sum -c -
chmod +x /usr/local/lib/docker/cli-plugins/docker-buildx
docker buildx version                           # must say v0.38.1
```

## 2. The read-only deploy key, and the code

```bash
ssh-keygen -t ed25519 -N "" -C globe-rush-staging -f /root/.ssh/globe-rush-deploy
cat /root/.ssh/globe-rush-deploy.pub
```

GitHub → **OKEREMI/globe-rush → Settings → Deploy keys → Add deploy key**: title `globe-rush-staging`, paste the line, **leave "Allow write access" unticked**.

```bash
ssh-keyscan -t ed25519 github.com >> /root/.ssh/known_hosts
export GIT_SSH_COMMAND="ssh -i /root/.ssh/globe-rush-deploy -o IdentitiesOnly=yes"
git clone --branch devops git@github.com:OKEREMI/globe-rush.git /opt/globe-rush
git -C /opt/globe-rush config core.sshCommand "$GIT_SSH_COMMAND"
```

Use `--branch main` once the DevOps work is merged. The deploy scripts always pass the key explicitly (`deploy/scripts/git-ssh.sh`); they don't rely on `~/.ssh/config`.

## 3. Config, deploy, backups

```bash
/opt/globe-rush/deploy/scripts/render-config.sh staging   # "wrote 5 config files from 18 parameters"
/opt/globe-rush/deploy/scripts/deploy.sh origin/devops    # ends with "deployed origin/devops (globe-rush-api:...)"

cd /opt/globe-rush/deploy
docker compose exec -T -u postgres postgres pgbackrest --stanza=globerush stanza-create
./scripts/backup.sh full && ./scripts/backup.sh check && ./scripts/backup.sh dump
cp systemd/* /etc/systemd/system/ && systemctl daemon-reload
systemctl enable --now globe-rush-backup-{full,diff,dump,check}.timer
/opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -a fetch-config -m ec2 -s \
  -c file:/opt/globe-rush/deploy/aws/cloudwatch-agent.json
./scripts/restore-test.sh s3                              # "restore test passed"
```

The pull-deploy timer is copied but **not enabled** until the owner says so (`systemctl enable --now globe-rush-pull-deploy.timer`).

## 4. Your admin login

`docker compose run` uses `globe-rush-api:latest`, which `deploy.sh` (and `rollback.sh`) always point at the running version.

```bash
cd /opt/globe-rush/deploy
docker compose run --rm --user root -v /root:/out api node dist/cli/staff-create.js YOUR_EMAIL admin --out /out/first-admin.txt
cat /root/first-admin.txt    # authenticator key and one-time password
rm /root/first-admin.txt
```

Then from the laptop, port forwarding (`domain-later.md`) → <http://localhost:3300/admin-ui>, sign in, change the password.

## Updating the server's copy of the code

`deploy.sh` checks out the exact version it deploys, so the clone is on a **detached HEAD** on purpose, and `git pull` doesn't apply. To get the newest scripts without deploying:

```bash
git -C /opt/globe-rush fetch --quiet origin
git -C /opt/globe-rush checkout --quiet --detach origin/devops      # origin/main after the merge
```

To deploy, just run `deploy.sh <ref>`: it fetches and checks out by itself.

## If `ssh -T git@github.com` is denied

The scripts don't need `~/.ssh/config`, but to see why ssh skipped it:

```bash
ls -la /root/.ssh                                  # config must be owned by root, not writable by others
ssh -G github.com | grep -iE '^(identityfile|identitiesonly) '
```

If `identityfile` doesn't list `/root/.ssh/globe-rush-deploy`, ssh isn't reading that config (wrong file, permissions, or a different home folder). `ssh -T -i /root/.ssh/globe-rush-deploy -o IdentitiesOnly=yes git@github.com` should say "successfully authenticated ... does not provide shell access".
