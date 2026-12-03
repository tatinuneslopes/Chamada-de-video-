// ========================================================
// CHAMADA DE VÍDEO - CREATOR / ADMIN LOGIC (PERMANENTE & ROBUSTO)
// - Upload permanente via /api/upload e /api/mirror (Catbox + Pomf)
// - Compressão inteligente de foto (carregamento instantâneo)
// - Preview ao vivo e geração de link limpo e curto
// ========================================================

(function () {
  "use strict";

  const VERCEL_DIRECT_LIMIT = 4 * 1024 * 1024; // 4 MB

  // Elements
  const inputNome = document.getElementById("adminNome");
  const inputVideoUrl = document.getElementById("adminVideoUrl");
  const inputFileVideo = document.getElementById("adminFileVideo");
  const inputFotoUrl = document.getElementById("adminFotoUrl");
  const inputFileFoto = document.getElementById("adminFileFoto");
  const inputTelegram = document.getElementById("adminTelegram");
  const inputTempo = document.getElementById("adminTempo");
  const inputTempoUnidade = document.getElementById("adminTempoUnidade");
  const tempoCalculadoHint = document.getElementById("tempoCalculadoHint");

  const previewVideoWrap = document.getElementById("previewVideoWrap");
  const previewVideoName = document.getElementById("previewVideoName");
  const previewVideoStatus = document.getElementById("previewVideoStatus");
  const previewVideoPlayer = document.getElementById("previewVideoPlayer");
  const btnRemoveVideo = document.getElementById("btnRemoveVideo");

  const previewFotoWrap = document.getElementById("previewFotoWrap");
  const previewFotoThumb = document.getElementById("previewFotoThumb");
  const previewFotoName = document.getElementById("previewFotoName");
  const previewFotoStatus = document.getElementById("previewFotoStatus");
  const btnRemoveFoto = document.getElementById("btnRemoveFoto");

  const btnGenerate = document.getElementById("btnGenerate");
  const outputBox = document.getElementById("outputBox");
  const outputUrl = document.getElementById("outputUrl");
  const btnCopy = document.getElementById("btnCopy");
  const btnTest = document.getElementById("btnTest");
  const toast = document.getElementById("toast");

  const defaultGenerateBtnHtml = btnGenerate ? btnGenerate.innerHTML : "";
  let isUploadingVideo = false;
  let isUploadingFoto = false;

  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 3800);
  }

  function updateGenerateButtonState() {
    if (!btnGenerate) return;
    const busy = isUploadingVideo || isUploadingFoto;
    btnGenerate.disabled = busy;
    btnGenerate.style.opacity = busy ? "0.65" : "1";
    if (busy) {
      btnGenerate.innerHTML = "<span>⏳ AGUARDE O UPLOAD TERMINAR...</span>";
    } else {
      btnGenerate.innerHTML = defaultGenerateBtnHtml;
    }
  }

  function isBrokenLegacyHost(url) {
    if (!url || typeof url !== "string") return false;
    return url.includes("tmpfiles.org") || url.includes("litter.catbox.moe");
  }

  function sanitizeFilename(name, fallbackExt) {
    const clean = String(name || `arquivo.${fallbackExt}`).replace(/[^a-zA-Z0-9._-]/g, "_");
    return clean.includes(".") ? clean : `${clean}.${fallbackExt}`;
  }

  // Duration hint update
  function updateDurationHint() {
    if (!tempoCalculadoHint || !inputTempo || !inputTempoUnidade) return;

    const unidade = inputTempoUnidade.value;
    const val = parseInt(inputTempo.value, 10) || 0;

    if (unidade === "auto") {
      inputTempo.style.display = "none";
      tempoCalculadoHint.textContent = "✓ A chamada durará exatamente o tempo do vídeo (encerra quando o vídeo acabar)";
      tempoCalculadoHint.style.color = "#10d070";
      return;
    }

    inputTempo.style.display = "block";

    if (unidade === "s") {
      if (val >= 60) {
        const m = Math.floor(val / 60);
        const rem = val % 60;
        tempoCalculadoHint.textContent = `Duração: ${val} segundos (${m}min ${rem > 0 ? rem + "s" : ""})`;
      } else {
        tempoCalculadoHint.textContent = `Duração: ${val} segundos`;
      }
    } else if (unidade === "m") {
      const segs = val * 60;
      if (val >= 60) {
        const h = (val / 60).toFixed(1);
        tempoCalculadoHint.textContent = `Duração: ${val} minutos (${h} hora(s) / ${segs.toLocaleString()}s)`;
      } else {
        tempoCalculadoHint.textContent = `Duração: ${val} minutos (${segs.toLocaleString()} segundos)`;
      }
    } else if (unidade === "h") {
      const segs = val * 3600;
      const mins = val * 60;
      tempoCalculadoHint.textContent = `Duração: ${val} hora(s) (${mins} minutos / ${segs.toLocaleString()}s)`;
    }

    tempoCalculadoHint.style.color = "#10d070";
  }

  if (inputTempo) inputTempo.addEventListener("input", updateDurationHint);
  if (inputTempoUnidade) inputTempoUnidade.addEventListener("change", updateDurationHint);

  // Direct Upload <= 4MB via /api/upload
  async function uploadSmallViaApi(blob, filename, contentType) {
    const endpoint = `/api/upload?filename=${encodeURIComponent(filename)}&type=${encodeURIComponent(contentType)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: blob
    });
    if (!res.ok) {
      throw new Error(`Erro HTTP ${res.status}`);
    }
    const json = await res.json();
    if (json && json.ok && json.url) {
      return json.url;
    }
    throw new Error((json && json.error) || "Falha no upload");
  }

  // Large Upload > 4MB via CORS-simple filebin staging -> /api/mirror (or /api/v fallback for gigantic files)
  async function uploadLargeViaMirror(file, filename, contentType, onStatus) {
    const bin = "chamada" + Date.now() + Math.random().toString(36).slice(2, 6);
    const stagingUrl = `https://filebin.net/${bin}/${encodeURIComponent(filename)}`;

    if (onStatus) onStatus("⏳ Enviando vídeo (etapa 1/2)...");

    // Use CORS-simple Blob (text/plain, zero custom headers) so browser never triggers blocked OPTIONS preflight
    const plainBlob = new Blob([file], { type: "text/plain" });
    const stageRes = await fetch(stagingUrl, {
      method: "POST",
      body: plainBlob
    });

    if (!stageRes.ok) {
      throw new Error(`Falha ao enviar arquivo (${stageRes.status})`);
    }

    if (onStatus) onStatus("⏳ Finalizando link do vídeo (etapa 2/2)...");

    try {
      const mirrorRes = await fetch("/api/mirror", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceUrl: stagingUrl,
          filename,
          contentType
        })
      });

      if (mirrorRes.ok) {
        const json = await mirrorRes.json();
        if (json && json.ok && json.url) {
          return json.url;
        }
      }
    } catch (mirrorErr) {
      console.warn("Mirror direto excedeu tempo, ativando streaming direto:", mirrorErr);
    }

    // Automatic streaming fallback for very large videos (50MB-500MB+)
    if (window.location.origin && window.location.origin.startsWith("http")) {
      return `${window.location.origin}/api/v?b=${encodeURIComponent(bin)}&f=${encodeURIComponent(filename)}`;
    }
    throw new Error("Falha ao gerar link do vídeo");
  }

  // Unified Permanent Upload with 1 automatic retry
  async function uploadPermanentMedia(blobOrFile, filename, contentType, onStatus) {
    const safeName = sanitizeFilename(filename, contentType.startsWith("image/") ? "jpg" : "mp4");

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        if (blobOrFile.size <= VERCEL_DIRECT_LIMIT) {
          return await uploadSmallViaApi(blobOrFile, safeName, contentType);
        } else {
          return await uploadLargeViaMirror(blobOrFile, safeName, contentType, onStatus);
        }
      } catch (err) {
        console.warn(`Tentativa ${attempt} falhou:`, err);
        if (attempt === 1 && onStatus) {
          onStatus("⏳ Reconectando upload...");
        }
      }
    }
    return null;
  }

  // Compress Photo in Canvas to a crisp, lightweight JPEG Blob
  function compressImageToBlob(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = function (e) {
        const img = new Image();
        img.onload = function () {
          try {
            const canvas = document.createElement("canvas");
            let width = img.width;
            let height = img.height;
            const maxDim = 640;

            if (width > height && width > maxDim) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else if (height > maxDim) {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }

            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, width, height);

            if (canvas.toBlob) {
              canvas.toBlob(
                (blob) => resolve(blob || file),
                "image/jpeg",
                0.85
              );
            } else {
              resolve(file);
            }
          } catch (err) {
            resolve(file);
          }
        };
        img.onerror = () => resolve(file);
        img.src = e.target.result;
      };
      reader.onerror = () => resolve(file);
      reader.readAsDataURL(file);
    });
  }

  // Save to IndexedDB
  function saveToIndexedDB(key, data) {
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open("ChamadaVideoDB", 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains("mediaStore")) {
            db.createObjectStore("mediaStore");
          }
        };
        req.onsuccess = (e) => {
          const db = e.target.result;
          const tx = db.transaction("mediaStore", "readwrite");
          const store = tx.objectStore("mediaStore");
          store.put(data, key);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        };
        req.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  }

  // Handle Video Selection & Upload
  if (inputFileVideo) {
    inputFileVideo.addEventListener("change", async function (e) {
      const file = e.target.files[0];
      if (!file) return;

      isUploadingVideo = true;
      updateGenerateButtonState();

      // Clear stale URL so old video never leaks into the new link
      if (inputVideoUrl) inputVideoUrl.value = "";

      const localBlobUrl = URL.createObjectURL(file);

      if (previewVideoWrap) {
        previewVideoWrap.style.display = "flex";
        if (previewVideoName) previewVideoName.textContent = file.name;
        if (previewVideoStatus) {
          previewVideoStatus.textContent = "⏳ Enviando vídeo permanente...";
          previewVideoStatus.style.color = "#ffaa00";
        }
      }

      if (previewVideoPlayer) {
        previewVideoPlayer.src = localBlobUrl;
        previewVideoPlayer.style.display = "block";
        previewVideoPlayer.load();
      }

      showToast("⏳ Enviando vídeo... Aguarde finalizar!");
      await saveToIndexedDB("local_video_blob", file);

      const permanentUrl = await uploadPermanentMedia(
        file,
        file.name,
        file.type || "video/mp4",
        (statusMsg) => {
          if (previewVideoStatus) previewVideoStatus.textContent = statusMsg;
        }
      );

      isUploadingVideo = false;
      updateGenerateButtonState();

      if (permanentUrl) {
        if (inputVideoUrl) inputVideoUrl.value = permanentUrl;
        if (previewVideoStatus) {
          previewVideoStatus.textContent = "✓ Vídeo salvo e pronto para qualquer cliente!";
          previewVideoStatus.style.color = "#10d070";
        }
        showToast("✓ Vídeo pronto! Link permanente gerado.");
      } else {
        if (previewVideoStatus) {
          previewVideoStatus.textContent = "⚠ Erro de conexão ao enviar vídeo. Clique para tentar novamente ou cole um link MP4 abaixo.";
          previewVideoStatus.style.color = "#ff4d6d";
        }
        showToast("⚠ Erro de conexão ao enviar o vídeo. Tente novamente!");
      }
    });
  }

  // Handle Photo Selection & Upload
  if (inputFileFoto) {
    inputFileFoto.addEventListener("change", async function (e) {
      const file = e.target.files[0];
      if (!file) return;

      isUploadingFoto = true;
      updateGenerateButtonState();

      // Clear stale URL so old photo never leaks into the new link
      if (inputFotoUrl) inputFotoUrl.value = "";

      const localUrl = URL.createObjectURL(file);
      if (previewFotoThumb) previewFotoThumb.src = localUrl;
      if (previewFotoWrap) {
        previewFotoWrap.style.display = "flex";
        if (previewFotoName) previewFotoName.textContent = file.name;
        if (previewFotoStatus) {
          previewFotoStatus.textContent = "⏳ Enviando foto permanente...";
          previewFotoStatus.style.color = "#ffaa00";
        }
      }

      const compressedBlob = await compressImageToBlob(file);
      await saveToIndexedDB("local_foto_blob", compressedBlob);

      const photoFilename = (file.name || "modelo").replace(/\.[^.]+$/, "") + ".jpg";
      const permanentUrl = await uploadPermanentMedia(
        compressedBlob,
        photoFilename,
        "image/jpeg",
        (statusMsg) => {
          if (previewFotoStatus) previewFotoStatus.textContent = statusMsg;
        }
      );

      isUploadingFoto = false;
      updateGenerateButtonState();

      if (permanentUrl) {
        if (inputFotoUrl) inputFotoUrl.value = permanentUrl;
        if (previewFotoStatus) {
          previewFotoStatus.textContent = "✓ Foto salva e pronta!";
          previewFotoStatus.style.color = "#10d070";
        }
        showToast("✓ Foto salva com sucesso!");
      } else {
        if (previewFotoStatus) {
          previewFotoStatus.textContent = "⚠ Falha ao enviar foto. Tente novamente ou cole o link abaixo.";
          previewFotoStatus.style.color = "#ff4d6d";
        }
        showToast("⚠ Erro ao enviar a foto. Tente novamente!");
      }
    });
  }

  // Remove Video
  if (btnRemoveVideo) {
    btnRemoveVideo.addEventListener("click", () => {
      if (inputFileVideo) inputFileVideo.value = "";
      if (inputVideoUrl) inputVideoUrl.value = "";
      if (previewVideoPlayer) {
        previewVideoPlayer.pause();
        previewVideoPlayer.src = "";
        previewVideoPlayer.style.display = "none";
      }
      if (previewVideoWrap) previewVideoWrap.style.display = "none";
    });
  }

  // Remove Photo
  if (btnRemoveFoto) {
    btnRemoveFoto.addEventListener("click", () => {
      if (inputFileFoto) inputFileFoto.value = "";
      if (inputFotoUrl) inputFotoUrl.value = "";
      if (previewFotoWrap) previewFotoWrap.style.display = "none";
    });
  }

  // Generate Link
  if (btnGenerate) {
    btnGenerate.addEventListener("click", async () => {
      if (isUploadingVideo || isUploadingFoto) {
        showToast("⏳ Aguarde o upload terminar para gerar o link!");
        return;
      }

      const nome = (inputNome && inputNome.value.trim()) || "Talita ❤️";
      let video = (inputVideoUrl && inputVideoUrl.value.trim()) || "";
      let foto = (inputFotoUrl && inputFotoUrl.value.trim()) || "";
      let telegram = (inputTelegram && inputTelegram.value.trim()) || "https://t.me/";

      const isHosted = window.location.origin && window.location.origin.startsWith("http");
      if (isHosted && (!video.startsWith("http") || !foto.startsWith("http"))) {
        showToast("⚠ Envie (ou cole) o vídeo e a foto da modelo antes de gerar o link!");
        return;
      }

      let tempoFinal = 60;
      const unidade = (inputTempoUnidade && inputTempoUnidade.value) || "s";
      const qtd = parseInt(inputTempo && inputTempo.value, 10) || 60;

      if (unidade === "auto") {
        tempoFinal = "auto";
      } else if (unidade === "s") {
        tempoFinal = qtd;
      } else if (unidade === "m") {
        tempoFinal = qtd * 60;
      } else if (unidade === "h") {
        tempoFinal = qtd * 3600;
      }

      if (!telegram.startsWith("http")) {
        telegram = "https://" + telegram;
      }

      const payload = {
        nome: nome,
        video: video,
        foto: foto,
        telegram: telegram,
        duracao: tempoFinal
      };

      // Save locally for convenience
      await saveToIndexedDB("current_config", payload);
      try {
        localStorage.setItem("chamada_video_config", JSON.stringify(payload));
      } catch (e) {}

      let baseUrl = window.location.origin ? window.location.origin : "";
      if (!baseUrl.startsWith("http")) {
        baseUrl = ".";
      }

      // Build clean, compact URL (no huge base64 duplication!)
      let finalUrl = `${baseUrl}/?nome=${encodeURIComponent(nome)}&duracao=${tempoFinal}&telegram=${encodeURIComponent(telegram)}`;
      if (foto && foto.startsWith("http")) {
        finalUrl += `&foto=${encodeURIComponent(foto)}`;
      }
      if (video && video.startsWith("http")) {
        finalUrl += `&video=${encodeURIComponent(video)}`;
      }

      if (outputBox && outputUrl) {
        outputUrl.value = finalUrl;
        outputBox.style.display = "block";
        outputBox.scrollIntoView({ behavior: "smooth" });
      }

      if (btnTest) {
        btnTest.href = finalUrl;
      }

      showToast("✓ Link gerado com sucesso!");
    });
  }

  // Copy Button
  if (btnCopy) {
    btnCopy.addEventListener("click", () => {
      if (!outputUrl) return;
      outputUrl.select();
      outputUrl.setSelectionRange(0, 99999);

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(outputUrl.value).then(() => {
          showToast("✓ Link copiado! Só colar no Telegram!");
        }).catch(() => {
          document.execCommand("copy");
          showToast("✓ Link copiado!");
        });
      } else {
        document.execCommand("copy");
        showToast("✓ Link copiado!");
      }
    });
  }

  // Pre-load saved configs (ignoring broken/expired legacy hosts)
  try {
    const saved = localStorage.getItem("chamada_video_config");
    if (saved) {
      const data = JSON.parse(saved);
      if (inputNome && data.nome) inputNome.value = data.nome;
      if (inputTelegram && data.telegram) inputTelegram.value = data.telegram;

      if (data.video && data.video.startsWith("http") && !isBrokenLegacyHost(data.video)) {
        if (inputVideoUrl) inputVideoUrl.value = data.video;
        if (previewVideoWrap && previewVideoName && previewVideoStatus) {
          previewVideoWrap.style.display = "flex";
          previewVideoName.textContent = "Último vídeo salvo";
          previewVideoStatus.textContent = "✓ Vídeo salvo anteriormente";
          previewVideoStatus.style.color = "#10d070";
        }
      }

      if (data.foto && data.foto.startsWith("http") && !isBrokenLegacyHost(data.foto)) {
        if (inputFotoUrl) inputFotoUrl.value = data.foto;
        if (previewFotoWrap && previewFotoThumb && previewFotoName && previewFotoStatus) {
          previewFotoWrap.style.display = "flex";
          previewFotoThumb.src = data.foto;
          previewFotoName.textContent = "Última foto salva";
          previewFotoStatus.textContent = "✓ Foto salva anteriormente";
          previewFotoStatus.style.color = "#10d070";
        }
      }

      if (data.duracao) {
        if (data.duracao === "auto") {
          if (inputTempoUnidade) inputTempoUnidade.value = "auto";
        } else {
          const d = parseInt(data.duracao, 10);
          if (d >= 3600 && d % 3600 === 0) {
            if (inputTempo) inputTempo.value = d / 3600;
            if (inputTempoUnidade) inputTempoUnidade.value = "h";
          } else if (d >= 60 && d % 60 === 0) {
            if (inputTempo) inputTempo.value = d / 60;
            if (inputTempoUnidade) inputTempoUnidade.value = "m";
          } else if (d > 0) {
            if (inputTempo) inputTempo.value = d;
            if (inputTempoUnidade) inputTempoUnidade.value = "s";
          }
        }
      }
    }
  } catch (e) {}

  updateDurationHint();
})();
