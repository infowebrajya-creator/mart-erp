/**
 * WebRajya / Mart ERP — Local Silent Print Bridge (Zero-Dialog Printing for Web/Vercel)
 *
 * Run on your billing counter PC:
 *   node scripts/print-bridge.mjs
 *
 * Listens on http://127.0.0.1:9191 and prints incoming receipts silently
 * to your OS default printer (or the printer selected in Settings).
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const PORT = 9191;
const HOST = '127.0.0.1';

function getPrinters() {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      execFile(
        'powershell',
        ['-NoProfile', '-Command', 'Get-Printer | Select-Object -ExpandProperty Name'],
        (err, stdout) => {
          if (err || !stdout) return resolve([]);
          resolve(stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
        }
      );
    } else {
      execFile('lpstat', ['-p'], (err, stdout) => {
        if (err || !stdout) return resolve([]);
        const names = stdout
          .split(/\r?\n/)
          .map((line) => line.match(/^printer\s+(\S+)/i)?.[1])
          .filter(Boolean);
        resolve(names);
      });
    }
  });
}

function printHtmlSilently(html, printerName) {
  return new Promise((resolve, reject) => {
    const tmpFile = path.join(os.tmpdir(), `mart-erp-bill-${Date.now()}.html`);
    fs.writeFileSync(tmpFile, html, 'utf8');

    const cleanup = () => {
      setTimeout(() => fs.unlink(tmpFile, () => {}), 5000);
    };

    if (process.platform === 'win32') {
      const targetPrinter = printerName ? `-PrinterName "${printerName.replace(/"/g, '')}"` : '';
      const psCmd = `Get-Content -Raw "${tmpFile}" | Out-Printer ${targetPrinter}`.trim();
      execFile('powershell', ['-NoProfile', '-Command', psCmd], (err) => {
        cleanup();
        if (err) return reject(err);
        resolve();
      });
    } else {
      const args = printerName ? ['-d', printerName, tmpFile] : [tmpFile];
      execFile('lp', args, (err) => {
        cleanup();
        if (err) return reject(err);
        resolve();
      });
    }
  });
}

const ALLOWED_ORIGINS = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://mart-erp-gilt.vercel.app'
]);

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  if (req.method === 'GET' && req.url === '/health') {
    const printers = await getPrinters();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, platform: process.platform, printers }));
  }

  if (req.method === 'POST' && req.url === '/print') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 5_000_000) req.destroy();
    });
    req.on('end', async () => {
      try {
        const parsed = JSON.parse(body || '{}');
        if (!parsed.html) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ ok: false, error: 'Missing html payload' }));
        }
        await printHtmlSilently(parsed.html, parsed.printerName);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: err?.message || 'Print failed' }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: false, error: 'Not found' }));
});

server.listen(PORT, HOST, () => {
  console.log(`[Mart ERP Print Bridge] Listening silently at http://${HOST}:${PORT}`);
});
