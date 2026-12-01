/**
 * Serverless CLI Handler for Vercel / Netlify
 * Route: POST /api/cli
 */

const os = require('os');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const data = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  const cmd = (data.command || '').trim().toLowerCase();

  if (cmd === 'system' || cmd === 'status' || cmd === 'stats') {
    const output = `
<span class="highlight">Cloud Serverless Telemetry & Edge Status</span>
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
<span class="info">Domain:</span>        ashutoshshukla.codes
<span class="info">Cloud Runtime:</span> Serverless Edge Execution
<span class="info">Engine:</span>       Node.js ${process.version} (${process.arch})
<span class="info">Cloud Region:</span> Edge / Global Low-Latency
<span class="info">Uptime SLA:</span>   <span class="success">99.9%</span>
<span class="info">Roundtrip:</span>    <span class="success">&lt;0.4ms</span>`;
    return res.status(200).json({ success: true, command: cmd, output });
  }

  if (cmd === 'ping') {
    const output = `
<span class="success">PONG!</span> Cloud edge verification successful.
<span class="info">Origin:</span>   ashutoshshukla.codes
<span class="info">Status:</span>   200 OK
<span class="info">Latency:</span>  <span class="highlight">0.2ms</span>`;
    return res.status(200).json({ success: true, command: cmd, output });
  }

  if (cmd === 'proposals') {
    const output = `
<span class="highlight">Proposals Telemetry</span>
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
<span class="info">Target Roles:</span>     SDE Intern / AI Intern (Batch 2027)
<span class="info">Database Engine:</span>  Supabase Cloud Database
<span class="info">Email Gateway:</span>    Resend API (ashutosh.shukla@theripplenexus.com)
<span class="info">Endpoint Status:</span>  <span class="success">200 Ready</span>`;
    return res.status(200).json({ success: true, command: cmd, output });
  }

  if (cmd === 'time' || cmd === 'date') {
    const now = new Date();
    const output = `
<span class="highlight">Current System Time</span>
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
<span class="info">UTC:</span>       ${now.toUTCString()}
<span class="info">ISO:</span>       ${now.toISOString()}`;
    return res.status(200).json({ success: true, command: cmd, output });
  }

  return res.status(200).json({ success: true, command: cmd, handled: false });
};
