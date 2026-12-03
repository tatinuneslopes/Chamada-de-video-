const https = require("https");

// Instant 302 redirect resolver for huge videos staged on filebin.net
// Zero video bytes pass through Vercel — browser streams directly from S3 with Range 206 support
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");

  const b = req.query && req.query.b;
  const f = req.query && req.query.f;

  if (!b || !f || !/^[a-zA-Z0-9_-]{4,80}$/.test(b) || !/^[a-zA-Z0-9._-]{1,120}$/.test(f)) {
    return res.status(400).send("Parâmetros inválidos");
  }

  const target = `https://filebin.net/${encodeURIComponent(b)}/${encodeURIComponent(f)}`;

  try {
    const location = await new Promise((resolve, reject) => {
      const r = https.request(
        target,
        {
          method: "GET",
          headers: { "User-Agent": "curl/8.4.0", Accept: "*/*" },
          timeout: 8000
        },
        (upstream) => {
          upstream.resume();
          if (upstream.statusCode >= 300 && upstream.statusCode < 400 && upstream.headers.location) {
            resolve(upstream.headers.location);
          } else {
            reject(new Error(`Status ${upstream.statusCode}`));
          }
        }
      );
      r.on("error", reject);
      r.on("timeout", () => r.destroy(new Error("Timeout")));
      r.end();
    });

    res.setHeader("Location", location);
    return res.status(302).end();
  } catch (err) {
    return res.status(404).send("Vídeo não encontrado ou expirado");
  }
};
