import http from 'node:http';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.PRINT_BRIDGE_PORT || 4646);

function detectDefaultPrinter() {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      execFile(
        'powershell',
        ['-NoProfile', '-Command', "(Get-Printer | Where-Object { $_.Name -match 'LP\\s*46|TVS|SNBC|890105' } | Select-Object -First 1 -ExpandProperty Name)"],
        { timeout: 4000 },
        (err, stdout) => {
          resolve(err ? '' : stdout.trim());
        }
      );
      return;
    }

    execFile('lpstat', ['-p'], { timeout: 3000 }, (err, stdout) => {
      if (err || !stdout) return resolve('');
      const lines = stdout.split('\n');
      const preferred = lines.find((l) => /LP_46|LP46|TVSE|SNBC/i.test(l));
      const match = (preferred || lines[0] || '').match(/^printer\s+(\S+)/);
      resolve(match ? match[1] : '');
    });
  });
}

function sendRawToPrinter(zpl, printerName) {
  return new Promise((resolve, reject) => {
    if (process.platform === 'win32') {
      const tmpFile = path.join(os.tmpdir(), `webrajya-bplz-${Date.now()}.prn`);
      fs.writeFileSync(tmpFile, zpl, 'utf8');
      const target = printerName || 'TVS LP 46 Dlite';
      const psScript = `$bytes = [System.IO.File]::ReadAllBytes('${tmpFile.replace(/'/g, "''")}'); $p = Get-Printer -Name '${target.replace(/'/g, "''")}' -ErrorAction SilentlyContinue; if (-not $p) { throw 'Printer not found' }; $tmp = '${tmpFile.replace(/'/g, "''")}'; cmd /c "print /D:\\\\localhost\\${target.replace(/"/g, '')} \\"$tmp\\""`;
      execFile('powershell', ['-NoProfile', '-Command', psScript], { timeout: 8000 }, (err, stdout, stderr) => {
        try { fs.unlinkSync(tmpFile); } catch { }
        if (err) return reject(new Error(stderr || err.message));
        resolve(stdout.trim() || 'Sent');
      });
      return;
    }

    const args = [];
    if (printerName) args.push('-d', printerName);
    args.push('-o', 'raw');

    const child = spawn('lp', args);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) resolve(stdout.trim() || 'Printed');
      else reject(new Error(stderr.trim() || `lp exited with code ${code}`));
    });
    child.stdin.write(zpl);
    child.stdin.end();
  });
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Access-Control-Request-Private-Network');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && req.url === '/health') {
    const printer = await detectDefaultPrinter();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, printer, platform: process.platform }));
    return;
  }

  if (req.method === 'POST' && req.url === '/print-bplz') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk.toString();
      if (body.length > 2_000_000) req.destroy();
    });
    req.on('end', async () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const zpl = String(parsed.zpl || '');
        if (!zpl.trim()) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Missing zpl payload' }));
          return;
        }
        const printer = parsed.printer || (await detectDefaultPrinter());
        const result = await sendRawToPrinter(zpl, printer);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, printer, result }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: err?.message || 'Print failed' }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: false, error: 'Not found' }));
});

server.listen(PORT, async () => {
  const printer = await detectDefaultPrinter();
  console.log(`[WebRajya Print Bridge] Listening on http://localhost:${PORT} (IPv4 + IPv6)`);
  console.log(`[WebRajya Print Bridge] Detected thermal printer: ${printer || '(system default)'}`);
});

