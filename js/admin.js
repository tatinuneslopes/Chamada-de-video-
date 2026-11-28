// ========================================================
// CHAMADA DE VÍDEO - CREATOR / ADMIN LOGIC
// Allows multiple users/models to generate unique links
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
  const btnRemoveVideo = document.getElementById("btnRemoveVideo");

  const previewFotoWrap = document.getElementById("previewFotoWrap");
  const previewFotoThumb = document.getElementById("previewFotoThumb");
  const previewFotoName = document.getElementById("previewFotoName");
  const btnRemoveFoto = document.getElementById("btnRemoveFoto");

  const btnGenerate = document.getElementById("btnGenerate");
  const outputBox = document.getElementById("outputBox");
  const outputUrl = document.getElementById("outputUrl");
  const btnCopy = document.getElementById("btnCopy");
  const btnTest = document.getElementById("btnTest");
  const toast = document.getElementById("toast");

  let currentVideoData = "";
  let currentFotoData = "";

  // Show Toast
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 3000);
  }

  // Handle Video File Upload
  if (inputFileVideo) {
    inputFileVideo.addEventListener("change", function (e) {
      const file = e.target.files[0];
      if (!file) return;

      // Check size (warn if > 25MB for browser memory)
      if (file.size > 25 * 1024 * 1024) {
        showToast("⚠️ Arquivo grande. Recomendado vídeo curto de até 20MB.");
      }

      const reader = new FileReader();
      reader.onload = function (evt) {
        currentVideoData = evt.target.result;
        if (inputVideoUrl) inputVideoUrl.value = "";
        if (previewVideoWrap) {
          previewVideoWrap.style.display = "flex";
          previewVideoName.textContent = file.name;
        }
        showToast("✓ Vídeo carregado com sucesso!");
      };
      reader.readAsDataURL(file);
    });
  }

  // Handle Photo File Upload
  if (inputFileFoto) {
    inputFileFoto.addEventListener("change", function (e) {
      const file = e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = function (evt) {
        currentFotoData = evt.target.result;
        if (inputFotoUrl) inputFotoUrl.value = "";
        if (previewFotoWrap) {
          previewFotoWrap.style.display = "flex";
          previewFotoThumb.src = currentFotoData;
          previewFotoName.textContent = file.name;
        }
        showToast("✓ Foto carregada!");
      };
      reader.readAsDataURL(file);
    });
  }

  // Remove Video
  if (btnRemoveVideo) {
    btnRemoveVideo.addEventListener("click", () => {
      currentVideoData = "";
      if (inputFileVideo) inputFileVideo.value = "";
      if (previewVideoWrap) previewVideoWrap.style.display = "none";
    });
  }

  // Remove Foto
  if (btnRemoveFoto) {
    btnRemoveFoto.addEventListener("click", () => {
      currentFotoData = "";
      if (inputFileFoto) inputFileFoto.value = "";
      if (previewFotoWrap) previewFotoWrap.style.display = "none";
    });
  }

  // Generate Link
  if (btnGenerate) {
    btnGenerate.addEventListener("click", () => {
      const nome = (inputNome && inputNome.value.trim()) || "Júlia ❤️";
      let video = currentVideoData || (inputVideoUrl && inputVideoUrl.value.trim());
      let foto = currentFotoData || (inputFotoUrl && inputFotoUrl.value.trim());
      let telegram = (inputTelegram && inputTelegram.value.trim()) || "https://t.me/";
      const tempo = (inputTempo && parseInt(inputTempo.value, 10)) || 60;

      // Fallbacks if empty
      if (!foto) {
        foto = "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80";
      }
      if (!video) {
        video = "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4";
      }

      if (!telegram.startsWith("http")) {
        telegram = "https://" + telegram;
      }

      const payload = {
        nome: nome,
        video: video,
        foto: foto,
        telegram: telegram,
        duracao: tempo
      };

      // Save locally as machine defaults
      try {
        localStorage.setItem("chamada_video_config", JSON.stringify(payload));
      } catch (e) {}

      // Build Link
      let finalUrl = window.location.origin ? window.location.origin + "/" : "";
      if (!finalUrl.startsWith("http")) {
        finalUrl = "./index.html";
      }

      // If data is URL strings, encode nicely in Base64
      if (video.startsWith("http") && foto.startsWith("http")) {
        const jsonStr = JSON.stringify(payload);
        const encoded = btoa(unescape(encodeURIComponent(jsonStr)));
        finalUrl += `?data=${encoded}`;
      } else {
        // Direct query string if needed
        const urlParams = new URLSearchParams();
        urlParams.set("nome", nome);
        if (foto.startsWith("http")) urlParams.set("foto", foto);
        if (video.startsWith("http")) urlParams.set("video", video);
        urlParams.set("telegram", telegram);
        urlParams.set("tempo", tempo);
        finalUrl += `?${urlParams.toString()}`;
      }

      // Display Output Box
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

  // Load Saved Defaults on Page Load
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
