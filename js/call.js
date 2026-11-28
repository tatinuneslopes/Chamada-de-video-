// ========================================================
// CHAMADA DE VÍDEO - CLIENT ENGINE
// Handles incoming call, slider answer, 60s video timer and Telegram redirect
// ========================================================

(function () {
  "use strict";

  // Default Fallback Config
  const DEFAULT_CONFIG = {
    nome: "Júlia ❤️",
    foto: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80",
    video: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
    telegram: "https://t.me/",
    duracao: 60, // 60 seconds (1 minute)
    tituloAgradecimento: "Gostou da chamada exclusiva?",
    mensagemPosChamada: "Minha chamada foi finalizada, mas eu estou te esperando agora no Telegram para continuarmos conversando no privado!"
  };

  // Parse Parameters from URL
  function loadCallConfig() {
    const params = new URLSearchParams(window.location.search);

    // 1. Check if encoded Base64 config is present (?data=...)
    if (params.has("data")) {
      try {
        const decoded = decodeURIComponent(escape(atob(params.get("data"))));
        const parsed = JSON.parse(decoded);
        return Object.assign({}, DEFAULT_CONFIG, parsed);
      } catch (e) {
        console.warn("Erro ao decodificar parâmetro data:", e);
      }
    }

    // 2. Check direct individual query parameters
    let custom = {};
    if (params.has("nome")) custom.nome = params.get("nome");
    if (params.has("foto")) custom.foto = params.get("foto");
    if (params.has("video")) custom.video = params.get("video");
    if (params.has("telegram")) custom.telegram = params.get("telegram");
    if (params.has("tempo")) custom.duracao = parseInt(params.get("tempo"), 10) || 60;

    // 3. Check localStorage for last saved local admin config
    try {
      const localSaved = localStorage.getItem("chamada_video_config");
      if (localSaved) {
        const parsedLocal = JSON.parse(localSaved);
        return Object.assign({}, DEFAULT_CONFIG, parsedLocal, custom);
      }
    } catch (e) {}

    return Object.assign({}, DEFAULT_CONFIG, custom);
  }

  const callConfig = loadCallConfig();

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

  const elEndedThumb = document.getElementById("endedThumb");
  const elEndedName = document.getElementById("endedName");
  const elEndedDuration = document.getElementById("endedDuration");
  const elEndedTitle = document.getElementById("endedTitle");
  const elEndedDesc = document.getElementById("endedDesc");
  const elBtnTelegram = document.getElementById("btnTelegram");

  // Slider Elements
  const elSliderTrack = document.getElementById("sliderTrack");
  const elSliderHandle = document.getElementById("sliderHandle");
  const elBtnAcceptDirect = document.getElementById("btnAcceptDirect");
  const elBtnDeclineDirect = document.getElementById("btnDeclineDirect");
  const elBtnHangup = document.getElementById("btnHangup");
  const elBtnToggleMic = document.getElementById("btnToggleMic");
  const elBtnToggleCam = document.getElementById("btnToggleCam");

  let isCallAnswered = false;
  let isCallEnded = false;
  let callStartTime = 0;
  let timerInterval = null;
  let audioCtx = null;
  let ringInterval = null;

  // Initialize UI with Config
  function initUI() {
    // Model Photos
    if (elBgBlur) elBgBlur.style.backgroundImage = `url("${callConfig.foto}")`;
    if (elAvatarImg) elAvatarImg.src = callConfig.foto;
    if (elActiveThumb) elActiveThumb.src = callConfig.foto;
    if (elEndedThumb) elEndedThumb.src = callConfig.foto;

    // Names
    if (elCallerName) elCallerName.textContent = callConfig.nome;
    if (elActiveName) elActiveName.textContent = callConfig.nome;
    if (elEndedName) elEndedName.textContent = callConfig.nome;

    // Text & Telegram CTA
    if (elEndedTitle && callConfig.tituloAgradecimento) elEndedTitle.textContent = callConfig.tituloAgradecimento;
    if (elEndedDesc && callConfig.mensagemPosChamada) elEndedDesc.textContent = callConfig.mensagemPosChamada;
    if (elBtnTelegram && callConfig.telegram) {
      elBtnTelegram.href = callConfig.telegram;
    }

    // Video Source
    if (elCallVideo && callConfig.video) {
      elCallVideo.src = callConfig.video;
      elCallVideo.load();
    }

    startIncomingRingtone();
  }

  // ========================================================
  // REALISTIC RINGTONE VIA WEB AUDIO API (Zero external assets needed)
  // ========================================================
  function startIncomingRingtone() {
    function playBeepTone() {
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
        osc1.frequency.setValueAtTime(440, audioCtx.currentTime); // 440Hz
        osc2.frequency.setValueAtTime(480, audioCtx.currentTime); // 480Hz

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

    // Play every 2.8s
    playBeepTone();
    ringInterval = setInterval(() => {
      if (!isCallAnswered && !isCallEnded) {
        playBeepTone();
      } else {
        clearInterval(ringInterval);
      }
    }, 2800);

    // Resume Audio on first touch/click
    window.addEventListener("touchstart", function resumeAudio() {
      if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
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

  // Play End Tone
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

  // ========================================================
  // ANSWER CALL LOGIC
  // ========================================================
  function answerCall() {
    if (isCallAnswered || isCallEnded) return;
    isCallAnswered = true;
    stopIncomingRingtone();

    // Transition Screens
    if (elScreenIncoming) elScreenIncoming.style.display = "none";
    if (elScreenActive) {
      elScreenActive.style.display = "flex";
    }

    // Start Video
    if (elCallVideo) {
      elCallVideo.muted = false;
      const playPromise = elCallVideo.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {
          // Fallback if browser requires user interaction for sound
          elCallVideo.muted = true;
          elCallVideo.play();
          showVideoTapUnmuteHint();
        });
      }
    }

    // Attempt Front Camera PIP (Picture-In-Picture)
    initSelfCamera();

    // Start 60s Call Timer
    callStartTime = Date.now();
    startCallTimer();
  }

  function showVideoTapUnmuteHint() {
    const hint = document.createElement("div");
    hint.textContent = "🔊 Toque na tela para ativar o áudio";
    hint.style.cssText = "position:absolute;bottom:100px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.75);color:#fff;padding:8px 16px;border-radius:20px;font-size:13px;z-index:40;cursor:pointer;";
    hint.onclick = function() {
      if (elCallVideo) elCallVideo.muted = false;
      hint.remove();
    };
    if (elScreenActive) elScreenActive.appendChild(hint);
    setTimeout(() => { if (hint.parentNode) hint.remove(); }, 5000);
  }

  // Timer logic
  function startCallTimer() {
    const targetSeconds = callConfig.duracao || 60;

    timerInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - callStartTime) / 1000);
      const mins = String(Math.floor(elapsed / 60)).padStart(2, "0");
      const secs = String(elapsed % 60).padStart(2, "0");

      if (elActiveTimer) elActiveTimer.textContent = `${mins}:${secs}`;

      // Check if time reached cutoff limit (60s default)
      if (elapsed >= targetSeconds) {
        endCall();
      }
    }, 1000);
  }

  // ========================================================
  // END CALL LOGIC
  // ========================================================
  function endCall() {
    if (isCallEnded) return;
    isCallEnded = true;
    if (timerInterval) clearInterval(timerInterval);
    stopIncomingRingtone();
    playEndTone();

    // Stop and pause video
    if (elCallVideo) {
      elCallVideo.pause();
    }

    // Calculate final duration string
    const elapsed = Math.min(
      Math.floor((Date.now() - callStartTime) / 1000),
      callConfig.duracao || 60
    );
    const mins = String(Math.floor(elapsed / 60)).padStart(2, "0");
    const secs = String(elapsed % 60).padStart(2, "0");
    if (elEndedDuration) {
      elEndedDuration.textContent = `Duração da chamada: ${mins}:${secs}`;
    }

    // Switch to Ended Screen with smooth fade
    if (elScreenActive) elScreenActive.style.display = "none";
    if (elScreenIncoming) elScreenIncoming.style.display = "none";
    if (elScreenEnded) {
      elScreenEnded.style.display = "flex";
    }

    // Vibrate device if supported
    if ("vibrate" in navigator) {
      try { navigator.vibrate([150, 100, 150]); } catch (e) {}
    }
  }

  // ========================================================
  // PIP SELF CAMERA SIMULATION / WEBCAM
  // ========================================================
  function initSelfCamera() {
    const videoSelf = document.getElementById("selfCameraVideo");
    if (!videoSelf) return;

    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false })
        .then(stream => {
          videoSelf.srcObject = stream;
          videoSelf.play();
          const placeholder = document.querySelector(".self-pip-placeholder");
          if (placeholder) placeholder.style.display = "none";
        })
        .catch(() => {
          // Camera permission denied or unsupported; keep realistic simulated PIP placeholder
        });
    }
  }

  // ========================================================
  // SLIDER INTERACTION (SWIPE TO ANSWER)
  // ========================================================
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
    }

    function onMove(e) {
      if (!isDragging || isCallAnswered) return;
      currentX = getClientX(e) - startX;
      if (currentX < 0) currentX = 0;
      if (currentX > maxDrag) currentX = maxDrag;

      elSliderHandle.style.transform = `translateX(${currentX}px)`;

      // If dragged 80% of track, answer call!
      if (currentX >= maxDrag * 0.8) {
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
        elSliderHandle.style.transform = "translateX(0px)";
      }
    }

    // Touch Events
    elSliderHandle.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);

    // Mouse Events
    elSliderHandle.addEventListener("mousedown", onStart);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onEnd);
  }

  // Event Listeners
  function attachEvents() {
    // Direct Accept / Decline Buttons
    if (elBtnAcceptDirect) elBtnAcceptDirect.addEventListener("click", answerCall);
    if (elBtnDeclineDirect) elBtnDeclineDirect.addEventListener("click", endCall);

    // Active Call Bottom Bar
    if (elBtnHangup) elBtnHangup.addEventListener("click", endCall);

    if (elBtnToggleMic) {
      elBtnToggleMic.addEventListener("click", function () {
        this.classList.toggle("muted");
      });
    }

    if (elBtnToggleCam) {
      elBtnToggleCam.addEventListener("click", function () {
        this.classList.toggle("muted");
      });
    }

    // Secret Admin Access via Triple Tap on Avatar or Top Area
    let tapCount = 0;
    let lastTap = 0;
    const triggerEl = document.querySelector(".incoming-top");
    if (triggerEl) {
      triggerEl.addEventListener("click", () => {
        const now = Date.now();
        if (now - lastTap < 400) {
          tapCount++;
          if (tapCount >= 3) {
            window.location.href = "admin.html";
          }
        } else {
          tapCount = 1;
        }
        lastTap = now;
      });
    }
  }

  // Start on DOM ready
  document.addEventListener("DOMContentLoaded", () => {
    initUI();
    initSlider();
    attachEvents();
  });
})();
