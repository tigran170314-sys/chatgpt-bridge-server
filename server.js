const http = require("http");
const crypto = require("crypto");
const { WebSocketServer, WebSocket } = require("ws");

const PORT = Number(process.env.PORT || 3000);
const BRIDGE_TOKEN = process.env.BRIDGE_TOKEN;

if (!BRIDGE_TOKEN || BRIDGE_TOKEN.length < 32) {
  console.error("CONFIG_ERROR: BRIDGE_TOKEN must be set and at least 32 characters");
  process.exit(1);
}

const tasks = [];
const clients = new Set();

function authorized(req) {
  const header = req.headers.authorization || "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = Buffer.from(supplied);
  const b = Buffer.from(BRIDGE_TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ ok: true, service: "chatgpt-bridge-server" }));
  }

  if (!authorized(req)) {
    res.writeHead(401, { "content-type": "application/json" });
    return res.end(JSON.stringify({ error: "unauthorized" }));
  }

  if (req.method === "POST" && req.url === "/api/tasks") {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 1024 * 1024) req.destroy();
    });
    req.on("end", () => {
      try {
        const payload = JSON.parse(body || "{}");
        if (typeof payload.command !== "string" || !payload.command.trim()) {
          res.writeHead(400, { "content-type": "application/json" });
          return res.end(JSON.stringify({ error: "command_required" }));
        }
        const task = {
          id: crypto.randomUUID(),
          command: payload.command,
          createdAt: new Date().toISOString()
        };
        tasks.push(task);
        for (const client of clients) {
          if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({ type: "task", task }));
          }
        }
        res.writeHead(202, { "content-type": "application/json" });
        res.end(JSON.stringify({ accepted: true, taskId: task.id }));
      } catch {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "invalid_json" }));
      }
    });
    return;
  }

  if (req.method === "GET" && req.url === "/api/status") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ connectedDevices: clients.size, queuedTasks: tasks.length }));
  }

  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ error: "not_found" }));
});

const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
  if (req.url !== "/ws" || !authorized(req)) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    return socket.destroy();
  }
  wss.handleUpgrade(req, socket, head, ws => wss.emit("connection", ws, req));
});

wss.on("connection", ws => {
  clients.add(ws);
  ws.send(JSON.stringify({ type: "connected", message: "ChatGPTBridge server ready" }));

  ws.on("message", raw => {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      ws.send(JSON.stringify({ type: "error", error: "invalid_json" }));
      return;
    }

    if (message.type === "result" && typeof message.taskId === "string") {
      const index = tasks.findIndex(task => task.id === message.taskId);
      if (index !== -1) tasks.splice(index, 1);
      ws.send(JSON.stringify({ type: "result_received", taskId: message.taskId }));
      return;
    }

    ws.send(JSON.stringify({ type: "message_received" }));
  });

  ws.on("close", () => clients.delete(ws));
  ws.on("error", () => clients.delete(ws));
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("SERVER_READY port=" + PORT);
});