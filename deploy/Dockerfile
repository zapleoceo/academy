# Собирается из корня репозитория: docker compose -f deploy/compose.yml build
FROM node:24-alpine AS lessons
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY web/content-plugin ./content-plugin
COPY web/src/content ./src/content
COPY content /src/content
RUN npm run export -- /lessons.json

FROM python:3.12-slim
WORKDIR /app
COPY server/requirements.txt ./
RUN pip install --no-cache-dir --no-compile -r requirements.txt && useradd --uid 10001 --no-create-home academy \
  && install -d -o academy -g academy -m 700 /data
COPY server/academy ./academy
COPY --from=lessons /lessons.json ./lessons.json
RUN chmod 644 lessons.json
USER academy
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 ACADEMY_DATABASE=/data/academy.db ACADEMY_LESSONS=/app/lessons.json
VOLUME /data
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["python", "-c", "import urllib.request as r; r.urlopen('http://127.0.0.1:8000/api/health', timeout=4)"]
# Журнал запросов выключен: в адресе возврата есть одноразовый код входа.
# In pinned Uvicorn, the websockets backend enforces both the message size and the queue limit.
CMD ["uvicorn", "--factory", "academy.main:create_app_from_env", "--host", "0.0.0.0", "--port", "8000", "--no-access-log", "--ws", "websockets", "--ws-max-size", "32768", "--ws-max-queue", "4"]
