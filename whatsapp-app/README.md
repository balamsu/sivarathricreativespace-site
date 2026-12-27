# Sivarathri Creative Space: WhatsApp Automation API

A **Next.js** WhatsApp automation system built on **Baileys**. Data is kept in a local SQLite database that the app creates itself.

It provides:

- Persistent WhatsApp login via Baileys multi-file auth stored in `./sessions/`
- Auto-generated `instanceId` + API `token` stored in `./data/app.db`
- Secure endpoints to check login status and send text/media messages
- **Interactive button support**: List buttons, Call buttons, URL buttons, Quick reply, Copy buttons

## Important runtime note

Baileys maintains a persistent WebSocket session and requires a **long-lived Node.js server process**.

- ✅ Works with: `next dev`, `next start` on your own server/VPS/VM
- ❌ Not suitable for: serverless deployments (e.g. Vercel Functions)

## Quick QR viewer (UI)

Open: `http://localhost:8021/login`

This page will automatically fetch the credentials, poll `/api/login`, and render the QR code for scanning.

If the QR never appears, use the **Reset session** button on that page or call:

```bash
curl -X POST "http://localhost:8021/api/reset?instanceId=YOUR_INSTANCE_ID&token=YOUR_TOKEN&deleteSession=1"
```

## Setup

**Windows:** double-click `start-windows.bat`. It installs what is needed, starts the app and opens `http://localhost:8021`. Only that computer can open it.

Other systems, or a server:

```bash
npm install
cp .env.example .env.local
npm run build
npm start
```

Open `http://localhost:8021`. The first visit asks you to create the admin username and password, so do this as soon as the app is running: until then, anyone who can open the page can create it.

To change the password, use **Password** on the dashboard. If you forget it, stop the app, run `npm run reset-admin`, start the app and create a new one.

The dashboard, `/api/init`, `/api/list_instances`, `/api/create_instance` and `/api/downtime/*` need this admin login. The other API routes need an `instanceId` and `token`, which you can copy from the dashboard. Use HTTPS in production.

To change the server port, set `PORT` in `.env.local` (this copy uses 8021; without it, the default is 3000).

## Automation

Open **Automation** on the dashboard. It is off until you turn it on.

- **AI replies:** Claude Haiku answers from the business details on that page. Needs a Claude API key.
- **Hand-over:** when a customer needs a person, the contact is marked and you get an alert. The AI stays quiet in a chat for 12 hours after you reply from your phone.
- **Follow-ups:** up to two messages to leads who go quiet, in working hours, at most 20 a day.
- **Reminders and updates:** send now, later, weekly or monthly. A reminder more than 12 hours late is marked missed.
- **STOP:** anyone who replies STOP gets no more automatic messages.

When you change the app's code, change `app-version.txt` too, so `start-windows.bat` rebuilds it.

## Database

The app creates a SQLite database at `./data/app.db` on first start. There is no server, user or password to set up. It needs **Node.js 22.13 or newer**, which has SQLite built in.

| Table | Contents |
| --- | --- |
| `admin` | Admin username and hashed password |
| `instances` | Instance IDs and tokens |
| `webhook` | Webhook settings |
| `downtime_schedules` | Scheduled messages |
| `settings` | Automation settings, including the Claude API key |
| `contacts`, `chat_messages` | Leads, clients and their chats for the AI |
| `scheduled_messages` | Reminders and project updates |
| `messages` | Recent messages, kept 7 days so WhatsApp can retry decryption |

WhatsApp login sessions are stored separately in `./sessions/`. To back up, stop the app and copy `./data/` and `./sessions/`. Keep both private, and run a single server process.

On first run:

1. Create your admin password at `http://localhost:8021`. The first `instanceId` + `token` are created for you.
2. Scan the QR shown with WhatsApp → Linked devices.

The login session persists across server restarts because it is stored in `./sessions/`.

## API (Service Usage)

### 1) Initialize credentials

Creates `./data/app.db` if it doesn’t exist.

