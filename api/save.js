import crypto from 'crypto';
import { verifyToken } from './auth.js';

function makeSig(uid, k, secret) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${uid}:${k}`)
    .digest('hex')
    .slice(0, 16);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const adminPassword = process.env.ADMIN_PASSWORD;
  if (adminPassword) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!verifyToken(token, adminPassword)) {
      return res.status(401).json({ error: 'Нет доступа. Войдите заново.' });
    }
  }

  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!redisUrl || !redisToken) {
    return res.status(500).json({ error: 'Подключите Upstash Redis в Vercel -> Storage' });
  }

  const body = req.body || {};
  const uid = String(body.uid || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '');
  const k = (body.k || crypto.randomBytes(3).toString('hex')).replace(/[^a-zA-Z0-9_-]/g, '');
  const secret = process.env.SIGN_SECRET || adminPassword || 'bunker-secret';
  const sig = makeSig(uid, k, secret);

  const payload = {
    title: body.title || 'BUNKER VIP',
    description: body.description || '',
    supportUrl: body.supportUrl || '',
    trafficGB: Number(body.trafficGB) || 0,
    usedGB: Number(body.usedGB) || 0,
    devices: Number(body.devices) || 1,
    expireDate: body.expireDate || '',
    configs: Array.isArray(body.configs) ? body.configs : []
  };

  // Сохраняем в Upstash Redis по ключу sub:<uid>:<k>
  const redisKey = `sub:${uid}:${k}`;
  const upstashRes = await fetch(`${redisUrl}/set/${encodeURIComponent(redisKey)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${redisToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  if (!upstashRes.ok) {
    return res.status(500).json({ error: 'Ошибка записи в базу Redis' });
  }

  const url = `${req.headers['x-forwarded-proto'] || 'https'}://${req.headers.host}/api/sub?type=manual&uid=${uid}&k=${k}&sig=${sig}`;
  return res.status(200).json({ ok: true, uid, k, sig, url });
}
