/**
 * /api/send
 *
 * Purpose:
 * - Securely send WhatsApp messages (text-only or media).
 *
 * Supports:
 * - application/json (text-only)
 * - multipart/form-data (text + optional file upload)
 *
 * Request fields:
 * - instanceId (string)  [required]
 * - token (string)       [required]
 * - number (string)      [required]
 * - message (string)     [required for text-only; optional caption for media]
 * - file (single upload) [optional]
 *
 * File handling:
 * - Uploaded files are stored temporarily under ./tmp/uploads
 * - File is deleted after sending (success or failure)
 */

const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const { pipeline } = require('stream/promises');
const multer = require('multer');

const { validateCredentials, sendMessage } = require('../../lib/whatsapp');

// Disable Next.js body parsing so multer can read multipart bodies.
// We manually parse JSON when Content-Type is application/json.
export const config = {
  api: {
    bodyParser: false,
  },
};

const UPLOAD_DIR = path.join(process.cwd(), 'tmp', 'uploads');
let _uploadDirReady = false;
async function ensureUploadDir() {
  if (_uploadDirReady) return;
  await fsp.mkdir(UPLOAD_DIR, { recursive: true });
  _uploadDirReady = true;
}

/**
 * Run an Express-style middleware in a Next.js API route.
 * @param {import('next').NextApiRequest} req
 * @param {import('next').NextApiResponse} res
 * @param {(req:any,res:any,cb:(err?:any)=>void)=>void} fn
 */
function runMiddleware(req, res, fn) {
  return new Promise((resolve, reject) => {
    fn(req, res, (result) => {
      if (result instanceof Error) return reject(result);
      return resolve(result);
    });
  });
}

/**
 * Read raw request body (used for JSON when bodyParser is disabled).
 * @param {import('next').NextApiRequest} req
 * @returns {Promise<Buffer>}
 */
async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

/**
 * Parse JSON body safely.
 * @param {import('next').NextApiRequest} req
 */
async function parseJsonBody(req) {
  const raw = await readRawBody(req);
  if (!raw.length) return {};
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    throw new Error('Invalid JSON body');
  }
}

function getExtensionFromMime(mime) {
  const m = (mime || '').toLowerCase();
  if (m.includes('application/pdf') || m.includes('/pdf')) return '.pdf';
  if (m.includes('image/jpeg') || m.includes('image/jpg')) return '.jpg';
  if (m.includes('image/png')) return '.png';
  if (m.includes('image/webp')) return '.webp';
  if (m.includes('video/mp4')) return '.mp4';
  if (m.includes('audio/ogg')) return '.ogg';
  if (m.includes('audio/mp3') || m.includes('audio/mpeg')) return '.mp3';
  return '';
}

/**
 * Download a remote file to local temp storage.
 * Auto-detects filename from Content-Disposition header, URL pathname, or MIME type.
 * @param {string} url
 * @param {string | undefined} customFilename
 */
