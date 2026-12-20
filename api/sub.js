export default function handler(req, res) {
  // Разрешаем CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const { data, format } = req.query;

  // Значения по умолчанию, если ссылка открыта без параметров
  let subData = {
    title: 'BUNKER VIP',
    description: 'Быстрый доступ',
    trafficGB: 100,
    usedGB: 0,
    devices: 3,
    expireDate: '2027-01-01',
    supportUrl: '',
    configs: ''
  };

  if (data) {
    try {
      const jsonStr = Buffer.from(data, 'base64url').toString('utf-8');
      subData = { ...subData, ...JSON.parse(jsonStr) };
    } catch (e) {
      return res.status(400).json({ error: 'Неверный формат параметра data' });
    }
  }

  // Расчет байтов для заголовка Subscription-Userinfo
  const gbToBytes = (gb) => Math.floor((Number(gb) || 0) * 1024 * 1024 * 1024);
  const totalBytes = gbToBytes(subData.trafficGB);
  const usedBytes = gbToBytes(subData.usedGB);
  const expireTimestamp = subData.expireDate
    ? Math.floor(new Date(subData.expireDate).getTime() / 1000)
    : 0;

  // Заголовки, которые читают клиенты (Happ, v2rayNG, Nekobox, Streisand и др.)
  const encodedTitle = 'base64:' + Buffer.from(subData.title || 'VIP Subscription', 'utf-8').toString('base64');
  res.setHeader('Profile-Title', encodedTitle);
  res.setHeader('Content-Disposition', `attachment; filename="sub.json"`);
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

  // Парсим конфиги
  let parsedConfigs = subData.configs;
  if (typeof subData.configs === 'string') {
    const trimmed = subData.configs.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        parsedConfigs = JSON.parse(trimmed);
      } catch {
        parsedConfigs = trimmed.split('\n').map(l => l.trim()).filter(Boolean);
      }
    } else {
      parsedConfigs = trimmed.split('\n').map(l => l.trim()).filter(Boolean);
    }
  }

  // Если запрошен чистый base64 (например для старых v2ray клиентов: /sub?format=base64&data=...)
  if (format === 'base64' && Array.isArray(parsedConfigs)) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(200).send(Buffer.from(parsedConfigs.join('\n'), 'utf-8').toString('base64'));
  }

  // По умолчанию отдаем структурированный JSON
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
    configs: parsedConfigs
  });
}
