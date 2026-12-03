const { uploadBufferToPermanentHost, downloadWithRedirects } = require("./_uploader");

const ALLOWED_STAGING_HOSTS = new Set(["filebin.net", "litter.catbox.moe"]);

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
      resolve(req.body);
      return;
    }
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch (e) {
        reject(new Error("JSON inválido"));
      }
    });
    req.on("error", reject);
  });
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  try {
    const body = await readJsonBody(req);
    const sourceUrl = body && body.sourceUrl;
    if (!sourceUrl || typeof sourceUrl !== "string") {
      return res.status(400).json({ ok: false, error: "sourceUrl obrigatório" });
    }

    const parsed = new URL(sourceUrl);
    if (parsed.protocol !== "https:" || !ALLOWED_STAGING_HOSTS.has(parsed.hostname)) {
      return res.status(400).json({ ok: false, error: "Origem não permitida" });
    }

    const downloaded = await downloadWithRedirects(sourceUrl);
    const filename = body.filename || "video.mp4";
    const contentType = body.contentType || downloaded.contentType || "video/mp4";

    if (!downloaded.buffer || downloaded.buffer.length === 0) {
      return res.status(502).json({ ok: false, error: "Arquivo baixado veio vazio" });
    }

    const result = await uploadBufferToPermanentHost(downloaded.buffer, filename, contentType);
    if (!result.ok) {
      return res.status(502).json(result);
    }

    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
};
