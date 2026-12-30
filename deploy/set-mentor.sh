#!/usr/bin/env bash
# Владелец запускает этот скрипт на сервере Академии. Ключ не передаётся аргументом.
set +x
set -euo pipefail
umask 077

if (( $# )); then
  echo "Запустите без аргументов. Ключ вводится только в скрытом поле." >&2
  exit 2
fi
file=${ACADEMY_MENTOR_FILE:-/var/www/academy/secrets/mentor.env}
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
mkdir -p "$(dirname "$file")"
exec 9>"$file.lock"
flock -n 9 || { echo "Настройка уже выполняется." >&2; exit 1; }
[[ ! -L "$file" && ( ! -e "$file" || -f "$file" ) ]] || exit 1

echo "Академия · AI-наставник. Нужен ключ проекта academy-lesson-mentor из AIbroker."
IFS= read -rsp "Вставьте ключ и нажмите Enter. Ввод скрыт. " value
echo
if [[ ! $value =~ ^aib_prj_[A-Za-z0-9_-]{43}$ ]]; then
  echo "Формат ключа не подходит. Настройки не изменены." >&2
  exit 1
fi

draft=$(mktemp "$file.XXXXXX")
backup=""
cleanup() {
  rm -f -- "$draft"
  if [[ -n "$backup" ]]; then rm -f -- "$backup"; fi
}
trap cleanup EXIT
printf 'ACADEMY_MENTOR_PROJECT_KEY=%s\n' "$value" > "$draft"
unset value
if [[ -f "$file" ]]; then
  backup=$(mktemp "$file.XXXXXX")
  cp -- "$file" "$backup"
fi
mv -- "$draft" "$file"
apply() {
  ACADEMY_MENTOR_FILE="$file" docker compose -f "$here/compose.yml" up -d --no-build --wait --wait-timeout 60 api
}
if ! apply; then
  if [[ -n "$backup" ]]; then mv -- "$backup" "$file"; else rm -f -- "$file"; fi
  echo "Не удалось запустить API. Восстанавливаю предыдущие настройки." >&2
  apply
  exit 1
fi
echo "Настройка применена. Откройте урок после входа и выберите «Подсказка», затем «Найти пример»."
