# Сервер академии

Вход через Google и Telegram, учётные записи, прогресс, демосчёт и закрытые уроки. Python 3.12, FastAPI, SQLite. Выкладка и ключи: [deploy/README.md](../deploy/README.md).

```bash
pip install -r requirements.txt -r requirements-dev.txt
ruff check . && mypy && pytest -q
```

## Правила

- Урок отдаётся, если он первый, стоит не позже урока из квалификации или идёт за пройденным. Решает `Course.open_items`, единственная дверь к материалам `open_material` в `main.py`.
- Урок становится пройденным только в `progress.submit`: сервер сам сверяет ответы. Порог урока две трети верных, теста модуля `pass_score`. Повтор зачёт не отбирает.
- Верные ответы и пояснения с уроком не отправляются.
- Квалификацию пишет только `progress.record_qualification`: версия вопросов, урок, до которого всё открыто, уровни по темам, дата. Адреса для этого нет намеренно.
- Готовый счёт из браузера сохраняется, но уроков не открывает. Если вместе с ним пришли ответы, сервер проверяет их по порядку курса.
- Две учётные записи объединяются только из кабинета и с подтверждением. Совпадение почты ничего не значит.
- Google входит по OpenID Connect (`oidc.py`), Telegram классическим виджетом (`telegram.py`): `start` отдаёт адрес страницы `/api/auth/telegram/widget`, подпись виджета проверяется токеном бота, живёт 10 минут и принимается один раз. Учётная запись находится по id Telegram.
- Все изменяющие запросы требуют `Origin` сайта. В базе лежат только хеши ключей сеанса и state.

## Контракт для сайта

Готовый клиент: `web/src/account/api.ts`. Запросы идут на тот же адрес, cookie браузер отправляет сам. Код курса сейчас один: `finance`. Материал: номер урока (`1.2`) или итоговый тест (`module-1`).

| Что нужно | Запрос | Ответ |
| --- | --- | --- |
| Получить всё сразу | `GET /api/me` | ниже |
| Прочитать урок | `GET /api/courses/finance/materials/1.2` | `{id, meta, body, image, quiz: [{question, options}], passScore}` |
| Проверить один ответ | `POST .../materials/1.2/check` `{question, option}` | `{correct, explanation}`, ничего не засчитывает |
| Сохранить прохождение | `POST .../materials/1.2/answers` `{answers: [1, 0, 2]}` | `{correct, total, passScore, course}`, где `course` уже с новыми открытыми уроками |
| Перенести прогресс гостя | `POST /api/courses/finance/import` `{results: {"0.1": {correct, total, answers?}}, demo}` | `{demoTaken}`, повторять безопасно |
| Сохранить демосчёт | `PUT /api/demo` `{version, account}` | `{version, account}`; `409` с более новым счётом, если его изменили на другом устройстве |
| Начать вход или привязку | `POST /api/auth/google/start` `{returnTo: "#/...", link}` | `{url}`, туда и перейти |
| Выход | `POST /api/logout`, `POST /api/logout-everywhere` | `204` |
| Объединить или отказаться | `POST` или `DELETE /api/account/merge` | `204` |
| Удалить учётную запись | `DELETE /api/account` | `204` |

```jsonc
// GET /api/me. У гостя user, courses и demo равны null.
{
  "providers": ["google", "telegram"],      // настроенные входы; пусто: кнопок входа нет
  "user": { "id": "...", "name": "...", "identities": [{ "provider": "google", "label": "..." }], "mergeOffer": null },
  "courses": {
    "finance": {
      "results": { "0.1": { "correct": 3, "total": 3, "passed": true } },
      "open": ["0.1", "0.2"],               // что сервер сейчас отдаст
      "qualification": null                 // или { version, startLesson, levels, takenAt }
    }
  },
  "demo": { "version": 0, "account": null } // version 0: счёта ещё нет
}
```

Порядок после входа: `me`; если в браузере есть прогресс гостя, `import`; только после ответа очистить его в браузере; снова `me`. Гость хранит вместе со счётом и `answers`, иначе первый урок после входа придётся пройти ещё раз.

Коды: `401` нужен вход, `403` материал закрыт или запрос с чужого сайта, `404` на `/api/me` значит, что сервер не подключён и сайт работает без входа.
