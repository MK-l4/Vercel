import crypto from 'crypto';

function makeSig(uid, k, secret) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${uid}:${k}`)
    .digest('hex')
    .slice(0, 16);
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const { uid, k, sig, format } = req.query;
  if (!uid || !k || !sig) {
    return res.status(400).json({ error: 'Не хватает параметров uid, k или sig' });
  }

  const secret = process.env.SIGN_SECRET || process.env.ADMIN_PASSWORD || 'bunker-secret';
  const expectedSig = makeSig(String(uid), String(k), secret);
  if (sig !== expectedSig) {
    return res.status(403).json({ error: 'Неверная подпись sig' });
  }

  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!redisUrl || !redisToken) {
    return res.status(500).json({ error: 'База Redis не подключена' });
  }

  const redisKey = `sub:${uid}:${k}`;
  const upstashRes = await fetch(`${redisUrl}/get/${encodeURIComponent(redisKey)}`, {
    headers: { Authorization: `Bearer ${redisToken}` }
  });
  const upstashJson = await upstashRes.json();

  if (!upstashJson?.result) {
    return res.status(404).json({ error: 'Подписка не найдена' });
  }

  const subData = typeof upstashJson.result === 'string'
    ? JSON.parse(upstashJson.result)
    : upstashJson.result;

  const gbToBytes = (gb) => Math.floor((Number(gb) || 0) * 1024 * 1024 * 1024);
  const totalBytes = gbToBytes(subData.trafficGB);
  const usedBytes = gbToBytes(subData.usedGB);
  const expireTimestamp = subData.expireDate
    ? Math.floor(new Date(subData.expireDate).getTime() / 1000)
    : 0;

  res.setHeader(
    'Profile-Title',
    'base64:' + Buffer.from(subData.title || 'VIP', 'utf-8').toString('base64')
  );
  res.setHeader(
    'Subscription-Userinfo',
    `upload=0; download=${usedBytes}; total=${totalBytes}; expire=${expireTimestamp}`
  );
  res.setHeader('Profile-Update-Interval', '12');

  if (subData.supportUrl) {
    res.setHeader('Support-Url', subData.supportUrl);
  }
  if (subData.description) {
    res.setHeader(
      'Announce',
      'base64:' + Buffer.from(subData.description, 'utf-8').toString('base64')
    );
  }

  const configs = Array.isArray(subData.configs)
    ? subData.configs.map((item, idx) => {
        const name = (item?.name || `JSON #${idx + 1}`).trim();
        let data = item?.data ?? item;
        if (typeof data === 'string') {
          try { data = JSON.parse(data); } catch {}
        }
        return typeof data === 'object' && data !== null
          ? { remarks: name, ...data }
          : { remarks: name, config: data };
      })
    : [];

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (format === 'array') {
    return res.status(200).json(configs);
  }

  return res.status(200).json({
    title: subData.title,
    description: subData.description,
    devices: Number(subData.devices) || 1,
    traffic: {
      total_gb: Number(subData.trafficGB) || 0,
      used_gb: Number(subData.usedGB) || 0
    },
    expire: subData.expireDate || null,
    configs
  });
}
