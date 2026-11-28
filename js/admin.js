// ========================================================
// CHAMADA DE VÍDEO - CREATOR / ADMIN LOGIC (ROBUSTO & MULTIUSUÁRIO)
// Suporte a qualquer duração (segundos, minutos, horas, mesmo tempo do vídeo)
// Upload seguro na nuvem com preview de vídeo direto
// ========================================================

(function () {
  "use strict";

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

  let isUploadingVideo = false;
  let isUploadingFoto = false;

  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 3500);
  }

  // Update Duration Explanation Hint
  function updateDurationHint() {
    if (!tempoCalculadoHint || !inputTempo || !inputTempoUnidade) return;

    const unidade = inputTempoUnidade.value;
    const val = parseInt(inputTempo.value, 10) || 0;

    if (unidade === "auto") {
      inputTempo.style.display = "none";
      tempoCalculadoHint.textContent = "✓ A chamada durará exatamente o tempo do vídeo (finaliza quando o vídeo acabar)";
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

  // Upload to Litterbox or tmpfiles
  async function uploadToCloud(file, onProgress) {
    // 1. Try Litterbox
    try {
      const formData = new FormData();
      formData.append("reqtype", "fileupload");
      formData.append("time", "72h");
      formData.append("fileToUpload", file);

      const res = await fetch("https://litterbox.catbox.moe/resources/internals/api.php", {
        method: "POST",
        body: formData
      });

      if (res.ok) {
        const url = (await res.text()).trim();
        if (url.startsWith("http")) {
          return url;
        }
      }
    } catch (e) {
      console.warn("Litterbox indisponível, tentando tmpfiles...", e);
    }

    // 2. Fallback: tmpfiles.org
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("https://tmpfiles.org/api/v1/upload", {
        method: "POST",
        body: formData
      });

      if (res.ok) {
        const json = await res.json();
        if (json && json.data && json.data.url) {
          return json.data.url.replace("tmpfiles.org/", "tmpfiles.org/dl/");
        }
      }
    } catch (err) {
      console.warn("tmpfiles falhou:", err);
    }

    return null;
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
      if (btnGenerate) {
        btnGenerate.disabled = true;
        btnGenerate.style.opacity = "0.6";
        btnGenerate.innerHTML = `<span>⏳ Enviando vídeo para a nuvem...</span>`;
      }

      const localBlobUrl = URL.createObjectURL(file);

      if (previewVideoWrap) {
        previewVideoWrap.style.display = "flex";
        if (previewVideoName) previewVideoName.textContent = file.name;
        if (previewVideoStatus) {
          previewVideoStatus.textContent = "⏳ Enviando vídeo para a nuvem, aguarde...";
          previewVideoStatus.style.color = "#ffaa00";
        }
      }

      if (previewVideoPlayer) {
        previewVideoPlayer.src = localBlobUrl;
        previewVideoPlayer.style.display = "block";
        previewVideoPlayer.load();
      }

      showToast("⏳ Enviando vídeo para a nuvem... Por favor aguarde!");

      // Save blob locally in IndexedDB immediately
      await saveToIndexedDB("local_video_blob", file);

      // Upload to Cloud
      const cloudUrl = await uploadToCloud(file);
      isUploadingVideo = false;

      if (cloudUrl) {
        if (inputVideoUrl) inputVideoUrl.value = cloudUrl;
        if (previewVideoStatus) {
          previewVideoStatus.textContent = "✓ Vídeo pronto e salvo na nuvem com link direto!";
          previewVideoStatus.style.color = "#10d070";
        }
        showToast("✓ Vídeo salvo com sucesso na nuvem!");
      } else {
        if (previewVideoStatus) {
          previewVideoStatus.textContent = "✓ Salvo no aparelho (IndexedDB)";
          previewVideoStatus.style.color = "#10d070";
        }
        showToast("✓ Salvo no seu aparelho com sucesso!");
      }

      if (btnGenerate) {
        btnGenerate.disabled = false;
        btnGenerate.style.opacity = "1";
        btnGenerate.innerHTML = `<svg viewBox="0 0 24 24"><path d="M17 10.5V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3.5l4 4v-11l-4 4z"/></svg><span>GERAR LINK DA CHAMADA</span>`;
      }
    });
  }

  // Handle Photo Selection & Upload
  if (inputFileFoto) {
    inputFileFoto.addEventListener("change", async function (e) {
      const file = e.target.files[0];
      if (!file) return;

      isUploadingFoto = true;
      const localUrl = URL.createObjectURL(file);

      if (previewFotoThumb) previewFotoThumb.src = localUrl;
      if (previewFotoWrap) {
        previewFotoWrap.style.display = "flex";
        if (previewFotoName) previewFotoName.textContent = file.name;
        if (previewFotoStatus) {
          previewFotoStatus.textContent = "⏳ Enviando foto...";
          previewFotoStatus.style.color = "#ffaa00";
        }
      }

      // Save blob locally
      await saveToIndexedDB("local_foto_blob", file);

      const cloudUrl = await uploadToCloud(file);
      isUploadingFoto = false;

      if (cloudUrl) {
        if (inputFotoUrl) inputFotoUrl.value = cloudUrl;
        if (previewFotoStatus) {
          previewFotoStatus.textContent = "✓ Foto salva na nuvem!";
          previewFotoStatus.style.color = "#10d070";
        }
        showToast("✓ Foto salva com sucesso!");
      } else {
        if (previewFotoStatus) {
          previewFotoStatus.textContent = "✓ Salva no aparelho";
          previewFotoStatus.style.color = "#10d070";
        }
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

      // Calculate total seconds based on unit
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

      const fallbackFoto = "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80";
      const fallbackVideo = "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4";

      const payload = {
        nome: nome,
        video: video || fallbackVideo,
        foto: foto || fallbackFoto,
        telegram: telegram,
        duracao: tempoFinal
      };

      // Save locally
      await saveToIndexedDB("current_config", payload);
      try {
        localStorage.setItem("chamada_video_config", JSON.stringify(payload));
      } catch (e) {}

      // Base URL
      let baseUrl = window.location.origin ? window.location.origin : "";
      if (!baseUrl.startsWith("http")) {
        baseUrl = ".";
      }

      // Safe Base64
      let encodedData = "";
      try {
        const jsonStr = JSON.stringify(payload);
        encodedData = btoa(unescape(encodeURIComponent(jsonStr)));
      } catch (e) {}

      // Build Link
      let finalUrl = `${baseUrl}/?nome=${encodeURIComponent(nome)}&duracao=${tempoFinal}&telegram=${encodeURIComponent(telegram)}`;
      if (foto && foto.startsWith("http")) {
        finalUrl += `&foto=${encodeURIComponent(foto)}`;
      }
      if (video && video.startsWith("http")) {
        finalUrl += `&video=${encodeURIComponent(video)}`;
      }
      if (encodedData) {
        finalUrl += `&data=${encodeURIComponent(encodedData)}`;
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

  // Load Saved Defaults
  try {
    const saved = localStorage.getItem("chamada_video_config");
    if (saved) {
      const data = JSON.parse(saved);
      if (inputNome && data.nome) inputNome.value = data.nome;
      if (inputVideoUrl && data.video && data.video.startsWith("http")) inputVideoUrl.value = data.video;
      if (inputFotoUrl && data.foto && data.foto.startsWith("http")) inputFotoUrl.value = data.foto;
      if (inputTelegram && data.telegram) inputTelegram.value = data.telegram;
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
          } else {
            if (inputTempo) inputTempo.value = d;
            if (inputTempoUnidade) inputTempoUnidade.value = "s";
          }
        }
      }
    }
  } catch (e) {}

  updateDurationHint();
})();
