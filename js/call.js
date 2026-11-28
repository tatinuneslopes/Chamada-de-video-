// ========================================================
// CHAMADA DE VÍDEO - CLIENT ENGINE (ULTRA-REALISTA & INDEPENDENTE)
// - Vídeo em loop contínuo: nunca trava nem congela
// - Áudio com desbloqueio instantâneo para todos os celulares
// - Suporte a qualquer duração (segundos, minutos, horas ou duração do vídeo)
// - Câmera do cliente no topo (Picture-in-Picture)
// ========================================================

(function () {
  "use strict";

  const DEFAULT_CONFIG = {
    nome: "Talita ❤️",
    foto: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80",
    video: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
    telegram: "https://t.me/",
    duracao: 60,
    tituloAgradecimento: "Gostou da chamada exclusiva?",
    mensagemPosChamada: "Minha chamada foi finalizada, mas eu estou te esperando agora no Telegram para continuarmos conversando no privado!"
  };

  let callConfig = Object.assign({}, DEFAULT_CONFIG);

  // DOM Elements
  const elBgBlur = document.getElementById("callBgBlur");
  const elAvatarImg = document.getElementById("avatarImg");
  const elCallerName = document.getElementById("callerName");

  const elScreenIncoming = document.getElementById("screenIncoming");
  const elScreenActive = document.getElementById("screenActive");
  const elScreenEnded = document.getElementById("screenEnded");

  const elActiveThumb = document.getElementById("activeThumb");
  const elActiveName = document.getElementById("activeName");
  const elActiveTimer = document.getElementById("activeTimer");
  const elCallVideo = document.getElementById("callVideo");

  const elSelfCameraVideo = document.getElementById("selfCameraVideo");
  const elSelfPipPlaceholder = document.querySelector(".self-pip-placeholder");

  const elEndedThumb = document.getElementById("endedThumb");
  const elEndedName = document.getElementById("endedName");
  const elEndedDuration = document.getElementById("endedDuration");
  const elEndedTitle = document.getElementById("endedTitle");
  const elEndedDesc = document.getElementById("endedDesc");
  const elBtnTelegram = document.getElementById("btnTelegram");

  // Controls
  const elSliderTrack = document.getElementById("sliderTrack");
  const elSliderHandle = document.getElementById("sliderHandle");
  const elBtnHangup = document.getElementById("btnHangup");
  const elBtnToggleMic = document.getElementById("btnToggleMic");
  const elBtnToggleCam = document.getElementById("btnToggleCam");

  let isCallAnswered = false;
  let isCallEnded = false;
  let callStartTime = 0;
  let timerInterval = null;
  let audioCtx = null;
  let ringInterval = null;
  let userCameraStream = null;

  // Safe Base64 decode
  function safeBase64Decode(str) {
    try {
      let base64 = str.replace(/-/g, "+").replace(/_/g, "/");
      while (base64.length % 4) {
        base64 += "=";
      }
      return decodeURIComponent(escape(window.atob(base64)));
    } catch (e) {
      try {
        return window.atob(str);
      } catch (err) {
        return null;
      }
    }
  }

  // Load Config
  async function resolveConfig() {
    const params = new URLSearchParams(window.location.search);
    let fromUrl = {};

    // 1. Check ?data= parameter
    if (params.has("data")) {
      const decodedStr = safeBase64Decode(params.get("data"));
      if (decodedStr) {
        try {
          const parsed = JSON.parse(decodedStr);
          Object.assign(fromUrl, parsed);
        } catch (e) {
          console.warn("Falha no JSON do parâmetro data:", e);
        }
      }
    }

    // 2. Direct query parameters
    if (params.has("nome")) fromUrl.nome = params.get("nome");
    if (params.has("foto")) fromUrl.foto = params.get("foto");
    if (params.has("video")) fromUrl.video = params.get("video");
    if (params.has("telegram")) fromUrl.telegram = params.get("telegram");

    if (params.has("duracao")) {
      const d = params.get("duracao");
      fromUrl.duracao = d === "auto" ? "auto" : parseInt(d, 10) || 60;
    } else if (params.has("tempo")) {
      const t = params.get("tempo");
      fromUrl.duracao = t === "auto" ? "auto" : parseInt(t, 10) || 60;
    }

    if (fromUrl.nome || fromUrl.video || fromUrl.foto || fromUrl.telegram) {
      callConfig = Object.assign({}, DEFAULT_CONFIG, fromUrl);
      return callConfig;
    }

    // 3. Fallback to local storage (for testing on same device)
    try {
      const localData = await loadFromIndexedDB("current_config");
      if (localData && (localData.video || localData.foto || localData.nome)) {
        callConfig = Object.assign({}, DEFAULT_CONFIG, localData);
        return callConfig;
      }
    } catch (e) {}

    try {
      const saved = localStorage.getItem("chamada_video_config");
      if (saved) {
        const parsed = JSON.parse(saved);
        callConfig = Object.assign({}, DEFAULT_CONFIG, parsed);
        return callConfig;
      }
    } catch (e) {}

    return callConfig;
  }

  // IndexedDB loader
  function loadFromIndexedDB(key) {
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open("ChamadaVideoDB", 1);
        req.onerror = () => resolve(null);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains("mediaStore")) {
            db.createObjectStore("mediaStore");
          }
        };
        req.onsuccess = (e) => {
          const db = e.target.result;
          try {
            const tx = db.transaction("mediaStore", "readonly");
            const store = tx.objectStore("mediaStore");
            const getReq = store.get(key || "current_config");
            getReq.onsuccess = () => resolve(getReq.result || null);
            getReq.onerror = () => resolve(null);
          } catch (err) {
            resolve(null);
          }
        };
      } catch (err) {
        resolve(null);
      }
    });
  }

  // Format seconds into MM:SS or HH:MM:SS
  function formatSeconds(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;

    if (hours > 0) {
      return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  // Render UI with Anti-Broken Image & Video Preload
  function renderUI() {
    const fotoSrc = callConfig.foto || DEFAULT_CONFIG.foto;
    const nomeText = callConfig.nome || "Talita ❤️";

    if (elBgBlur) {
      elBgBlur.style.backgroundImage = `url("${fotoSrc}")`;
    }

    [elAvatarImg, elActiveThumb, elEndedThumb].forEach((img) => {
      if (!img) return;
      img.onerror = function () {
        if (this.src !== DEFAULT_CONFIG.foto) {
          this.src = DEFAULT_CONFIG.foto;
        }
      };
      img.src = fotoSrc;
    });

    if (elCallerName) elCallerName.textContent = nomeText;
    if (elActiveName) elActiveName.textContent = nomeText;
    if (elEndedName) elEndedName.textContent = nomeText;

    if (elEndedTitle && callConfig.tituloAgradecimento) elEndedTitle.textContent = callConfig.tituloAgradecimento;
    if (elEndedDesc && callConfig.mensagemPosChamada) elEndedDesc.textContent = callConfig.mensagemPosChamada;

    if (elBtnTelegram && callConfig.telegram) {
      let teleUrl = callConfig.telegram;
      if (!teleUrl.startsWith("http")) teleUrl = "https://" + teleUrl;
      elBtnTelegram.href = teleUrl;
    }

    // Configure video element
    if (elCallVideo) {
      elCallVideo.loop = (callConfig.duracao !== "auto");
      elCallVideo.setAttribute("playsinline", "");
      elCallVideo.setAttribute("webkit-playsinline", "");
      elCallVideo.setAttribute("x5-playsinline", "");

      // Handle video loop and ended events
      elCallVideo.addEventListener("ended", () => {
        if (callConfig.duracao === "auto") {
          endCall();
        } else {
          elCallVideo.currentTime = 0;
          elCallVideo.play().catch(() => {});
        }
      });

      // Video error fallback
      elCallVideo.onerror = async function () {
        console.warn("Vídeo principal falhou. Tentando IndexedDB...");
        const localBlob = await loadFromIndexedDB("local_video_blob");
        if (localBlob) {
          elCallVideo.src = URL.createObjectURL(localBlob);
          elCallVideo.load();
        } else if (elCallVideo.src !== DEFAULT_CONFIG.video) {
          elCallVideo.src = DEFAULT_CONFIG.video;
          elCallVideo.load();
        }
      };

      if (callConfig.video) {
        elCallVideo.src = callConfig.video;
        elCallVideo.load();
      }
    }

    startIncomingRingtone();
  }

  // Realistic Ringtone
  function startIncomingRingtone() {
    function beep() {
      try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        if (!audioCtx) audioCtx = new AudioContext();
        if (audioCtx.state === "suspended") audioCtx.resume();

        const osc1 = audioCtx.createOscillator();
        const osc2 = audioCtx.createOscillator();
        const gain = audioCtx.createGain();

        osc1.type = "sine";
        osc2.type = "sine";
        osc1.frequency.setValueAtTime(440, audioCtx.currentTime);
        osc2.frequency.setValueAtTime(480, audioCtx.currentTime);

        gain.gain.setValueAtTime(0, audioCtx.currentTime);
        gain.gain.linearRampToValueAtTime(0.2, audioCtx.currentTime + 0.1);
        gain.gain.setValueAtTime(0.2, audioCtx.currentTime + 1.2);
        gain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 1.4);

        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(audioCtx.destination);

        osc1.start();
        osc2.start();
        osc1.stop(audioCtx.currentTime + 1.5);
        osc2.stop(audioCtx.currentTime + 1.5);
      } catch (e) {}
    }

    beep();
    ringInterval = setInterval(() => {
      if (!isCallAnswered && !isCallEnded) {
        beep();
      } else {
        clearInterval(ringInterval);
      }
    }, 2800);

    window.addEventListener("touchstart", function resumeAudio() {
      if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
      // Also pre-warm video on first touch
      if (elCallVideo && elCallVideo.paused) {
        elCallVideo.load();
      }
      window.removeEventListener("touchstart", resumeAudio);
    }, { once: true });
  }

  function stopIncomingRingtone() {
    if (ringInterval) clearInterval(ringInterval);
    if (audioCtx) {
      try { audioCtx.close(); } catch (e) {}
      audioCtx = null;
    }
  }

  function playEndTone() {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(480, ctx.currentTime);
      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.5);
    } catch (e) {}
  }

  // Activate Front Camera (PIP)
  async function startUserCamera() {
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 640 },
            height: { ideal: 480 }
          },
          audio: false
        });

        userCameraStream = stream;
        if (elSelfCameraVideo) {
          elSelfCameraVideo.srcObject = stream;
          elSelfCameraVideo.play().catch(() => {});
          if (elSelfPipPlaceholder) {
            elSelfPipPlaceholder.style.display = "none";
          }
        }
      } catch (err) {
        console.warn("Câmera frontal indisponível ou permissão negada:", err);
      }
    }
  }

  function stopUserCamera() {
    if (userCameraStream) {
      try {
        userCameraStream.getTracks().forEach((track) => track.stop());
      } catch (e) {}
      userCameraStream = null;
    }
  }

  // Answer Call
  function answerCall() {
    if (isCallAnswered || isCallEnded) return;
    isCallAnswered = true;
    stopIncomingRingtone();

    if (elScreenIncoming) elScreenIncoming.style.display = "none";
    if (elScreenActive) elScreenActive.style.display = "flex";

    // Activate Client Camera
    startUserCamera();

    // Start Model Video with Sound
    if (elCallVideo) {
      elCallVideo.muted = false;
      const playPromise = elCallVideo.play();
      if (playPromise !== undefined) {
        playPromise.then(() => {
          // Playing smoothly with audio!
        }).catch((err) => {
          console.warn("Autoplay bloqueado com som pelo navegador. Iniciando mudo e ativando no toque:", err);
          elCallVideo.muted = true;
          elCallVideo.play().catch(() => {});
          showUnmuteToast();
        });
      }
    }

    callStartTime = Date.now();
    startCallTimer();
  }

  function showUnmuteToast() {
    const hint = document.createElement("div");
    hint.textContent = "🔊 Toque na tela para ativar o áudio da modelo";
    hint.style.cssText = "position:absolute;bottom:110px;left:50%;transform:translateX(-50%);background:rgba(255,45,117,0.9);color:#fff;padding:12px 24px;border-radius:30px;font-size:14px;font-weight:700;z-index:50;cursor:pointer;border:2px solid rgba(255,255,255,0.4);box-shadow:0 8px 30px rgba(255,45,117,0.6);text-align:center;width:max-content;max-width:90%;animation:pulseToast 1.5s infinite;";
    
    hint.onclick = function () {
      if (elCallVideo) {
        elCallVideo.muted = false;
        if (elCallVideo.paused) elCallVideo.play();
      }
      hint.remove();
    };

    if (elScreenActive) elScreenActive.appendChild(hint);
    setTimeout(() => { if (hint.parentNode) hint.remove(); }, 8000);
  }

  // Timer
  function startCallTimer() {
    const isAuto = (callConfig.duracao === "auto");
    const targetSeconds = isAuto ? 999999 : parseInt(callConfig.duracao, 10) || 60;

    timerInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - callStartTime) / 1000);

      if (elActiveTimer) {
        elActiveTimer.textContent = formatSeconds(elapsed);
      }

      // Check if video is stuck and kick it
      if (elCallVideo && elCallVideo.paused && !isCallEnded) {
        elCallVideo.play().catch(() => {});
      }

      if (!isAuto && elapsed >= targetSeconds) {
        endCall();
      }
    }, 1000);
  }

  // End Call
  function endCall() {
    if (isCallEnded) return;
    isCallEnded = true;
    if (timerInterval) clearInterval(timerInterval);
    stopIncomingRingtone();
    playEndTone();
    stopUserCamera();

    if (elCallVideo) elCallVideo.pause();

    const elapsed = Math.floor((Date.now() - callStartTime) / 1000);
    if (elEndedDuration) {
      elEndedDuration.textContent = `Duração da chamada: ${formatSeconds(elapsed)}`;
    }

    if (elScreenActive) elScreenActive.style.display = "none";
    if (elScreenIncoming) elScreenIncoming.style.display = "none";
    if (elScreenEnded) elScreenEnded.style.display = "flex";

    if ("vibrate" in navigator) {
      try { navigator.vibrate([150, 100, 150]); } catch (e) {}
    }
  }

  // Slider Drag Logic
  function initSlider() {
    if (!elSliderTrack || !elSliderHandle) return;

    let isDragging = false;
    let startX = 0;
    let currentX = 0;
    let maxDrag = 0;

    function getClientX(e) {
      return e.touches ? e.touches[0].clientX : e.clientX;
    }

    function onStart(e) {
      if (isCallAnswered) return;
      isDragging = true;
      startX = getClientX(e);
      maxDrag = elSliderTrack.clientWidth - elSliderHandle.clientWidth - 8;
      elSliderHandle.style.transition = "none";

      // Unlock audio & video on touchstart gesture
      if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
      if (elCallVideo) elCallVideo.load();
    }

    function onMove(e) {
      if (!isDragging || isCallAnswered) return;
      currentX = getClientX(e) - startX;
      if (currentX < 0) currentX = 0;
      if (currentX > maxDrag) currentX = maxDrag;

      elSliderHandle.style.transform = `translateX(${currentX}px)`;

      // When dragged past 70%, trigger answer
      if (currentX >= maxDrag * 0.7) {
        isDragging = false;
        elSliderHandle.style.transform = `translateX(${maxDrag}px)`;
        answerCall();
      }
    }

    function onEnd() {
      if (!isDragging) return;
      isDragging = false;
      elSliderHandle.style.transition = "transform 0.25s ease-out";
      if (!isCallAnswered) {
        if (currentX >= maxDrag * 0.5) {
          answerCall();
        } else {
          elSliderHandle.style.transform = "translateX(0px)";
        }
      }
    }

    elSliderHandle.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);

    elSliderHandle.addEventListener("mousedown", onStart);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onEnd);
  }

  // Attach Events
  function attachEvents() {
    if (elBtnHangup) elBtnHangup.addEventListener("click", endCall);

    if (elBtnToggleMic) {
      elBtnToggleMic.addEventListener("click", function () {
        this.classList.toggle("muted");
      });
    }

    if (elBtnToggleCam) {
      elBtnToggleCam.addEventListener("click", function () {
        this.classList.toggle("muted");
        if (userCameraStream) {
          const track = userCameraStream.getVideoTracks()[0];
          if (track) track.enabled = !track.enabled;
        }
      });
    }

    // Touch anywhere on active call to unmute and ensure playback
    if (elScreenActive) {
      elScreenActive.addEventListener("click", () => {
        if (elCallVideo) {
          if (elCallVideo.muted) {
            elCallVideo.muted = false;
          }
          if (elCallVideo.paused) {
            elCallVideo.play().catch(() => {});
          }
        }
      });
    }
  }

  document.addEventListener("DOMContentLoaded", async () => {
    await resolveConfig();
    renderUI();
    initSlider();
    attachEvents();
  });
})();
