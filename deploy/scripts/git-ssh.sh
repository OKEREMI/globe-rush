# Sourced by deploy scripts: git talks to GitHub with the read-only deploy key
# explicitly (never relying on ~/.ssh/config), and only to the known GitHub host key.
export GIT_SSH_COMMAND="ssh -i /root/.ssh/globe-rush-deploy -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/root/.ssh/known_hosts"
