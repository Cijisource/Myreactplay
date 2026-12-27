import json
import logging
import os
from datetime import datetime, timezone

import paho.mqtt.client as mqtt

import db


DEFAULT_TOPICS = (
    "emqx/mansion/watertank/sintex",
    "emqx/mansion/watertank/mini",
)


def _number(payload: dict, key: str, *, integer: bool = False):
    value = payload.get(key)
    if value is None or value == "":
        return None
    try:
        return int(value) if integer else float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"MQTT payload field {key!r} must be numeric") from exc


def _telemetry_values(payload_text: str, cfg: dict) -> tuple:
    try:
        payload = json.loads(payload_text)
    except json.JSONDecodeError as exc:
        raise ValueError("MQTT payload must be valid JSON") from exc
    if not isinstance(payload, dict):
        raise ValueError("MQTT payload must be a JSON object")

    device_id = payload.get("d")
    if not isinstance(device_id, str) or not device_id.strip():
        raise ValueError("MQTT payload field 'd' must contain a DeviceId")

    device_timestamp = _number(payload, "t", integer=True)
    device_datetime = (
        datetime.fromtimestamp(device_timestamp, timezone.utc)
        if device_timestamp is not None
        else None
    )
    received_at = datetime.now(timezone.utc)
    if db.is_azure(cfg):
        device_datetime = device_datetime.replace(tzinfo=None) if device_datetime else None
        received_at = received_at.replace(tzinfo=None)

    return (
        device_id,
        device_timestamp,
        device_datetime,
        _number(payload, "u", integer=True),
        _number(payload, "s"),
        _number(payload, "w"),
        _number(payload, "p"),
        _number(payload, "l"),
        str(payload["r"]) if payload.get("r") is not None else None,
        received_at,
    )


def persist_message(topic: str, payload_text: str) -> None:
    cfg = db.load_config()
    values = _telemetry_values(payload_text, cfg)
    if db.is_azure(cfg):
        table = "dbo.devicetelemetry"
        columns = (
            "[DeviceId], [DeviceTimestamp], [UptimeMs], "
            "[WifiSignal], [WaterLevel], [TankPercentage], [AvailableLitres], "
            "[RefillStatus], [ReceivedAt]"
        )
        values = values[:2] + values[3:]
    else:
        table = "devicetelemetry"
        columns = (
            '"DeviceId", "DeviceTimestamp", "DeviceDateTime", "UptimeMs", '
            '"WifiSignal", "WaterLevel", "TankPercentage", "AvailableLitres", '
            '"RefillStatus", "ReceivedAt"'
        )

    conn = db.connect(cfg)
    try:
        cur = conn.cursor()
        placeholders = ", ".join("%s" for _ in values)
        cur.execute(
            f"INSERT INTO {table} ({columns}) VALUES ({placeholders})",
            values,
        )
        conn.commit()
    finally:
        conn.close()
    logging.info("Stored telemetry from topic %s for device %s", topic, values[0])


def _on_connect(client, userdata, flags, reason_code, properties) -> None:
    if reason_code.is_failure:
        logging.error("MQTT connection failed for topic %s: %s", userdata, reason_code)
        return
    result, _ = client.subscribe(userdata)
    if result != mqtt.MQTT_ERR_SUCCESS:
        logging.error("Failed to subscribe to MQTT topic %s (result %s)", userdata, result)
        return
    logging.info("Subscribed to MQTT topic %s", userdata)


def _on_connect_fail(client, userdata) -> None:
    logging.error("MQTT connection attempt failed for topic %s", userdata)


def _on_message(client, userdata, message) -> None:
    try:
        payload_text = message.payload.decode("utf-8")
        persist_message(message.topic, payload_text)
    except (UnicodeDecodeError, ValueError):
        logging.exception("Invalid MQTT message received from topic %s", message.topic)
    except Exception:
        logging.exception("Failed to store MQTT message from topic %s", message.topic)


def start_subscribers() -> list:
    broker = os.getenv("MQTT_BROKER")
    if not broker:
        raise ValueError("MQTT_BROKER must be configured to start MQTT subscribers")

    port = int(os.getenv("MQTT_PORT", "1883"))
    client_id = os.getenv("MQTT_CLIENT_ID", "backsync-telemetry")
    tls_setting = os.getenv("MQTT_TLS", "").strip().lower()
    use_tls = tls_setting in {"1", "true", "yes", "on"} if tls_setting else port == 8883
    topics = (
        os.getenv("MQTT_TOPIC", DEFAULT_TOPICS[0]),
        os.getenv("MQTT_TOPIC_2", DEFAULT_TOPICS[1]),
    )
    if any(not topic.strip() for topic in topics):
        raise ValueError("Both MQTT_TOPIC and MQTT_TOPIC_2 must be non-empty")
    username = os.getenv("MQTT_USERNAME")
    password = os.getenv("MQTT_PASSWORD")

    clients = []
    try:
        for suffix, topic in zip(("sintex", "mini"), topics):
            client = mqtt.Client(
                callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
                client_id=f"{client_id}-{suffix}",
                userdata=topic,
            )
            if username:
                client.username_pw_set(username, password)
            if use_tls:
                client.tls_set()
            client.on_connect = _on_connect
            client.on_connect_fail = _on_connect_fail
            client.on_message = _on_message
            client.connect_async(broker, port, keepalive=60)
            client.loop_start()
            clients.append(client)
    except Exception:
        stop_subscribers(clients)
        raise

    logging.info("Started %s MQTT subscribers for %s", len(clients), broker)
    return clients


def stop_subscribers(clients: list) -> None:
    for client in clients:
        client.disconnect()
        client.loop_stop()
