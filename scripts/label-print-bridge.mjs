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
        ['-NoProfile', '-Command', "(Get-Printer | Where-Object { $_.Name -match 'LP\\s*46|TVS|SNBC|890105' -or $_.DriverName -match 'LP\\s*46|TVS|SNBC' } | Select-Object -First 1 | ForEach-Object { if ($_.ShareName) { $_.ShareName } else { $_.Name } })"],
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
      const target = (printerName || 'TVS LP 46 Dlite').replace(/"/g, '');
      const psScript = `$tmp = '${tmpFile.replace(/'/g, "''")}'; cmd /c "copy /b \\"$tmp\\" \\"\\\\localhost\\${target}\\""`;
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

  if (req.method === 'POST' && (req.url === '/print-bplz' || req.url === '/print-form')) {
    const isForm = req.url === '/print-form';
    let body = '';
    req.on('data', (chunk) => {
      body += chunk.toString();
      if (body.length > 2_000_000) req.destroy();
    });
    req.on('end', async () => {
      try {
        let zpl = '';
        let reqPrinter = '';
        if (isForm) {
          const params = new URLSearchParams(body);
          zpl = String(params.get('zpl') || '');
          reqPrinter = String(params.get('printer') || '');
        } else {
          const parsed = JSON.parse(body || '{}');
          zpl = String(parsed.zpl || '');
          reqPrinter = String(parsed.printer || '');
        }
        if (!zpl.trim()) {
          if (isForm) {
            res.writeHead(400, { 'Content-Type': 'text/html' });
            res.end('<p>Missing label data.</p>');
            return;
          }
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Missing zpl payload' }));
          return;
        }
        const printer = reqPrinter || (await detectDefaultPrinter());
        const result = await sendRawToPrinter(zpl, printer);
        if (isForm) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`<!doctype html><html><body style="font-family:system-ui;padding:24px;text-align:center;"><h3>Sent to ${printer || 'Printer'}</h3><p>${result}</p><script>setTimeout(function(){window.close();},350);</script></body></html>`);
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, printer, result }));
      } catch (err) {
        if (isForm) {
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`<h3>Print Error</h3><pre>${err?.message || 'Print failed'}</pre>`);
          return;
        }
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: err?.message || 'Print failed' }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: false, error: 'Not found' }));
});

function getLanIpv4() {
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return '';
}

server.listen(PORT, async () => {
  const printer = await detectDefaultPrinter();
  const lanIp = getLanIpv4();
  console.log(`[WebRajya Print Bridge] Listening on http://localhost:${PORT} (IPv4 + IPv6)`);
  if (lanIp) {
    console.log(`[WebRajya Print Bridge] Shop LAN URL (for mobile/other laptops): http://${lanIp}:${PORT}`);
  }
  console.log(`[WebRajya Print Bridge] Detected thermal printer: ${printer || '(system default)'}`);
});

