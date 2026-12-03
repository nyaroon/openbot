#!/bin/sh
set -eu

# Copies the source of Signal and the TURN relay at HEAD to the Jujurly server, then builds and
# starts them there. The server needs Docker with Compose, and `/opt/jujurly/remote.env` (see
# `remote/jujurly.env.example`). Run from the repository root:
#
#   sh scripts/deploy-remote-jujurly.sh [user@host]
#
# The earlier source stays in `/opt/jujurly/src.old`. The secrets stay on the server.

target="${1:-ubuntu@43.173.40.114}"
commit="$(git rev-parse --short HEAD)"

# Only the files that `remote/api/Dockerfile` and `remote/coturn/Dockerfile` copy. Not
# `remote/.env.production`: it has the encrypted values of the OpenBot project.
git archive HEAD -- \
  package.json bun.lock patches .dockerignore \
  apps/auth-api/package.json 'packages/*/package.json' \
  packages/contracts packages/i18n \
  remote ':(exclude)remote/.env.production' |
  ssh "$target" '
    set -eu
    sudo rm -rf /opt/jujurly/src.new
    sudo mkdir -p /opt/jujurly/src.new
    sudo tar -x -C /opt/jujurly/src.new
    sudo rm -rf /opt/jujurly/src.old
    if [ -d /opt/jujurly/src ]; then sudo mv /opt/jujurly/src /opt/jujurly/src.old; fi
    sudo mv /opt/jujurly/src.new /opt/jujurly/src
  '

ssh "$target" "
  set -eu
  cd /opt/jujurly/src/remote
  sudo OPENBOT_SOURCE_COMMIT=$commit docker compose --env-file /opt/jujurly/remote.env \
    -f compose.yaml -f compose.jujurly.yaml up -d --build --remove-orphans
  sudo docker compose --env-file /opt/jujurly/remote.env -f compose.yaml -f compose.jujurly.yaml ps
"