async function downloadToTemp(url, customFilename) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 35000); // 35s timeout
  let res;
  try {
    res = await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
  if (!res.ok) throw new Error(`Failed to download media: ${res.status}`);

  let filename = (customFilename || '').trim();

  // 1. Try Content-Disposition header if filename not given
  if (!filename) {
    const cd = res.headers.get('content-disposition') || '';
    const match = cd.match(/filename\*?=['"]?(?:UTF-\d['"]*)?([^;\r\n"']*)['"]?/i);
    if (match && match[1]) {
      try {
        filename = decodeURIComponent(match[1].trim());
      } catch {
        filename = match[1].trim();
      }
    }
  }

  // 2. Try URL pathname if still no filename
  if (!filename) {
    try {
      const u = new URL(url);
      const lastSeg = path.basename(u.pathname || '');
      if (lastSeg && lastSeg.length < 120 && !lastSeg.includes('?')) {
        filename = decodeURIComponent(lastSeg);
      }
    } catch {}
  }

  const rawContentType = res.headers.get('content-type') || '';
  const contentType = rawContentType.split(';')[0].trim().toLowerCase();
  const ext = getExtensionFromMime(contentType);

  // If filename has no extension or doesn't end with correct ext, append it
  if (!filename) {
    filename = `report_${Date.now()}${ext || ''}`;
  } else if (ext && !filename.toLowerCase().endsWith(ext)) {
    if (!path.extname(filename)) {
      filename = `${filename}${ext}`;
    }
  }

  const safeDiskName = `${Date.now()}_${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const targetPath = path.join(UPLOAD_DIR, safeDiskName);
  await pipeline(res.body, fs.createWriteStream(targetPath));
  return { path: targetPath, mimetype: contentType || 'application/octet-stream', filename };
}

const upload = multer({
  dest: UPLOAD_DIR,
  limits: {
    // 25MB max by default. Adjust to your needs.
    fileSize: 25 * 1024 * 1024,
  },
});

export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'POST, GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const contentType = String(req.headers['content-type'] || '').toLowerCase();

  /** @type {{instanceId?: string, token?: string, instance_id?: string, access_token?: string, number?: string, message?: string, type?: string, media_url?: string, filename?: string, buttons?: any, buttons_text?: string, buttonsText?: string, footer?: string, buttons_fallback?: any, buttonsFallback?: any}} */
  let fields = {};
  let uploadedFile = null;
  let downloadedFile = null;

  try {
    // Ensure upload directory exists.
    await ensureUploadDir();

    if (req.method === 'GET') {
      fields = req.query || {};
    } else if (contentType.includes('multipart/form-data')) {
      await runMiddleware(req, res, upload.single('file'));
      fields = {
        instanceId: req.body?.instanceId,
        token: req.body?.token,
        instance_id: req.body?.instance_id,
        access_token: req.body?.access_token,
        number: req.body?.number,
        message: req.body?.message,
        type: req.body?.type,
        media_url: req.body?.media_url,
        filename: req.body?.filename,
        buttons: req.body?.buttons,
        buttons_text: req.body?.buttons_text,
        buttonsText: req.body?.buttonsText,
        footer: req.body?.footer,
        buttons_fallback: req.body?.buttons_fallback,
        buttonsFallback: req.body?.buttonsFallback,
      };
      uploadedFile = req.file || null;
    } else if (contentType.includes('application/json')) {
      fields = await parseJsonBody(req);
    } else {
      return res.status(415).json({
        ok: false,
        error: 'Unsupported Content-Type. Use application/json or multipart/form-data',
      });
    }

    const instanceId = String(fields.instanceId || fields.instance_id || '');
    const token = String(fields.token || fields.access_token || '');
    const number = String(fields.number || '');
    const message = String(fields.message || '');
    const type = String(fields.type || 'text');
    const footer = fields.footer ? String(fields.footer) : undefined;
    const buttonsText = fields.buttons_text || fields.buttonsText ? String(fields.buttons_text || fields.buttonsText) : undefined;
    const buttonsFallback = String(fields.buttons_fallback || fields.buttonsFallback || '1') !== '0';

    if (process.env.LOG_LEVEL === 'debug') {
      console.log('\n[send] ========== RECEIVED REQUEST ==========');
      console.log('[send] TO:', number, '| MSG:', message.substring(0, 40), '| HAS_BUTTONS:', !!fields.buttons);
    }

    let buttons = fields.buttons;
    if (typeof buttons === 'string' && buttons.trim()) {
      try {
        buttons = JSON.parse(buttons);
        console.log('[send] ✓ Parsed buttons from JSON string');
      } catch {
        console.error('[send] ✗ Failed to parse buttons JSON');
        return res.status(400).json({ ok: false, error: 'buttons must be valid JSON' });
      }
    }

    // Support raw array of buttons if passed directly
    if (Array.isArray(buttons)) {
      buttons = { interactiveButtons: buttons };
    }

    // Validate buttons structure
    if (buttons && typeof buttons === 'object') {
      if (!buttons.interactiveButtons || !Array.isArray(buttons.interactiveButtons)) {
        console.error('[send] ✗ Invalid structure - no interactiveButtons array');
        return res.status(400).json({ ok: false, error: 'buttons must have interactiveButtons array' });
      }
      if (buttons.interactiveButtons.length === 0) {
        console.warn('[send] ⚠ Buttons array is EMPTY');
        buttons = null;
      } else {
        console.log('[send] ✓ Valid buttons with', buttons.interactiveButtons.length, 'button(s)');
      }
    }

    const ok = await validateCredentials({ instanceId, token });
    if (!ok) {
      return res.status(401).json({ ok: false, error: 'Invalid instanceId/token' });
    }

    if (!number) {
      return res.status(400).json({ ok: false, error: 'number is required' });
    }

    if (type === 'media' && !uploadedFile && !fields.media_url) {
      return res.status(400).json({ ok: false, error: 'media_url or file is required for media' });
    }

    if (type === 'buttons') {
      if (!message) {
        return res.status(400).json({ ok: false, error: 'message is required for buttons' });
      }
      if (!buttons || !Array.isArray(buttons.interactiveButtons) || buttons.interactiveButtons.length === 0) {
        return res.status(400).json({ ok: false, error: 'buttons.interactiveButtons are required for buttons type' });
      }
    }

    if (!uploadedFile && !fields.media_url && !message) {
      return res.status(400).json({ ok: false, error: 'message is required for text-only sends' });
    }

    if (!uploadedFile && fields.media_url) {
      downloadedFile = await downloadToTemp(String(fields.media_url), fields.filename ? String(fields.filename) : undefined);
    }

    const filePath = uploadedFile?.path || downloadedFile?.path;
    const mimetype = uploadedFile?.mimetype || downloadedFile?.mimetype;
    const filename = uploadedFile?.originalname || downloadedFile?.filename;

    console.log('[send] Sending message:', { number, hasMessage: !!message, hasAttachment: !!filePath, hasButtons: !!buttons, buttonCount: buttons?.interactiveButtons?.length || 0 });

    const result = await sendMessage({
      instanceId,
      number,
      message,
      filePath,
      mimetype,
      filename,
      buttons: type === 'buttons' ? buttons : undefined,
      interactiveButtons: buttons ? buttons : undefined,
      buttonsText,
      footer,
      buttonsFallback: type === 'buttons' ? buttonsFallback : undefined,
    });

    return res.status(200).json({
      ok: true,
      chatId: result.chatId,
      messageId: result.messageId,
      secondaryMessageId: result.secondaryMessageId || null,
      sentAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[send] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Send failed' });
  } finally {
    if (uploadedFile?.path) {
      try {
        await fsp.unlink(uploadedFile.path);
      } catch {}
    }
    if (downloadedFile?.path) {
      try {
        await fsp.unlink(downloadedFile.path);
      } catch {}
    }
  }
}
