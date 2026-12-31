#!/usr/bin/env bash
# Обновить сервер академии до main: sudo bash /var/www/academy/repo/deploy/update.sh
# Образ собирает и проверяет CI, здесь он только скачивается. Пока образа нет, ничего не меняется.
# Если новая версия не поднялась, скрипт возвращает прежний образ и завершается с кодом 1.
set -euo pipefail

main() {
  cd "$(dirname "${BASH_SOURCE[0]}")/.."
  local sha image revision
  exec 9>"$(git rev-parse --absolute-git-dir)/academy-update.lock"
  flock -n 9 || { echo "Обновление уже идёт." >&2; exit 1; }

  git fetch -q origin main
  sha=$(git rev-parse origin/main)
  image="ghcr.io/zapleoceo/academy-api:$sha"
  docker pull -q "$image" || { echo "Образа $sha нет: дождись зелёного CI в main. Ничего не изменено." >&2; exit 1; }
  revision=$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")
  [[ $revision == "$sha" ]] || { echo "Образ собран из другого коммита: $revision. Ничего не изменено." >&2; exit 1; }
  if [[ $(docker inspect -f '{{.Image}}' academy-api) == "$(docker image inspect -f '{{.Id}}' "$image")" ]]; then
    echo "Версия $sha уже работает."
    return
  fi

  bash deploy/backup.sh
  docker tag "$(docker inspect -f '{{.Image}}' academy-api)" academy-api:previous
  git checkout -q main
  git merge -q --ff-only origin/main
  docker tag "$image" academy-api
  if ! up; then
    echo "Версия $sha не поднялась, возвращаю прежнюю." >&2
    docker logs --tail 50 academy-api >&2 || true
    docker tag academy-api:previous academy-api
    up
    exit 1
  fi
  docker tag "$image" "academy-api:${sha:0:7}"
  docker rmi "$image" > /dev/null    # снимается только лишнее имя, сам образ остаётся
  curl -fsS http://127.0.0.1:8011/api/health
  echo " Работает $sha"
}

up() { docker compose -f deploy/compose.yml up -d --no-build --wait --wait-timeout 60; }

main
