#!/usr/bin/env bash
# STAGE.sh - re-stage the BEAN auth/publishing toolkit into a fresh sandbox session.
# Contains NO secrets; all secret material comes from the platform secret facility.
# Canonical source of truth: scripts/ops/auth/ in the repository (feat/ops-auth-github-app).
# The durable mirror at /home/sync/bean-toolkit is kept in lockstep with it; this
# script stages from its own directory.
# Usage: bash /home/sync/bean-toolkit/STAGE.sh
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p /home/z/.local/bin /home/z/.config/bean-git
chmod 700 /home/z/.config/bean-git 2>/dev/null || true
install -m 700 bean-git-credential bean-auth-status bean-auth-mint-token bean-session-start bean-app-manifest-exchange /home/z/.local/bin/
install -m 700 gh-wrapper.sh /home/z/.local/bin/gh
if [ ! -x /home/z/.local/bin/gh-real ]; then
  curl -fsSL --connect-timeout 15 -o /tmp/gh.tgz https://github.com/cli/cli/releases/download/v2.63.2/gh_2.63.2_linux_amd64.tar.gz
  tar -xzf /tmp/gh.tgz -C /tmp
  install -m 0755 /tmp/gh_2.63.2_linux_amd64/bin/gh /home/z/.local/bin/gh-real
  rm -rf /tmp/gh.tgz /tmp/gh_2.63.2_linux_amd64
fi
grep -q '\.local/bin' /home/z/.bashrc 2>/dev/null || printf '\nexport PATH="$HOME/.local/bin:$PATH"\n' >> /home/z/.bashrc
git config --global credential.https://github.com.helper /home/z/.local/bin/bean-git-credential 2>/dev/null || true
echo "BEAN toolkit staged (Model A + Model B). Verify with: bean-auth-status"
