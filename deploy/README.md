# Выкладка сервера академии

Один контейнер `academy-api` с пределом памяти 128 МБ, порт только `127.0.0.1:8011`, база SQLite на томе `academy-data`.

Почему SQLite: процесс один, записей мало, отдельный Postgres занял бы ещё 50-100 МБ на почти полном сервере и потребовал бы своего обслуживания. Общий Postgres другого проекта связал бы академию с его остановками. Перейти на Postgres стоит, если понадобится второй экземпляр сервера.

## 1. Первый запуск

Порядок не важен для посетителей: без сервера и без ключей сайт работает как раньше.

```bash
git clone https://github.com/zapleoceo/academy.git /var/www/academy/repo
cd /var/www/academy/repo
docker compose -f deploy/compose.yml up -d --build --wait
docker tag academy-api academy-api:$(git rev-parse --short HEAD)
curl -s http://127.0.0.1:8011/api/me    # "providers":[] пока ключей нет

cp -a /etc/nginx/sites-available/academy /root/academy-nginx.bak
cp deploy/nginx/academy.conf /etc/nginx/sites-available/academy
nginx -t && systemctl reload nginx
```

Сайт выкладывается как прежде: сборка `web/dist` в `/var/www/academy/releases/<commit>`, ссылка `current`. Уроки лежат внутри образа, поэтому после их изменения нужны и сборка сайта, и `bash deploy/update.sh`.

Резервная копия, каждую ночь в 3:50:

```bash
echo '50 3 * * * root /var/www/academy/repo/deploy/backup.sh >> /var/log/academy-backup.log 2>&1' > /etc/cron.d/academy-backup
chmod 644 /etc/cron.d/academy-backup
bash deploy/backup.sh
```

Восстановление:

```bash
docker compose -f deploy/compose.yml stop
docker run --rm --user 0 -v academy-data:/data -v /var/backups/vera/academy/daily/ДАТА:/copy:ro academy-api \
  sh -c 'rm -f /data/academy.db-wal /data/academy.db-shm && install -o academy -g academy -m 600 /copy/academy.db /data/academy.db'
docker compose -f deploy/compose.yml up -d --wait
```

## 2. Ключ Google

1. Открой <https://console.cloud.google.com/>, вверху выбери проект или создай новый: «New project», имя `Shag k rynku`.
2. Меню → «APIs & Services» → «OAuth consent screen» (раздел называется «Google Auth Platform»). Нажми «Get started».
3. App name: `Шаг к рынку`. User support email: выбери свою почту из списка, её увидят ученики. Audience: `External`. Contact information: своя почта. Согласись с правилами и нажми «Create».
4. «Branding»: Application home page `https://academy.zapleo.com/`, Privacy policy link `https://academy.zapleo.com/privacy.html`, Authorized domains `zapleo.com`. Логотип не добавляй: с ним понадобится проверка Google. Сохрани.
5. «Data access» → «Add or remove scopes»: отметь только `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`. Сохрани.
6. «Audience» → «Publish app» → подтвердить. Статус должен стать «In production».
7. «Clients» → «Create client». Application type: `Web application`. Name: `academy`.
   - Authorized JavaScript origins: оставь пустым.
   - Authorized redirect URIs: `https://academy.zapleo.com/api/auth/google/callback`
8. Нажми «Create» и не закрывай окно: Client ID и Client secret понадобятся в шаге 4. Позже секрет целиком не покажут.

Пока Google не проверил название, на экране входа будет написано `zapleo.com` вместо «Шаг к рынку». Вход при этом работает.

## 3. Бот Telegram

Вход сделан классическим виджетом Telegram. Бот нужен отдельный, только для академии: домен у виджета один на бота, а бот, переключённый на «OpenID Connect», виджет больше не поддерживает.

1. Открой в Telegram <https://t.me/BotFather>, отправь `/newbot`. Имя: `Шаг к рынку`. Адрес бота: любой свободный, оканчивается на `bot`.
2. Отправь `/setdomain`, выбери этого бота и пришли `academy.zapleo.com`.
3. Раздел «Login Widget» в мини-приложении BotFather не открывай и на OpenID Connect не переключай.
4. Токен, который прислал BotFather, введи только на сервере (шаг 4). Никому его не отправляй: с ним можно управлять ботом и подделать вход в академию.

## 4. Ввести ключи

На сервере, по одному разу для каждого входа. Для Google скрипт спросит Client ID и секрет, для Telegram имя бота и токен; секрет и токен на экране не появятся и в историю не попадут.

```bash
bash /var/www/academy/repo/deploy/set-keys.sh google
bash /var/www/academy/repo/deploy/set-keys.sh telegram
```

Проверка: на <https://academy.zapleo.com/#/login> появится кнопка. Войди, выйди, войди ещё раз.

Убрать вход: удали две его строки из `/var/www/academy/secrets/auth.env` и выполни `docker compose -f deploy/compose.yml up -d`. Если секрет утёк, создай новый там же, где брал старый (токен бота: `/revoke` в BotFather), и введи его тем же скриптом.

