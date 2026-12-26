#!/usr/bin/env bash
# Starts a throwaway PostgreSQL for development in .local/pg, using locally
# installed server binaries. `docker compose up -d` is the alternative.
#
#   scripts/db-local.sh start|stop|reset
set -euo pipefail
cd "$(dirname "$0")/.."

port=${VELORA_DB_PORT:-54329}
data=${VELORA_DB_DIR:-$PWD/.local/pg}
bin=$(ls -d /usr/lib/postgresql/*/bin /opt/homebrew/opt/postgresql*/bin 2>/dev/null | sort -V | tail -1 || true)
[ -n "$bin" ] || bin=$(dirname "$(command -v initdb || echo /missing/initdb)")
[ -x "$bin/initdb" ] || { echo "PostgreSQL server binaries not found. Use: docker compose up -d" >&2; exit 1; }

# PostgreSQL refuses to run as root, so containers running as root switch user.
as_pg() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }

start() {
  if [ ! -f "$data/PG_VERSION" ]; then
    mkdir -p "$data"
    [ "$(id -u)" = 0 ] && chown -R postgres "$data"
    as_pg "$bin/initdb" -D "$data" -U postgres --auth=trust --encoding=UTF8 --locale=C >/dev/null
  fi
  as_pg "$bin/pg_ctl" -D "$data" -w -l "$data/server.log" \
    -o "-p $port -c listen_addresses=127.0.0.1 -c unix_socket_directories=/tmp -c fsync=off" start >/dev/null
  echo "PostgreSQL is listening on 127.0.0.1:$port"
}
stop() { as_pg "$bin/pg_ctl" -D "$data" -m fast stop >/dev/null 2>&1 || true; }

case "${1:-start}" in
  start) as_pg "$bin/pg_ctl" -D "$data" status >/dev/null 2>&1 || start ;;
  stop) stop ;;
  reset) stop; rm -rf "$data"; start ;;
  *) echo "usage: $0 start|stop|reset" >&2; exit 2 ;;
esac
