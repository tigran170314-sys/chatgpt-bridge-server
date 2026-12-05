# ChatGPTBridge Server

A small authenticated HTTP/WebSocket relay for the ChatGPTBridge Android app.

## Requirements

- Node.js 18 or newer
- A secret `BRIDGE_TOKEN` of at least 32 characters

## Run locally

```bash
npm install
cp .env.example .env
# Replace BRIDGE_TOKEN in .env with a long random secret
npm start
```

The server listens on `PORT` (default: 3000).

## Endpoints

- `GET /health` — public health check.
- `GET /api/status` — authenticated connected-device and queued-task counts.
- `POST /api/tasks` — authenticated task submission. JSON body: `{"command":"..." }`.
- `GET /ws` — authenticated WebSocket endpoint. Send the token in the HTTP header `Authorization: Bearer <BRIDGE_TOKEN>`.

When a device connects, the server sends `{"type":"connected"}`. New tasks are sent as `{"type":"task","task":{"id":"...","command":"..."}}`. A device can return `{"type":"result","taskId":"...","result":"..." }`.

## Security

- Keep `BRIDGE_TOKEN` private. Do not commit it or put it in a public URL.
- Configure `BRIDGE_TOKEN` as a secret environment variable in the hosting service.
- The Android app must send the same token in its WebSocket Authorization header before it can connect.
- Do not send destructive commands to the device without explicit confirmation in the Android app.

## Current scope

This is the initial relay scaffold. The Android WebSocket client protocol and task confirmation flow must be aligned with this server before remote task execution is enabled.