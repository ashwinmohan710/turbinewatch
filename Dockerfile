FROM node:22-alpine AS web
WORKDIR /web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY turbinewatch/ turbinewatch/
COPY recordings/ recordings/
COPY --from=web /web/dist web/dist
CMD ["sh", "-c", "python -m turbinewatch.db && exec uvicorn turbinewatch.server:app --host 0.0.0.0 --port 8000"]
