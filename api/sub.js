export default function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const { data, format } = req.query;

  let subData = {
    title: 'BUNKER VIP',
    description: 'Быстрый доступ',
    trafficGB: 100,
    usedGB: 0,
    devices: 3,
    expireDate: '2027-01-01',
    supportUrl: '',
    configs: []
  };

  if (data) {
    try {
      const jsonStr = Buffer.from(data, 'base64url').toString('utf-8');
      subData = { ...subData, ...JSON.parse(jsonStr) };
    } catch {
      return res.status(400).json({ error: 'Неверный формат параметра data' });
    }
  }

  const gbToBytes = (gb) => Math.floor((Number(gb) || 0) * 1024 * 1024 * 1024);
  const totalBytes = gbToBytes(subData.trafficGB);
  const usedBytes = gbToBytes(subData.usedGB);
  const expireTimestamp = subData.expireDate
    ? Math.floor(new Date(subData.expireDate).getTime() / 1000)
    : 0;

  const encodedTitle = 'base64:' + Buffer.from(subData.title || 'VIP Subscription', 'utf-8').toString('base64');
  res.setHeader('Profile-Title', encodedTitle);
  res.setHeader('Content-Disposition', 'attachment; filename="sub.json"');
  res.setHeader(
    'Subscription-Userinfo',
    `upload=0; download=${usedBytes}; total=${totalBytes}; expire=${expireTimestamp}`
  );
  res.setHeader('Profile-Update-Interval', '12');

  if (subData.supportUrl) {
    res.setHeader('Support-Url', subData.supportUrl);
  }
  if (subData.description) {
    res.setHeader('Announce', 'base64:' + Buffer.from(subData.description, 'utf-8').toString('base64'));
  }

  const normalizedConfigs = Array.isArray(subData.configs)
    ? subData.configs.map((item, idx) => {
        const name = (item?.name || `JSON #${idx + 1}`).trim();
        let parsed = item?.data ?? item;
        if (typeof parsed === 'string') {
          try {
            parsed = JSON.parse(parsed);
          } catch {
            // оставляем строкой, если передали невалидный JSON или URI
          }
        }
        return { name, config: parsed };
      })
    : [];

  if (format === 'lines') {
    const lines = normalizedConfigs.map((c) =>
      typeof c.config === 'string' ? c.config : JSON.stringify({ name: c.name, ...c.config })
    );
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(200).send(lines.join('\n'));
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(200).json({
    title: subData.title,
    description: subData.description,
    traffic: {
      total_gb: Number(subData.trafficGB) || 0,
      used_gb: Number(subData.usedGB) || 0,
      total_bytes: totalBytes,
      used_bytes: usedBytes
    },
    devices: Number(subData.devices) || 1,
    expire: {
      date: subData.expireDate || null,
      timestamp: expireTimestamp
    },
    support_url: subData.supportUrl || null,
    profiles: normalizedConfigs
  });
}
