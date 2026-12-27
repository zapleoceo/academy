#!/usr/bin/env bash
# Ввод ключей входа: sudo bash deploy/set-keys.sh google|telegram
# Google: Client ID и Client secret. Telegram: имя бота и его токен из BotFather.
# Секрет при вводе не виден, в историю команд и журналы не попадает.
set -euo pipefail

service=${1:-}
case "$service" in
  google)
    prefix=GOOGLE; id_name=GOOGLE_CLIENT_ID; secret_name=GOOGLE_CLIENT_SECRET
    id_label="Client ID"; secret_label="Client secret"
    id_pattern='^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$'
    secret_pattern='^[A-Za-z0-9_:.~+/=-]{8,}$' ;;
  telegram)
    prefix=TELEGRAM; id_name=TELEGRAM_BOT_NAME; secret_name=TELEGRAM_BOT_TOKEN
    id_label="Имя бота без @"; secret_label="Токен бота"
    id_pattern='^[A-Za-z0-9_]{2,29}[Bb][Oo][Tt]$'
    secret_pattern='^[0-9]+:[A-Za-z0-9_-]{30,}$' ;;
  *) echo "Укажи, чьи ключи вводишь: google или telegram" >&2; exit 2 ;;
esac

file=${ACADEMY_ENV_FILE:-/var/www/academy/secrets/auth.env}
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

read -rp "$id_label: " client_id
read -rsp "$secret_label (на экране не появится): " client_secret
echo
[[ $client_id =~ $id_pattern ]] || { echo "$id_label: не похоже на значение для $service, ничего не изменено" >&2; exit 1; }
[[ $client_secret =~ $secret_pattern ]] || { echo "$secret_label: пусто или не тот формат, ничего не изменено" >&2; exit 1; }

umask 077
mkdir -p "$(dirname "$file")"
draft=$(mktemp "$file.XXXXXX")
trap 'rm -f "$draft"' EXIT
if [[ -f $file ]]; then grep -v "^${prefix}_" "$file" > "$draft" || true; fi
printf '%s=%s\n%s=%s\n' "$id_name" "$client_id" "$secret_name" "$client_secret" >> "$draft"
mv "$draft" "$file"

ACADEMY_ENV_FILE=$file docker compose -f "$here/compose.yml" up -d --no-build
echo "Готово: ключи $service записаны, сервер перезапущен."