```bash
# Needs the admin login cookie:
curl -c cookies.txt -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"YOUR_ADMIN_PASSWORD"}' http://localhost:8021/api/auth/login
curl -b cookies.txt http://localhost:8021/api/init
```

Response includes your `instanceId` and `token`. Keep them secret.

### 2) Check login status

```bash
curl "http://localhost:8021/api/login?instanceId=YOUR_INSTANCE_ID&token=YOUR_TOKEN"
```

If not logged in, response includes a `qr` string you can render as a QR code using any QR library.

### 3) Send a text message (JSON)

```bash
curl -X POST http://localhost:8021/api/send \
  -H "Content-Type: application/json" \
  -d "{\"instanceId\":\"YOUR_INSTANCE_ID\",\"token\":\"YOUR_TOKEN\",\"number\":\"15551234567\",\"message\":\"Hello from API\"}"
```

`number` should be in international format (digits only is fine; `+` is optional).

### 4) Send a message with an attachment (multipart/form-data)

Field name for the file must be `file`.

```bash
curl -X POST http://localhost:8021/api/send \
  -F "instanceId=YOUR_INSTANCE_ID" \
  -F "token=YOUR_TOKEN" \
  -F "number=15551234567" \
  -F "message=Here is the document" \
  -F "file=@./sample.pdf"
```

Uploaded files are stored temporarily under `./tmp/uploads/` and are deleted after sending.

### 5) Send buttons (important formats)

There are two different button payload formats:

- `/api/send` expects an object with `interactiveButtons`
- `/api/send_group` expects a simple array of `{ id, text }`

#### 5.1 Personal chat buttons (`/api/send`)

```bash
curl -X POST http://localhost:8021/api/send \
  -H "Content-Type: application/json" \
  -d '{
    "instanceId":"YOUR_INSTANCE_ID",
    "token":"YOUR_TOKEN",
    "number":"15551234567",
    "type":"buttons",
    "message":"Choose one option",
    "buttons":{
      "title":"Sivarathri Creative Space",
      "subtitle":"Quick actions",
      "footer":"Sent by Sivarathri Creative Space",
      "interactiveButtons":[
        {"name":"quick_reply","buttonParamsJson":"{\"display_text\":\"Yes\",\"id\":\"yes_1\"}"},
        {"name":"cta_url","buttonParamsJson":"{\"display_text\":\"Open Website\",\"url\":\"https://example.com\"}"},
        {"name":"cta_call","buttonParamsJson":"{\"display_text\":\"Call Us\",\"id\":\"+919999999999\"}"}
      ]
    }
  }'
```

#### 5.2 Group buttons (`/api/send_group`)

```bash
curl -X POST http://localhost:8021/api/send_group \
  -H "Content-Type: application/json" \
  -d '{
    "instance_id":"YOUR_INSTANCE_ID",
    "access_token":"YOUR_TOKEN",
    "group_id":"12345-67890@g.us",
    "type":"buttons",
    "message":"Choose one option",
    "buttons":[
      {"id":"yes","text":"Yes"},
      {"id":"no","text":"No"},
      {"id":"help","text":"Need help"}
    ]
  }'
```

#### Button names you can use in `/api/send`

- `quick_reply`
- `cta_url`
- `cta_call`
- `cta_copy`

### 5) Get sender (logged-in) number
## Detailed endpoint reference

### GET /api/init

Generates or returns persistent credentials.

**Response**
```json
{
  "ok": true,
  "instanceId": "inst_...",
  "token": "tok_...",
  "createdAt": "2026-02-06T00:00:00.000Z"
}
```

### GET /api/login

**Query**
- `instanceId` (string)
- `token` (string)

**Response**
```json
{
  "ok": true,
  "status": "QR_REQUIRED" | "READY" | "STARTING",
  "ready": true,
  "authenticated": true,
  "qrRequired": false,
  "qr": "...",
  "qrAt": "2026-02-06T00:00:00.000Z"
}
```

### POST /api/send (JSON)

**Headers**
- `Content-Type: application/json`

**Body**
```json
{
  "instanceId": "inst_...",
  "token": "tok_...",
  "number": "15551234567",
  "message": "Hello"
}
```

