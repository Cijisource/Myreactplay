FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

COPY requirements-app.txt ./
RUN pip install -r requirements-app.txt

COPY app.py db.py mqtt_subscriber.py ./
COPY database ./database

CMD ["python", "app.py"]