## 5. Обновление и откат

Обновляй сначала сервер, потом сайт; откатывай в обратном порядке. Новый сайт может отправить старому серверу поля, которых тот не знает: перенос прогресса гостя тогда подождёт в браузере до обновления сервера.

Перед обновлением запиши, что стоит сейчас, и сделай копии:

```bash
cd /var/www/academy/repo
readlink -f /var/www/academy/current    # папка сайта
docker image ls academy-api             # теги образов: коммит, из которого образ собран
cp -a /etc/nginx/sites-available/academy /root/academy-nginx.bak
bash deploy/backup.sh
```

Коммит сервера показывает только тег образа. `git rev-parse HEAD` для этого не годится: репозиторий обновляется вместе с сайтом, а образ мог остаться прежним.

Обновление сервера. Образ собирает и проверяет CI: после слияния в `main` задание `publish` кладёт его в `ghcr.io/zapleoceo/academy-api:<коммит>`, на сервере ничего не собирается. Скрипт скачивает образ, сверяет в нём коммит, делает копию базы, помечает работающий образ как `previous` и поднимает новый. Если новый не поднялся, он сам возвращает прежний. Запускай его и после отката: репозиторий он переведёт на `main` сам.

```bash
bash deploy/update.sh
```

**Сайт.** Прежние сборки лежат рядом, откат это смена ссылки. Контейнер и nginx не трогаем.

```bash
ls -lt /var/www/academy/releases
ln -sfn /var/www/academy/releases/ПРЕЖНИЙ_КОММИТ /var/www/academy/current.new
mv -T /var/www/academy/current.new /var/www/academy/current
curl -sI https://academy.zapleo.com/ | head -1
```

**nginx.** Проверка стоит до перезагрузки: с ошибкой в настройках работающий nginx не изменится.

```bash
cp -a /root/academy-nginx.bak /etc/nginx/sites-available/academy
nginx -t && systemctl reload nginx
```

**Сервер.** Возвращаем прежний образ, база остаётся на месте.

```bash
cd /var/www/academy/repo
docker tag academy-api:previous academy-api    # или academy-api:ПРЕЖНИЙ_КОММИТ
docker compose -f deploy/compose.yml up -d --no-build --force-recreate --wait
curl -s http://127.0.0.1:8011/api/health
```

Нужного образа нет: собери его из прежнего коммита, `git checkout ПРЕЖНИЙ_КОММИТ && docker compose -f deploy/compose.yml up -d --build --wait`. Перед следующим обновлением верни репозиторий: `git checkout main`.

Базу из копии восстанавливай, только если испорчены сами данные: всё, что ученики сделали после копии, пропадёт. Команды в разделе 1. Структура базы меняется только добавлением, поэтому прежний сервер работает и с новой базой.

## Подсказки в уроках

Локальный разбор ответа доступен без микрофона и сети после загрузки урока. Для вошедшего ученика при наличии серверной настройки добавляются два вопроса. AI подбирает фрагмент уже открытого урока. Произвольный текст модели на страницу не попадает.

Для включения нужен отдельный проект Академии в [консоли AIbroker](https://aib.zapleo.com/dashboard) с правом `llm:chat`. Подсказки платных вызовов не делают. Голос использует тот же проект: для него нужны право `llm:live` и общий лимит расходов. Владелец выбирает «Сменить токен» в настройках проекта `academy-lesson-mentor`. На сервере из корня проекта выполните `bash deploy/set-mentor.sh` и вставьте новый токен в скрытое поле. Скрипт сохраняет только `ACADEMY_MENTOR_PROJECT_KEY` в отдельном файле `mentor.env` с правами 0600, не меняет ключи входа и применяет настройки через Compose. Не помещайте ключ в Vite, репозиторий, чат или журнал. При отсутствии ключа сервис остаётся в локальном режиме.

Сервер проверяет сессию, источник запроса и доступ к материалу до чтения кэша. Брокер получает только подготовленный текст шага и абзацы урока. Подбор идёт через `chat:fast` с `no_paid`. Сервер принимает лишь номер существующего абзаца и выдаёт текст из своего файла. При занятости, отказе, долгом ожидании или неверном ответе остаётся локальный разбор. Кэш хранится в памяти процесса по уроку, шагу и типу вопроса.

Проверяйте в тестовой учётной записи. На первом шаге откройте «Подсказка», затем «Найти пример». Сопоставьте текст с материалом урока. Для отключения уберите настройку и пересоздайте контейнер. Уроки и зачёты от неё не зависят.

### Optional shared customer passport (disabled initially)
The Academy teacher optionally reads the SIM projection only for an existing verified Telegram login.
No full persona passport or history is read. Keep both ACADEMY_TEACHER_PASSPORT_* values blank unless an
approved, independently verified end-to-end TLS private service route and a separate dedicated secret
are available. Never use sim.zapleo.com (Flexible TLS terminates in front of an HTTP origin).
This does not activate the teacher voice transport, authorize model spend, or launch Academy.
