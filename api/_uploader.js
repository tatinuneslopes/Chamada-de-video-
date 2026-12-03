const https = require("https");
const http = require("http");

function sanitizeFilename(name, fallbackExt = "bin") {
  const clean = String(name || `file.${fallbackExt}`).replace(/[^a-zA-Z0-9._-]/g, "_");
  return clean.includes(".") ? clean : `${clean}.${fallbackExt}`;
}

function postMultipart(targetUrl, fields, fileField, filename, contentType, buffer) {
  return new Promise((resolve, reject) => {
    const boundary = "----AntigravityForm" + Math.random().toString(36).slice(2);
    const parts = [];

    for (const [k, v] of Object.entries(fields || {})) {
      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
    }

    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${fileField}"; filename="${filename}"\r\nContent-Type: ${contentType || "application/octet-stream"}\r\n\r\n`
      )
    );
    parts.push(buffer);
    parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));

    const body = Buffer.concat(parts);
    const parsed = new URL(targetUrl);

    const req = https.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: parsed.pathname + parsed.search,
        method: "POST",
        headers: {
          "Content-Type": `multipart/form-data; boundary=${boundary}`,
          "Content-Length": body.length,
          "User-Agent": "curl/8.4.0"
        },
        timeout: 45000
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            body: Buffer.concat(chunks).toString("utf8")
          });
        });
      }
    );

    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy(new Error("Upload timeout"));
    });
    req.write(body);
    req.end();
  });
}

async function uploadBufferToPermanentHost(buffer, filename, contentType) {
  const safeName = sanitizeFilename(filename, contentType && contentType.startsWith("image/") ? "jpg" : "mp4");
  const errors = [];

  // 1. Primary: Catbox.moe (Permanent, CORS *, Range 206 supported)
  try {
    const res = await postMultipart(
      "https://catbox.moe/user/api.php",
      { reqtype: "fileupload" },
      "fileToUpload",
      safeName,
      contentType,
      buffer
    );
    const url = (res.body || "").trim();
    if (res.status === 200 && url.startsWith("https://")) {
      return { ok: true, url, provider: "catbox" };
    }
    errors.push(`catbox:${res.status}:${url.slice(0, 80)}`);
  } catch (err) {
    errors.push(`catbox:${err.message}`);
  }

  // 2. Backup: Pomf.lain.la (Permanent, Range 206 supported)
  try {
    const res = await postMultipart(
      "https://pomf.lain.la/upload.php",
      {},
      "files[]",
      safeName,
      contentType,
      buffer
    );
    if (res.status === 200) {
      const json = JSON.parse(res.body);
      if (json && json.success && json.files && json.files[0] && json.files[0].url) {
        return { ok: true, url: json.files[0].url, provider: "pomf" };
      }
    }
    errors.push(`pomf:${res.status}:${(res.body || "").slice(0, 80)}`);
  } catch (err) {
    errors.push(`pomf:${err.message}`);
  }

  return { ok: false, error: errors.join(" | ") };
}

function downloadWithRedirects(targetUrl, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const client = parsed.protocol === "http:" ? http : https;

    const req = client.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === "http:" ? 80 : 443),
        path: parsed.pathname + parsed.search,
        method: "GET",
        headers: {
          "User-Agent": "curl/8.4.0",
          Accept: "*/*"
        },
        timeout: 45000
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && maxRedirects > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, targetUrl).toString();
          downloadWithRedirects(nextUrl, maxRedirects - 1).then(resolve, reject);
          return;
        }

        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode} ao baixar arquivo`));
          return;
        }

        const chunks = [];
        let total = 0;
        res.on("data", (chunk) => {
          total += chunk.length;
          if (total > 80 * 1024 * 1024) {
            req.destroy(new Error("Arquivo muito grande (máx 80MB)"));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          resolve({
            buffer: Buffer.concat(chunks),
            contentType: res.headers["content-type"] || "application/octet-stream"
          });
        });
      }
    );

    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("Download timeout")));
    req.end();
  });
}

module.exports = {
  uploadBufferToPermanentHost,
  downloadWithRedirects
};
