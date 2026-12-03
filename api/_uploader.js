const https = require("https");
const http = require("http");

function sanitizeFilename(name, fallbackExt = "bin") {
  const clean = String(name || `file.${fallbackExt}`).replace(/[^a-zA-Z0-9._-]/g, "_");
  return clean.includes(".") ? clean : `${clean}.${fallbackExt}`;
}

function postMultipart(targetUrl, fields, fileField, filename, contentType, buffer, timeoutMs = 8500) {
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
        timeout: timeoutMs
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

function streamMultipart(targetUrl, fields, fileField, sourceRes, contentLength, filename, contentType, parseResult) {
  return new Promise((resolve, reject) => {
    const boundary = "----AntigravityStream" + Math.random().toString(36).slice(2);
    const headerParts = [];
    for (const [k, v] of Object.entries(fields || {})) {
      headerParts.push(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`);
    }
    headerParts.push(
      `--${boundary}\r\nContent-Disposition: form-data; name="${fileField}"; filename="${filename}"\r\nContent-Type: ${contentType || "video/mp4"}\r\n\r\n`
    );

    const header = Buffer.from(headerParts.join(""));
    const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
    const totalLength = header.length + contentLength + footer.length;
    const parsed = new URL(targetUrl);

    const req = https.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: parsed.pathname + parsed.search,
        method: "POST",
        headers: {
          "Content-Type": `multipart/form-data; boundary=${boundary}`,
          "Content-Length": totalLength,
          "User-Agent": "curl/8.4.0"
        },
        timeout: 9000
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8").trim();
          try {
            const url = parseResult(res.statusCode, text);
            if (url) {
              resolve({ ok: true, url });
            } else {
              reject(new Error(`Upload rejeitado (${res.statusCode})`));
            }
          } catch (e) {
            reject(e);
          }
        });
      }
    );

    req.on("error", (err) => {
      sourceRes.destroy();
      reject(err);
    });
    req.on("timeout", () => {
      sourceRes.destroy();
      req.destroy(new Error("Stream timeout"));
    });

    req.write(header);
    sourceRes.on("data", (chunk) => {
      if (!req.write(chunk)) {
        sourceRes.pause();
        req.once("drain", () => sourceRes.resume());
      }
    });
    sourceRes.on("end", () => {
      req.end(footer);
    });
    sourceRes.on("error", (err) => {
      req.destroy(err);
      reject(err);
    });
  });
}

async function uploadBufferToPermanentHost(buffer, filename, contentType) {
  const safeName = sanitizeFilename(filename, contentType && contentType.startsWith("image/") ? "jpg" : "mp4");
  const errors = [];

  // 1. Primary: Pomf.lain.la (Fast from Vercel, permanent, Range 206 supported, up to 100MB)
  try {
    const res = await postMultipart(
      "https://pomf.lain.la/upload.php",
      {},
      "files[]",
      safeName,
      contentType,
      buffer,
      7000
    );
    if (res.status === 200) {
      const json = JSON.parse(res.body);
      if (json && json.success && json.files && json.files[0] && json.files[0].url) {
        return { ok: true, url: json.files[0].url, provider: "pomf" };
      }
    }
    errors.push(`pomf:${res.status}`);
  } catch (err) {
    errors.push(`pomf:${err.message}`);
  }

  // 2. Backup: Catbox.moe (Permanent, CORS *, Range 206 supported, up to 200MB)
  try {
    const res = await postMultipart(
      "https://catbox.moe/user/api.php",
      { reqtype: "fileupload" },
      "fileToUpload",
      safeName,
      contentType,
      buffer,
      7000
    );
    const url = (res.body || "").trim();
    if (res.status === 200 && url.startsWith("https://")) {
      return { ok: true, url, provider: "catbox" };
    }
    errors.push(`catbox:${res.status}:${url.slice(0, 60)}`);
  } catch (err) {
    errors.push(`catbox:${err.message}`);
  }

  return { ok: false, error: errors.join(" | ") };
}

function openStreamWithRedirects(targetUrl, maxRedirects = 5) {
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
        timeout: 8000
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && maxRedirects > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, targetUrl).toString();
          openStreamWithRedirects(nextUrl, maxRedirects - 1).then(resolve, reject);
          return;
        }

        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode} ao acessar arquivo`));
          return;
        }

        resolve(res);
      }
    );

    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("Download timeout")));
    req.end();
  });
}

async function mirrorUrlToPermanentHost(sourceUrl, filename, contentType) {
  const safeName = sanitizeFilename(filename, "mp4");
  const res = await openStreamWithRedirects(sourceUrl);
  const contentLength = parseInt(res.headers["content-length"], 10);
  const resolvedType = contentType || res.headers["content-type"] || "video/mp4";

  // Single-pass stream directly to Pomf (<= 100MB) or Catbox (<= 200MB)
  if (Number.isFinite(contentLength) && contentLength > 0) {
    if (contentLength <= 100 * 1024 * 1024) {
      try {
        const pomfRes = await streamMultipart(
          "https://pomf.lain.la/upload.php",
          {},
          "files[]",
          res,
          contentLength,
          safeName,
          resolvedType,
          (status, text) => {
            if (status !== 200) return null;
            const json = JSON.parse(text);
            return json && json.success && json.files && json.files[0] && json.files[0].url;
          }
        );
        return { ok: true, url: pomfRes.url, provider: "pomf-stream" };
      } catch (pomfErr) {
        // Re-open stream once and try Catbox
        const res2 = await openStreamWithRedirects(sourceUrl);
        const catRes = await streamMultipart(
          "https://catbox.moe/user/api.php",
          { reqtype: "fileupload" },
          "fileToUpload",
          res2,
          contentLength,
          safeName,
          resolvedType,
          (status, text) => (status === 200 && text.startsWith("https://") ? text : null)
        );
        return { ok: true, url: catRes.url, provider: "catbox-stream" };
      }
    } else if (contentLength <= 200 * 1024 * 1024) {
      const catRes = await streamMultipart(
        "https://catbox.moe/user/api.php",
        { reqtype: "fileupload" },
        "fileToUpload",
        res,
        contentLength,
        safeName,
        resolvedType,
        (status, text) => (status === 200 && text.startsWith("https://") ? text : null)
      );
      return { ok: true, url: catRes.url, provider: "catbox-stream" };
    }
  }

  const buffer = await collectStreamBuffer(res, 100 * 1024 * 1024);
  return await uploadBufferToPermanentHost(buffer, safeName, resolvedType);
}

function collectStreamBuffer(res, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    res.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        res.destroy(new Error("Limite de buffer excedido"));
        return;
      }
      chunks.push(chunk);
    });
    res.on("end", () => resolve(Buffer.concat(chunks)));
    res.on("error", reject);
  });
}

module.exports = {
  uploadBufferToPermanentHost,
  mirrorUrlToPermanentHost,
  sanitizeFilename
};
