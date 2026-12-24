const BRIDGE_JS_SOURCE = `import http from 'node:http';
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
        ['-NoProfile', '-Command', "(Get-Printer | Where-Object { $_.Name -match 'LP\\\\s*46|TVS|SNBC|890105' -or $_.DriverName -match 'LP\\\\s*46|TVS|SNBC' } | Select-Object -First 1 | ForEach-Object { if ($_.ShareName) { $_.ShareName } else { $_.Name } })"],
        { timeout: 4000 },
        (err, stdout) => resolve(err ? '' : stdout.trim())
      );
      return;
    }
    execFile('lpstat', ['-p'], { timeout: 3000 }, (err, stdout) => {
      if (err || !stdout) return resolve('');
      const lines = stdout.split('\\n');
      const preferred = lines.find((l) => /LP_46|LP46|TVSE|SNBC/i.test(l));
      const match = (preferred || lines[0] || '').match(/^printer\\s+(\\S+)/);
      resolve(match ? match[1] : '');
    });
  });
}

function sendRawToPrinter(zpl, printerName) {
  return new Promise((resolve, reject) => {
    if (process.platform === 'win32') {
      const tmpFile = path.join(os.tmpdir(), \`webrajya-bplz-\${Date.now()}.prn\`);
      fs.writeFileSync(tmpFile, zpl, 'utf8');
      const target = (printerName || 'TVS LP 46 Dlite').replace(/"/g, '');
      const psScript = \`$tmp = '\${tmpFile.replace(/'/g, "''")}'; cmd /c "copy /b \\\\"$tmp\\\\" \\\\"\\\\\\\\localhost\\\\\${target}\\\\""\`;
      execFile('powershell', ['-NoProfile', '-Command', psScript], { timeout: 8000 }, (err, stdout, stderr) => {
        try { fs.unlinkSync(tmpFile); } catch {}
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
      else reject(new Error(stderr.trim() || \`lp exited with code \${code}\`));
    });
    child.stdin.write(zpl);
    child.stdin.end();
  });
}

function setCorsHeaders(req, res) {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Access-Control-Request-Private-Network');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  if (req.method === 'GET' && req.url === '/health') {
    const printer = await detectDefaultPrinter();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, printer, platform: process.platform }));
    return;
  }
  if (req.method === 'POST' && (req.url === '/print-bplz' || req.url === '/print-form')) {
    const isForm = req.url === '/print-form';
    let body = '';
    req.on('data', (chunk) => { body += chunk.toString(); if (body.length > 2000000) req.destroy(); });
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
          res.writeHead(400, { 'Content-Type': isForm ? 'text/html' : 'application/json' });
          res.end(isForm ? '<p>Missing label data.</p>' : JSON.stringify({ ok: false, error: 'Missing zpl payload' }));
          return;
        }
        const printer = reqPrinter || (await detectDefaultPrinter());
        const result = await sendRawToPrinter(zpl, printer);
        if (isForm) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(\`<!doctype html><html><body style="font-family:system-ui;padding:24px;text-align:center;"><h3>Sent to \${printer || 'Printer'}</h3><p>\${result}</p><script>setTimeout(function(){window.close();},350);</script></body></html>\`);
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, printer, result }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': isForm ? 'text/html' : 'application/json' });
        res.end(isForm ? \`<h3>Print Error</h3><pre>\${err?.message || 'Print failed'}</pre>\` : JSON.stringify({ ok: false, error: err?.message || 'Print failed' }));
      }
    });
    return;
  }
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: false, error: 'Not found' }));
});

server.listen(PORT, async () => {
  const printer = await detectDefaultPrinter();
  console.log(\`[WebRajya Print Bridge] Listening on http://localhost:\${PORT}\`);
  console.log(\`[WebRajya Print Bridge] Detected thermal printer: \${printer || '(system default)'}\`);
});
`;

/**
 * Generates and downloads a self-contained Windows .bat installer that:
 * 1. Checks for Node.js (opens nodejs.org if missing)
 * 2. Writes label-print-bridge.mjs into %LOCALAPPDATA%\WebRajyaPrintBridge
 * 3. Installs a silent Startup VBScript and launches the bridge on http://localhost:4646
 */
export function downloadWindowsBridgeInstaller(): void {
  const b64 = btoa(unescape(encodeURIComponent(BRIDGE_JS_SOURCE)));
  const batLines = [
    '@echo off',
    'setlocal',
    'where node >nul 2>nul',
    'if %errorlevel% neq 0 (',
    '  echo Node.js is not installed. Opening https://nodejs.org/ ...',
    '  start https://nodejs.org/',
    '  pause',
    '  exit /b 1',
    ')',
    'set "DIR=%LOCALAPPDATA%\\WebRajyaPrintBridge"',
    'if not exist "%DIR%" mkdir "%DIR%"',
    `powershell -NoProfile -Command "[System.IO.File]::WriteAllText('%DIR%\\label-print-bridge.mjs', [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${b64}')))"`,
    'set "STARTUP_VBS=%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\WebRajyaPrintBridge.vbs"',
    '(',
    '  echo Set WshShell = CreateObject^("WScript.Shell"^)',
    '  echo WshShell.Run "node """ ^& "%DIR%\\label-print-bridge.mjs" ^& """", 0, False',
    ') > "%STARTUP_VBS%"',
    'wscript.exe "%STARTUP_VBS%"',
    'echo.',
    'echo [OK] WebRajya Print Bridge installed and running on http://localhost:4646',
    'echo Make sure your TVS LP 46 Dlite printer is Shared in Windows Printer Properties.',
    'pause',
  ].join('\r\n');

  const blob = new Blob([batLines], { type: 'application/bat;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'WebRajya-Print-Bridge-Setup.bat';
  a.click();
  URL.revokeObjectURL(url);
}
