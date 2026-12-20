import crypto from 'crypto';

function signToken(secret) {
  const payload = Buffer.from(JSON.stringify({ role: 'admin', exp: Date.now() + 1000 * 60 * 60 * 24 * 7 })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyToken(token, secret) {
  if (!token || !secret || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  if (sig.length !== expected.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
    return data.role === 'admin' && data.exp > Date.now();
  } catch {
    return false;
  }
}

export default function handler(req, res) {
  if (req.method === 'GET') {
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (!adminPassword) {
      return res.status(200).json({ required: false, warning: 'ADMIN_PASSWORD не задан в Vercel' });
    }
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    return res.status(200).json({
      required: true,
      authenticated: verifyToken(token, adminPassword)
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) {
    return res.status(500).json({ error: 'Задайте ADMIN_PASSWORD в Settings -> Environment Variables на Vercel' });
  }

  const { password } = req.body || {};
  if (typeof password !== 'string' || password !== adminPassword) {
    return res.status(401).json({ ok: false, error: 'Неверный пароль' });
  }

  return res.status(200).json({ ok: true, token: signToken(adminPassword) });
}
