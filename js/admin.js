// ========================================================
// CHAMADA DE VÍDEO - CREATOR / ADMIN LOGIC (ROBUSTO)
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

  const previewVideoWrap = document.getElementById("previewVideoWrap");
  const previewVideoName = document.getElementById("previewVideoName");
  const previewVideoStatus = document.getElementById("previewVideoStatus");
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

  let currentVideoBlob = null;
  let currentFotoBlob = null;

  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 3500);
  }

  // Upload file to cloud to get permanent direct URL
  async function uploadToCloud(file, onProgress) {
    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await fetch("https://tmpfiles.org/api/v1/upload", {
        method: "POST",
        body: formData
      });

      if (!response.ok) throw new Error("Erro no servidor de nuvem");
      const json = await response.json();

      if (json && json.data && json.data.url) {
        // tmpfiles returns https://tmpfiles.org/123/file.mp4 -> direct link is https://tmpfiles.org/dl/123/file.mp4
        const directUrl = json.data.url.replace("tmpfiles.org/", "tmpfiles.org/dl/");
        return directUrl;
      }
      throw new Error("Resposta inválida da nuvem");
    } catch (err) {
      console.warn("Falha no upload para tmpfiles:", err);
      return null;
    }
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

  // Handle Video Upload
  if (inputFileVideo) {
    inputFileVideo.addEventListener("change", async function (e) {
      const file = e.target.files[0];
      if (!file) return;

      currentVideoBlob = file;
      if (previewVideoWrap) {
        previewVideoWrap.style.display = "flex";
        if (previewVideoName) previewVideoName.textContent = file.name;
        if (previewVideoStatus) {
          previewVideoStatus.textContent = "⏳ Enviando para a nuvem...";
          previewVideoStatus.style.color = "#ffaa00";
        }
      }

      showToast("⏳ Enviando vídeo para a nuvem...");

      const cloudUrl = await uploadToCloud(file);
      if (cloudUrl) {
        if (inputVideoUrl) inputVideoUrl.value = cloudUrl;
        if (previewVideoStatus) {
          previewVideoStatus.textContent = "✓ Link em nuvem pronto e ativo!";
          previewVideoStatus.style.color = "#10d070";
        }
        showToast("✓ Vídeo salvo e link gerado com sucesso!");
      } else {
        if (previewVideoStatus) {
          previewVideoStatus.textContent = "✓ Salvo no aparelho (IndexedDB)";
          previewVideoStatus.style.color = "#10d070";
        }
        showToast("✓ Vídeo salvo localmente no seu aparelho!");
      }

      // Also save file in local IndexedDB for immediate testing
      const reader = new FileReader();
      reader.onload = function (evt) {
        saveToIndexedDB("local_video", evt.target.result);
      };
      reader.readAsDataURL(file);
    });
  }

  // Handle Photo Upload
  if (inputFileFoto) {
    inputFileFoto.addEventListener("change", async function (e) {
      const file = e.target.files[0];
      if (!file) return;

      currentFotoBlob = file;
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

      const cloudUrl = await uploadToCloud(file);
      if (cloudUrl) {
        if (inputFotoUrl) inputFotoUrl.value = cloudUrl;
        if (previewFotoStatus) {
          previewFotoStatus.textContent = "✓ Foto em nuvem pronta!";
          previewFotoStatus.style.color = "#10d070";
        }
        showToast("✓ Foto salva com sucesso!");
      } else {
        if (previewFotoStatus) {
          previewFotoStatus.textContent = "✓ Salvo no aparelho";
          previewFotoStatus.style.color = "#10d070";
        }
      }

      const reader = new FileReader();
      reader.onload = function (evt) {
        saveToIndexedDB("local_foto", evt.target.result);
      };
      reader.readAsDataURL(file);
    });
  }

  // Remove Video
  if (btnRemoveVideo) {
    btnRemoveVideo.addEventListener("click", () => {
      currentVideoBlob = null;
      if (inputFileVideo) inputFileVideo.value = "";
      if (inputVideoUrl) inputVideoUrl.value = "";
      if (previewVideoWrap) previewVideoWrap.style.display = "none";
    });
  }

  // Remove Foto
  if (btnRemoveFoto) {
    btnRemoveFoto.addEventListener("click", () => {
      currentFotoBlob = null;
      if (inputFileFoto) inputFileFoto.value = "";
      if (inputFotoUrl) inputFotoUrl.value = "";
      if (previewFotoWrap) previewFotoWrap.style.display = "none";
    });
  }

  // Generate Link
  if (btnGenerate) {
    btnGenerate.addEventListener("click", async () => {
      const nome = (inputNome && inputNome.value.trim()) || "Júlia ❤️";
      let video = (inputVideoUrl && inputVideoUrl.value.trim()) || "";
      let foto = (inputFotoUrl && inputFotoUrl.value.trim()) || "";
      let telegram = (inputTelegram && inputTelegram.value.trim()) || "https://t.me/";
      const tempo = (inputTempo && parseInt(inputTempo.value, 10)) || 60;

      if (!telegram.startsWith("http")) {
        telegram = "https://" + telegram;
      }

      // If user uploaded file and it hasn't finished cloud upload or is local
      if (!foto) {
        foto = "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80";
      }
      if (!video) {
        video = "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4";
      }

      const payload = {
        nome: nome,
        video: video,
        foto: foto,
        telegram: telegram,
        duracao: tempo
      };

      // Save locally to IndexedDB & LocalStorage
      await saveToIndexedDB("current_config", payload);
      try {
        localStorage.setItem("chamada_video_config", JSON.stringify(payload));
      } catch (e) {}

      // Build Base URL
      let baseUrl = window.location.origin ? window.location.origin : "";
      if (!baseUrl.startsWith("http")) {
        baseUrl = ".";
      }

      // Safe Base64 encoding
      let encodedData = "";
      try {
        const jsonStr = JSON.stringify(payload);
        encodedData = btoa(unescape(encodeURIComponent(jsonStr)));
      } catch (e) {}

      // Build Clean URL
      let finalUrl = `${baseUrl}/?nome=${encodeURIComponent(nome)}&duracao=${tempo}&telegram=${encodeURIComponent(telegram)}`;
      if (foto.startsWith("http")) {
        finalUrl += `&foto=${encodeURIComponent(foto)}`;
      }
      if (video.startsWith("http")) {
        finalUrl += `&video=${encodeURIComponent(video)}`;
      }
      if (encodedData) {
        finalUrl += `&data=${encodeURIComponent(encodedData)}`;
      }

      // Show Output Box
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

  // Copy Link Button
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
      if (inputTempo && data.duracao) inputTempo.value = data.duracao;
    }
  } catch (e) {}

})();
