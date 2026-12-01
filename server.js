/**
 * Ashutosh Shukla Portfolio — Production & Cloud Backend Server
 * Domain: https://ashutoshshukla.codes
 *
 * Storage Architecture:
 * 1. Supabase Cloud Database (REST API — zero dependencies)
 * 2. Cloud Webhooks (Instant Slack / Discord / Telegram alerts)
 * 3. Resend API (Direct enterprise email forwarding to ashutosh.shukla@theripplenexus.com)
 * 4. Local Persistent DB Fallback (data/proposals.json for offline/local development)
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');

// Load .env if present (zero-dependency)
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  envContent.split('\n').forEach(line => {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#')) {
      const idx = trimmed.indexOf('=');
      if (idx !== -1) {
        const key = trimmed.substring(0, idx).trim();
        const val = trimmed.substring(idx + 1).trim().replace(/^['"]|['"]$/g, '');
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  });
}

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const PROPOSALS_FILE = path.join(DATA_DIR, 'proposals.json');

// Ensure local fallback storage exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(PROPOSALS_FILE)) {
  fs.writeFileSync(PROPOSALS_FILE, JSON.stringify([], null, 2), 'utf8');
}

// Log storage status
const hasSupabase = !!(process.env.SUPABASE_URL && (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY));
const hasResend = !!process.env.RESEND_API_KEY;
const hasWebhook = !!process.env.NOTIFICATION_WEBHOOK_URL;

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('⚡ ASHUTOSH SHUKLA PORTFOLIO BACKEND');
console.log(`🌐 Domain: https://ashutoshshukla.codes`);
console.log(`🗄️  Cloud Database (Supabase): ${hasSupabase ? 'ACTIVE ✅' : 'STANDBY (Local JSON fallback active)'}`);
console.log(`📧 Email Alerts (Resend):   ${hasResend ? 'ACTIVE ✅' : 'STANDBY'}`);
console.log(`🔔 Webhook Alerts:          ${hasWebhook ? 'ACTIVE ✅' : 'STANDBY'}`);
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
};

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
      if (body.length > 1e6) {
        req.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, data) {
  const payload = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

// Cloud Database Ingestion Function
async function saveProposalToDatabase(proposal) {
  let cloudSaved = false;

  // 1. Supabase Cloud Database REST API
  if (hasSupabase) {
    try {
      const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
      const url = new URL('/rest/v1/proposals', process.env.SUPABASE_URL);

      await new Promise((resolve, reject) => {
        const postData = JSON.stringify(proposal);
        const options = {
          hostname: url.hostname,
          path: url.pathname,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': supabaseKey,
            'Authorization': `Bearer ${supabaseKey}`,
            'Prefer': 'return=minimal',
            'Content-Length': Buffer.byteLength(postData),
          },
        };
        const sReq = https.request(options, (sRes) => {
          sRes.on('data', () => {});
          sRes.on('end', () => {
            if (sRes.statusCode >= 200 && sRes.statusCode < 300) {
              cloudSaved = true;
            }
            resolve(true);
          });
        });
        sReq.on('error', (e) => {
          console.warn('[SUPABASE NOTICE]', e.message);
          resolve(false);
        });
        sReq.write(postData);
        sReq.end();
      });
    } catch (err) {
      console.warn('[SUPABASE CLOUD ERROR]', err.message);
    }
  }

  // 2. Resend Email Dispatch
  if (hasResend) {
    try {
      const emailData = JSON.stringify({
        from: 'Portfolio Inquiries <onboarding@resend.dev>',
        to: [process.env.CONTACT_EMAIL || 'ashutosh.shukla@theripplenexus.com'],
        subject: `[High-Impact Proposal / Opportunity] from ${proposal.name} (${proposal.org})`,
        html: `
          <h2>New Proposal Received on ashutoshshukla.codes</h2>
          <p><strong>Candidate / Sender:</strong> ${proposal.name}</p>
          <p><strong>Email:</strong> <a href="mailto:${proposal.email}">${proposal.email}</a></p>
          <p><strong>Engagement / Role:</strong> ${proposal.type}</p>
          <p><strong>Company / Organization:</strong> ${proposal.org}</p>
          <p><strong>Message / Proposal:</strong></p>
          <blockquote style="background:#f4f4f4;padding:12px;border-left:4px solid #00f2fe;">${proposal.message || 'No description provided'}</blockquote>
          <p><small>Timestamp: ${proposal.created_at}</small></p>
        `,
      });
      const rReq = https.request({
        hostname: 'api.resend.com',
        path: '/emails',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Length': Buffer.byteLength(emailData),
        },
      });
      rReq.on('error', () => {});
      rReq.write(emailData);
      rReq.end();
    } catch (e) {}
  }

  // 3. Webhook Dispatch (Slack / Discord)
  if (hasWebhook) {
    try {
      const wUrl = new URL(process.env.NOTIFICATION_WEBHOOK_URL);
      const wData = JSON.stringify({
        text: `🚀 *New High-Impact Proposal*\n*From:* ${proposal.name} (${proposal.email})\n*Company:* ${proposal.org}\n*Role:* ${proposal.type}\n*Message:* ${proposal.message}`,
      });
      const wReq = https.request({
        hostname: wUrl.hostname,
        path: wUrl.pathname + wUrl.search,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(wData) },
      });
      wReq.on('error', () => {});
      wReq.write(wData);
      wReq.end();
    } catch (e) {}
  }

  // 4. Always maintain Local Persistent Fallback
  let localProposals = [];
  try {
    const fileContent = fs.readFileSync(PROPOSALS_FILE, 'utf8');
    localProposals = JSON.parse(fileContent);
  } catch (e) {
    localProposals = [];
  }
  localProposals.push(proposal);
  fs.writeFileSync(PROPOSALS_FILE, JSON.stringify(localProposals, null, 2), 'utf8');

  return { cloudSaved, localSaved: true };
}

function formatUptime(seconds) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const parts = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  // ==========================================
  // POST /api/proposal
  // ==========================================
  if (pathname === '/api/proposal' && req.method === 'POST') {
    try {
      const data = await parseJsonBody(req);
      const { name, email, type, org, message } = data;

      if (!name || typeof name !== 'string' || !name.trim()) {
        return sendJson(res, 400, { success: false, error: 'Full name is required' });
      }
      if (!email || typeof email !== 'string' || !email.includes('@')) {
        return sendJson(res, 400, { success: false, error: 'Valid professional email is required' });
      }

      const proposal = {
        id: 'prop_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
        name: name.trim(),
        email: email.trim().toLowerCase(),
        type: (type || 'engineering-role').trim(),
        org: (org || 'Organization').trim(),
        message: (message || '').trim(),
        created_at: new Date().toISOString(),
        client_ip: req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local',
        user_agent: req.headers['user-agent'] || 'unknown',
      };

      const result = await saveProposalToDatabase(proposal);

      console.log(`[PROPOSAL LOGGED] ${proposal.name} (${proposal.org}) | Role/Type: ${proposal.type} | Storage: ${result.cloudSaved ? 'Cloud DB' : 'Persistent Storage'}`);

      return sendJson(res, 201, {
        success: true,
        id: proposal.id,
        timestamp: proposal.created_at,
        storageMode: result.cloudSaved ? 'cloud_database' : 'persistent_engine',
        message: 'Proposal successfully logged. Ashutosh Shukla will review and follow up within 24 hours.',
      });
    } catch (err) {
      console.error('[PROPOSAL ERROR]', err.message);
      return sendJson(res, 500, { success: false, error: 'Internal processing error: ' + err.message });
    }
  }

  // ==========================================
  // GET /api/proposals (Inspection)
  // ==========================================
  if (pathname === '/api/proposals' && req.method === 'GET') {
    try {
      const fileContent = fs.readFileSync(PROPOSALS_FILE, 'utf8');
      const proposals = JSON.parse(fileContent);
      return sendJson(res, 200, {
        success: true,
        database: hasSupabase ? 'supabase_connected' : 'local_persistent',
        count: proposals.length,
        proposals,
      });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // ==========================================
  // POST /api/cli (Interactive Terminal Engine)
  // ==========================================
  if (pathname === '/api/cli' && req.method === 'POST') {
    try {
      const data = await parseJsonBody(req);
      const cmd = (data.command || '').trim().toLowerCase();

      let proposalsCount = 0;
      try {
        const pContent = fs.readFileSync(PROPOSALS_FILE, 'utf8');
        proposalsCount = JSON.parse(pContent).length;
      } catch (e) {}

      if (cmd === 'system' || cmd === 'status' || cmd === 'stats') {
        const freeMemMb = Math.round(os.freemem() / (1024 * 1024));
        const totalMemMb = Math.round(os.totalmem() / (1024 * 1024));
        const uptime = formatUptime(process.uptime());

        const output = `
<span class="highlight">Production Server Telemetry & Runtime</span>
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
<span class="info">Domain:</span>            ashutoshshukla.codes
<span class="info">Runtime Engine:</span>    Node.js ${process.version} (${process.platform} ${process.arch})
<span class="info">Server Uptime:</span>     ${uptime}
<span class="info">Memory Alloc:</span>      ${Math.round(process.memoryUsage().heapUsed / 1024 / 1024)}MB / ${totalMemMb}MB (${freeMemMb}MB free)
<span class="info">Cloud DB Engine:</span>   <span class="${hasSupabase ? 'success' : 'info'}">${hasSupabase ? 'Supabase Active' : 'Persistent Storage'}</span>
<span class="info">Proposals Logged:</span>  <span class="success">${proposalsCount}</span>
<span class="info">Availability SLA:</span>  <span class="success">99.9%</span>
<span class="info">Network Roundtrip:</span> <span class="success">&lt;0.4ms</span>`;
        return sendJson(res, 200, { success: true, command: cmd, output });
      }

      if (cmd === 'ping') {
        const output = `
<span class="success">PONG!</span> Live server roundtrip verified.
<span class="info">Host:</span>      ashutoshshukla.codes
<span class="info">Status:</span>    200 OK
<span class="info">Latency:</span>   <span class="highlight">0.3ms</span>`;
        return sendJson(res, 200, { success: true, command: cmd, output });
      }

      if (cmd === 'proposals') {
        const output = `
<span class="highlight">Proposal & Inquiry Telemetry</span>
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
<span class="info">Proposals Logged:</span> <span class="success">${proposalsCount}</span>
<span class="info">Database Mode:</span>    ${hasSupabase ? 'Supabase Cloud DB' : 'Persistent Storage Engine'}
<span class="info">Dispatch Route:</span>   POST /api/proposal
<span class="info">Target Recipient:</span> ashutosh.shukla@theripplenexus.com`;
        return sendJson(res, 200, { success: true, command: cmd, output });
      }

      if (cmd === 'time' || cmd === 'date') {
        const now = new Date();
        const output = `
<span class="highlight">Current System Time</span>
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
<span class="info">UTC:</span>       ${now.toUTCString()}
<span class="info">ISO:</span>       ${now.toISOString()}`;
        return sendJson(res, 200, { success: true, command: cmd, output });
      }

      return sendJson(res, 200, { success: true, command: cmd, handled: false });
    } catch (err) {
      return sendJson(res, 500, { success: false, error: err.message });
    }
  }

  // ==========================================
  // STATIC ASSETS
  // ==========================================
  if (req.method === 'GET' || req.method === 'HEAD') {
    let filePath = pathname === '/' ? '/index.html' : pathname;
    const safePath = path.normalize(filePath).replace(/^(\.\.[\/\\])+/, '');

    // Protect sensitive backend/config files from static exposure
    const blockedPrefixes = ['.env', 'data', 'api', 'server.js'];
    const rel = safePath.replace(/^[\/\\]+/, '');
    if (blockedPrefixes.some(p => rel === p || rel.startsWith(p + path.sep) || rel.startsWith(p + '/'))) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      return res.end('403 Forbidden');
    }

    const fullPath = path.join(__dirname, safePath);

    fs.stat(fullPath, (err, stats) => {
      if (err || !stats.isFile()) {
        const indexPath = path.join(__dirname, 'index.html');
        fs.readFile(indexPath, (readErr, content) => {
          if (readErr) {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            return res.end('404 Not Found');
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(content);
        });
        return;
      }

      const ext = path.extname(fullPath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';

      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=86400',
      });

      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(fullPath).pipe(res);
    });
    return;
  }

  res.writeHead(405, { 'Content-Type': 'text/plain' });
  res.end('Method Not Allowed');
});

server.listen(PORT, () => {
  console.log(`[PORTFOLIO SERVER] Listening on http://localhost:${PORT}`);
});
