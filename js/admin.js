// ========================================================
// CHAMADA DE VÍDEO - CREATOR / ADMIN LOGIC (RÁPIDO & ROBUSTO)
// - Upload 1-hop via /api/upload (Pomf/Catbox) para fotos e vídeos até 4MB
// - Upload sem trava para vídeos grandes (qualquer tamanho) com resposta imediata
// - Sem botão travado: gerar link funciona de forma fluida mesmo clicando rápido
// ========================================================

(function () {
  "use strict";

  const VERCEL_DIRECT_LIMIT = 4 * 1024 * 1024; // 4 MB
  const MIRROR_SYNC_LIMIT = 16 * 1024 * 1024;  // 16 MB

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
  let activeVideoUploadPromise = null;
  let activeFotoUploadPromise = null;

  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 3500);
  }

  function isBrokenLegacyHost(url) {
    if (!url || typeof url !== "string") return false;
    return url.includes("tmpfiles.org") || url.includes("litter.catbox.moe");
  }

  function sanitizeFilename(name, fallbackExt) {
    const clean = String(name || `arquivo.${fallbackExt}`).replace(/[^a-zA-Z0-9._-]/g, "_");
    return clean.includes(".") ? clean : `${clean}.${fallbackExt}`;
  }

  function fetchWithTimeout(url, options, timeoutMs) {
    if (typeof AbortController === "undefined") {
      return fetch(url, options);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return fetch(url, Object.assign({}, options, { signal: controller.signal })).finally(() => {
      clearTimeout(timer);
    });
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
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: blob
      },
      15000
    );
    if (!res.ok) {
      throw new Error(`Erro HTTP ${res.status}`);
    }
    const json = await res.json();
    if (json && json.ok && json.url) {
      return json.url;
    }
    throw new Error((json && json.error) || "Falha no upload");
  }

  // Trigger mirror in background or with quick cap
  function requestMirror(stagingUrl, filename, contentType, timeoutMs) {
    return fetchWithTimeout(
      "/api/mirror",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceUrl: stagingUrl,
          filename,
          contentType
        })
      },
      timeoutMs
    ).then(async (res) => {
      if (!res.ok) return null;
      const json = await res.json();
      return json && json.ok && json.url ? json.url : null;
    }).catch(() => null);
  }

  // Large Upload > 4MB via CORS-simple filebin staging -> instant /api/v or fast mirror
  async function uploadLargeFast(file, filename, contentType, onStatus) {
    const bin = "chamada" + Date.now() + Math.random().toString(36).slice(2, 6);
    const stagingUrl = `https://filebin.net/${bin}/${encodeURIComponent(filename)}`;
    const instantStreamUrl =
      window.location.origin && window.location.origin.startsWith("http")
        ? `${window.location.origin}/api/v?b=${encodeURIComponent(bin)}&f=${encodeURIComponent(filename)}`
        : stagingUrl;

    if (onStatus) onStatus("⏳ Carregando vídeo...");

    // CORS-simple Blob (text/plain, zero custom headers -> no blocked preflight)
    const plainBlob = new Blob([file], { type: "text/plain" });
    const stageRes = await fetchWithTimeout(
      stagingUrl,
      {
        method: "POST",
        body: plainBlob
      },
      60000
    );

    if (!stageRes.ok) {
      throw new Error(`Falha ao enviar arquivo (${stageRes.status})`);
    }

    // For very large videos (> 16MB), unlock immediately with /api/v and upgrade silently in background
    if (file.size > MIRROR_SYNC_LIMIT) {
      requestMirror(stagingUrl, filename, contentType, 9500).then((permUrl) => {
        if (permUrl && inputVideoUrl && inputVideoUrl.value === instantStreamUrl) {
          inputVideoUrl.value = permUrl;
        }
      });
      return instantStreamUrl;
    }

    // For medium videos (4MB - 16MB), try quick 6.5s mirror, otherwise instant /api/v
    if (onStatus) onStatus("⏳ Finalizando link...");
    const permUrl = await requestMirror(stagingUrl, filename, contentType, 6500);
    return permUrl || instantStreamUrl;
  }

  // Unified Upload with 1 fast retry
  async function uploadMediaFast(blobOrFile, filename, contentType, onStatus) {
    const safeName = sanitizeFilename(filename, contentType.startsWith("image/") ? "jpg" : "mp4");

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        if (blobOrFile.size <= VERCEL_DIRECT_LIMIT) {
          return await uploadSmallViaApi(blobOrFile, safeName, contentType);
        } else {
          return await uploadLargeFast(blobOrFile, safeName, contentType, onStatus);
        }
      } catch (err) {
        console.warn(`Tentativa ${attempt} falhou:`, err);
      }
    }
    return null;
  }

  // Compress Photo in Canvas to lightweight JPEG Blob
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
              canvas.toBlob((blob) => resolve(blob || file), "image/jpeg", 0.85);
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
    inputFileVideo.addEventListener("change", function (e) {
      const file = e.target.files[0];
      if (!file) return;

      if (inputVideoUrl) inputVideoUrl.value = "";

      const localBlobUrl = URL.createObjectURL(file);

      if (previewVideoWrap) {
        previewVideoWrap.style.display = "flex";
        if (previewVideoName) previewVideoName.textContent = file.name;
        if (previewVideoStatus) {
          previewVideoStatus.textContent = "⏳ Preparando vídeo...";
          previewVideoStatus.style.color = "#ffaa00";
        }
      }

      if (previewVideoPlayer) {
        previewVideoPlayer.src = localBlobUrl;
        previewVideoPlayer.style.display = "block";
        previewVideoPlayer.load();
      }

      const task = (async () => {
        try {
          await saveToIndexedDB("local_video_blob", file);

          const url = await uploadMediaFast(
            file,
            file.name,
            file.type || "video/mp4",
            (statusMsg) => {
              if (previewVideoStatus) previewVideoStatus.textContent = statusMsg;
            }
          );

          if (url) {
            if (inputVideoUrl) inputVideoUrl.value = url;
            if (previewVideoStatus) {
              previewVideoStatus.textContent = "✓ Vídeo pronto!";
              previewVideoStatus.style.color = "#10d070";
            }
            showToast("✓ Vídeo pronto!");
          } else {
            if (previewVideoStatus) {
              previewVideoStatus.textContent = "⚠ Erro ao carregar vídeo. Tente novamente ou cole o link MP4 abaixo.";
              previewVideoStatus.style.color = "#ff4d6d";
            }
            showToast("⚠ Erro de conexão ao enviar vídeo. Tente novamente!");
          }
        } catch (err) {
          if (previewVideoStatus) {
            previewVideoStatus.textContent = "⚠ Erro ao carregar vídeo. Tente novamente.";
            previewVideoStatus.style.color = "#ff4d6d";
          }
        } finally {
          if (activeVideoUploadPromise === task) {
            activeVideoUploadPromise = null;
          }
        }
      })();

      activeVideoUploadPromise = task;
    });
  }

  // Handle Photo Selection & Upload
  if (inputFileFoto) {
    inputFileFoto.addEventListener("change", function (e) {
      const file = e.target.files[0];
      if (!file) return;

      if (inputFotoUrl) inputFotoUrl.value = "";

      const localUrl = URL.createObjectURL(file);
      if (previewFotoThumb) previewFotoThumb.src = localUrl;
      if (previewFotoWrap) {
        previewFotoWrap.style.display = "flex";
        if (previewFotoName) previewFotoName.textContent = file.name;
        if (previewFotoStatus) {
          previewFotoStatus.textContent = "⏳ Preparando foto...";
          previewFotoStatus.style.color = "#ffaa00";
        }
      }

      const task = (async () => {
        try {
          const compressedBlob = await compressImageToBlob(file);
          await saveToIndexedDB("local_foto_blob", compressedBlob);

          const photoFilename = (file.name || "modelo").replace(/\.[^.]+$/, "") + ".jpg";
          const url = await uploadMediaFast(
            compressedBlob,
            photoFilename,
            "image/jpeg",
            (statusMsg) => {
              if (previewFotoStatus) previewFotoStatus.textContent = statusMsg;
            }
          );

          if (url) {
            if (inputFotoUrl) inputFotoUrl.value = url;
            if (previewFotoStatus) {
              previewFotoStatus.textContent = "✓ Foto pronta!";
              previewFotoStatus.style.color = "#10d070";
            }
            showToast("✓ Foto pronta!");
          } else {
            if (previewFotoStatus) {
              previewFotoStatus.textContent = "⚠ Erro ao enviar foto. Tente novamente ou cole o link abaixo.";
              previewFotoStatus.style.color = "#ff4d6d";
            }
            showToast("⚠ Erro de conexão ao enviar foto.");
          }
        } catch (err) {
          if (previewFotoStatus) {
            previewFotoStatus.textContent = "⚠ Erro ao enviar foto. Tente novamente.";
            previewFotoStatus.style.color = "#ff4d6d";
          }
        } finally {
          if (activeFotoUploadPromise === task) {
            activeFotoUploadPromise = null;
          }
        }
      })();

      activeFotoUploadPromise = task;
    });
  }

  // Remove Video
  if (btnRemoveVideo) {
    btnRemoveVideo.addEventListener("click", () => {
      activeVideoUploadPromise = null;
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
      activeFotoUploadPromise = null;
      if (inputFileFoto) inputFileFoto.value = "";
      if (inputFotoUrl) inputFotoUrl.value = "";
      if (previewFotoWrap) previewFotoWrap.style.display = "none";
    });
  }

  // Generate Link (waits seamlessly if an upload is in its final seconds)
  if (btnGenerate) {
    btnGenerate.addEventListener("click", async () => {
      if (activeVideoUploadPromise || activeFotoUploadPromise) {
        btnGenerate.innerHTML = "<span>⏳ FINALIZANDO LINK...</span>";
        showToast("⏳ Concluindo preparação do link...");
        try {
          await Promise.all([activeVideoUploadPromise, activeFotoUploadPromise]);
        } catch (e) {}
        btnGenerate.innerHTML = defaultGenerateBtnHtml;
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

      await saveToIndexedDB("current_config", payload);
      try {
        localStorage.setItem("chamada_video_config", JSON.stringify(payload));
      } catch (e) {}

      let baseUrl = window.location.origin ? window.location.origin : "";
      if (!baseUrl.startsWith("http")) {
        baseUrl = ".";
      }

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

  // Pre-load saved configs (ignoring broken legacy hosts)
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