**Response**
```json
{
  "ok": true,
  "chatId": "15551234567@s.whatsapp.net",
  "messageId": "...",
  "sentAt": "2026-02-06T00:00:00.000Z"
}
```

### POST /api/send (multipart)

**Form fields**
- `instanceId`, `token`, `number`, `message`
- file field name: `file`

### POST /api/reset

**Query**
- `instanceId` (string)
- `token` (string)
- `deleteSession=1` to force new QR

### GET /api/me

Returns the logged-in account info.

**Response**
```json
{
  "ok": true,
  "me": {
    "number": "15551234567",
    "pushname": "My Account"
  }
}
```

## Error responses

All errors follow this format:

```json
{ "ok": false, "error": "Message" }
```

Common errors:
- `401 Invalid instanceId/token`
- `400 number is required`
- `400 message is required for text-only sends`
- `415 Unsupported Content-Type`

## Production tips

- Rate-limit `/api/send` to avoid bans.
- Keep the server running; this is not serverless-compatible.

---

## Compatibility mode (access_token + instance_id)

These endpoints match the style you shared. All accept `instance_id` + `access_token`.

### POST /api/create_instance

```
https://localhost:8021/api/create_instance?access_token=YOUR_TOKEN
```

### POST /api/get_qrcode

```
https://localhost:8021/api/get_qrcode?instance_id=YOUR_INSTANCE&access_token=YOUR_TOKEN
```

### POST /api/send_pedido

```
https://localhost:8021/api/send_pedido?instance_id=YOUR_INSTANCE&access_token=YOUR_TOKEN&number=15551234567&message=Hello
```

### POST /api/send (text)

```
https://localhost:8021/api/send?number=15551234567&type=text&message=Hello&instance_id=YOUR_INSTANCE&access_token=YOUR_TOKEN
```

### POST /api/send (media)

```
https://localhost:8021/api/send?number=15551234567&type=media&message=Hi&media_url=https://example.com/file.jpg&filename=file.jpg&instance_id=YOUR_INSTANCE&access_token=YOUR_TOKEN
```

### POST /api/get_groups

```
https://localhost:8021/api/get_groups?instance_id=YOUR_INSTANCE&access_token=YOUR_TOKEN
```

### POST /api/send_group (text)

```
https://localhost:8021/api/send_group?group_id=12345-67890@g.us&type=text&message=Hello&instance_id=YOUR_INSTANCE&access_token=YOUR_TOKEN
```

### POST /api/send_group (media)

```
https://localhost:8021/api/send_group?group_id=12345-67890@g.us&type=media&message=Hello&media_url=https://example.com/file.jpg&filename=file.jpg&instance_id=YOUR_INSTANCE&access_token=YOUR_TOKEN
```

### POST /api/set_webhook

```
https://localhost:8021/api/set_webhook?webhook_url=https%3A%2F%2Fexample.com%2Fhook&enable=true&instance_id=YOUR_INSTANCE&access_token=YOUR_TOKEN
```

### POST /api/reboot

```
https://localhost:8021/api/reboot?instance_id=YOUR_INSTANCE&access_token=YOUR_TOKEN
```

### POST /api/reset_instance

```
https://localhost:8021/api/reset_instance?instance_id=YOUR_INSTANCE&access_token=YOUR_TOKEN
```

### POST /api/reconnect

```
https://localhost:8021/api/reconnect?instance_id=YOUR_INSTANCE&access_token=YOUR_TOKEN
```

```bash
curl "http://localhost:8021/api/me?instanceId=YOUR_INSTANCE_ID&token=YOUR_TOKEN"
```

## Security & best practices

- The API validates `instanceId` + `token` on **every** request.
- Do not commit `./sessions/` or `./data/` (already in `.gitignore`).
- Automation can trigger WhatsApp bans if abused. Send responsibly:
  - Keep volumes low
  - Avoid spammy patterns
  - Respect opt-in/consent

## Troubleshooting

- If you see auth failures, delete `./sessions/` and re-scan the QR.
- If auth gets stuck, use the reset endpoint or the reset button on /login.
