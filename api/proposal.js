/**
 * Serverless Proposal Handler for Vercel / Netlify / Cloudflare
 * Route: POST /api/proposal
 * Supports: Supabase, PostgreSQL, Resend Email, and Webhook
 */

const https = require('https');

module.exports = async function handler(req, res) {
  // Set CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  try {
    const data = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { name, email, type, org, message } = data;

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, error: 'Name is required' });
    }
    if (!email || !email.includes('@')) {
      return res.status(400).json({ success: false, error: 'Valid email address is required' });
    }

    const proposal = {
      id: 'prop_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
      name: name.trim(),
      email: email.trim().toLowerCase(),
      type: (type || 'engineering-role').trim(),
      org: (org || 'Organization').trim(),
      message: (message || '').trim(),
      created_at: new Date().toISOString(),
      client_ip: req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'cloud',
      user_agent: req.headers['user-agent'] || 'cloud',
    };

    // 1. Persist to Supabase if configured
    if (process.env.SUPABASE_URL && (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY)) {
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
          sRes.on('end', () => resolve(true));
        });
        sReq.on('error', (err) => {
          console.warn('[SUPABASE WARNING]', err.message);
          resolve(false); // Graceful continue
        });
        sReq.write(postData);
        sReq.end();
      });
    }

    // 2. Dispatch Email via Resend if configured
    if (process.env.RESEND_API_KEY) {
      await new Promise((resolve) => {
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
        }, (rRes) => {
          rRes.on('data', () => {});
          rRes.on('end', () => resolve(true));
        });
        rReq.on('error', () => resolve(false));
        rReq.write(emailData);
        rReq.end();
      });
    }

    // 3. Dispatch Webhook if configured
    if (process.env.NOTIFICATION_WEBHOOK_URL) {
      try {
        const wUrl = new URL(process.env.NOTIFICATION_WEBHOOK_URL);
        const wData = JSON.stringify({
          text: `🚨 *New Opportunity / Proposal Received*\n*From:* ${proposal.name} (${proposal.email})\n*Org:* ${proposal.org}\n*Role/Type:* ${proposal.type}\n*Message:* ${proposal.message}`,
        });
        const wReq = https.request({
          hostname: wUrl.hostname,
          path: wUrl.pathname + wUrl.search,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(wData),
          },
        });
        wReq.on('error', () => {});
        wReq.write(wData);
        wReq.end();
      } catch (e) {}
    }

    return res.status(201).json({
      success: true,
      id: proposal.id,
      timestamp: proposal.created_at,
      message: 'Proposal successfully recorded in the cloud database. Ashutosh Shukla will review and follow up promptly.',
    });
  } catch (err) {
    console.error('[API PROPOSAL ERROR]', err.message);
    return res.status(500).json({ success: false, error: 'Internal server error: ' + err.message });
  }
};
