const DEFAULT_ALLOWED_ORIGINS = [
  'https://sip-spp-ma-darul-ihya.vercel.app',
  'https://ma-darul-ihya-spp-online.vercel.app',
];

function createCorsMiddleware(configuredOrigins = []) {
  const allowedOrigins = new Set([
    ...DEFAULT_ALLOWED_ORIGINS,
    ...configuredOrigins,
  ].map((origin) => String(origin).trim().replace(/\/$/, '')).filter(Boolean));

  return function corsMiddleware(req, res, next) {
    const origin = req.headers.origin;
    if (!origin) return next();

    if (!allowedOrigins.has(origin.replace(/\/$/, ''))) {
      if (req.method === 'OPTIONS') return res.sendStatus(403);
      return next();
    }

    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '600');

    if (req.method === 'OPTIONS') return res.sendStatus(204);
    return next();
  };
}

module.exports = { createCorsMiddleware };
