/**
 * /api/send_group
 *
 * Send text/media to a group.
 */

const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const { pipeline } = require('stream/promises');
const multer = require('multer');

const { validateCredentials, sendGroupMessage } = require('../../lib/whatsapp');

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

function runMiddleware(req, res, fn) {
  return new Promise((resolve, reject) => {
    fn(req, res, (result) => {
      if (result instanceof Error) return reject(result);
      return resolve(result);
    });
  });
}

async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function parseJsonBody(req) {
  const raw = await readRawBody(req);
  if (!raw.length) return {};
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    throw new Error('Invalid JSON body');
  }
}

async function downloadToTemp(url, filename) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download media: ${res.status}`);
  const safeName = filename || `download_${Date.now()}`;
  const targetPath = path.join(UPLOAD_DIR, safeName);
  await pipeline(res.body, fs.createWriteStream(targetPath));
  const contentType = res.headers.get('content-type') || '';
  return { path: targetPath, mimetype: contentType, filename: safeName };
}

const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: 25 * 1024 * 1024 },
});

export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'POST, GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const contentType = String(req.headers['content-type'] || '').toLowerCase();

  let fields = {};
  let uploadedFile = null;
  let downloadedFile = null;

  try {
    await ensureUploadDir();

    if (req.method === 'GET') {
      fields = req.query || {};
    } else if (contentType.includes('multipart/form-data')) {
      await runMiddleware(req, res, upload.single('file'));
      fields = {
        instance_id: req.body?.instance_id,
        access_token: req.body?.access_token,
        group_id: req.body?.group_id,
        message: req.body?.message,
        type: req.body?.type,
        media_url: req.body?.media_url,
        filename: req.body?.filename,
        buttons: req.body?.buttons,
        footer: req.body?.footer,
        buttons_fallback: req.body?.buttons_fallback,
        buttonsFallback: req.body?.buttonsFallback,
      };
      uploadedFile = req.file || null;
    } else if (contentType.includes('application/json')) {
      fields = await parseJsonBody(req);
    } else {
      return res.status(415).json({ ok: false, error: 'Unsupported Content-Type' });
    }

    const instanceId = String(fields.instance_id || fields.instanceId || '');
    const token = String(fields.access_token || fields.token || '');
    const groupId = String(fields.group_id || '');
    const message = String(fields.message || '');
    const type = String(fields.type || 'text');
    const footer = fields.footer ? String(fields.footer) : undefined;
    const buttonsFallback = String(fields.buttons_fallback || fields.buttonsFallback || '1') !== '0';

    let buttons = fields.buttons;
    if (typeof buttons === 'string' && buttons.trim()) {
      try {
        buttons = JSON.parse(buttons);
      } catch {
        return res.status(400).json({ ok: false, error: 'buttons must be valid JSON' });
      }
    }

    const ok = await validateCredentials({ instanceId, token });
    if (!ok) return res.status(401).json({ ok: false, error: 'Invalid instanceId/token' });

    if (!groupId) return res.status(400).json({ ok: false, error: 'group_id is required' });

    if (type === 'media' && !uploadedFile && !fields.media_url) {
      return res.status(400).json({ ok: false, error: 'media_url or file is required for media' });
    }

    if (type === 'buttons') {
      if (!message) {
        return res.status(400).json({ ok: false, error: 'message is required for buttons' });
      }
      if (!Array.isArray(buttons) || buttons.length === 0) {
        return res.status(400).json({ ok: false, error: 'buttons are required for buttons type' });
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

    const result = await sendGroupMessage({
      instanceId,
      groupId,
      message,
      filePath,
      mimetype,
      filename,
      buttons: type === 'buttons' ? buttons : undefined,
      footer,
      buttonsFallback: type === 'buttons' ? buttonsFallback : undefined,
    });

    return res.status(200).json({ ok: true, groupId: result.groupId, messageId: result.messageId });
  } catch (err) {
    console.error('[send_group] Error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Send group failed' });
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
