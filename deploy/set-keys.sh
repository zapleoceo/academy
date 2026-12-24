#!/usr/bin/env bash
# Ввод ключей входа: sudo bash deploy/set-keys.sh google|telegram
# Секрет при вводе не виден, в историю команд и журналы не попадает.
set -euo pipefail

service=${1:-}
case "$service" in
  google)   prefix=GOOGLE;   id_pattern='^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$' ;;
  telegram) prefix=TELEGRAM; id_pattern='^[0-9]+$' ;;
  *) echo "Укажи, чьи ключи вводишь: google или telegram" >&2; exit 2 ;;
esac

file=${ACADEMY_ENV_FILE:-/var/www/academy/secrets/auth.env}
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

read -rp "Client ID: " client_id
read -rsp "Client secret (на экране не появится): " client_secret
echo
[[ $client_id =~ $id_pattern ]] || { echo "Client ID не похож на ключ $service, ничего не изменено" >&2; exit 1; }
[[ $client_secret =~ ^[A-Za-z0-9_:.~+/=-]{8,}$ ]] || { echo "Secret пустой или с лишними символами, ничего не изменено" >&2; exit 1; }

umask 077
mkdir -p "$(dirname "$file")"
draft=$(mktemp "$file.XXXXXX")
trap 'rm -f "$draft"' EXIT
if [[ -f $file ]]; then grep -v "^${prefix}_CLIENT_" "$file" > "$draft" || true; fi
printf '%s_CLIENT_ID=%s\n%s_CLIENT_SECRET=%s\n' "$prefix" "$client_id" "$prefix" "$client_secret" >> "$draft"
mv "$draft" "$file"

ACADEMY_ENV_FILE=$file docker compose -f "$here/compose.yml" up -d --no-build
echo "Готово: ключи $service записаны, сервер перезапущен."
