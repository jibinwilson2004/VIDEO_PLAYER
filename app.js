document.addEventListener('DOMContentLoaded', () => {
  // Initialize Lucide Icons
  lucide.createIcons();

  // DOM Elements
  const video = document.getElementById('video-element');
  const playerWrapper = document.getElementById('player-wrapper');
  const customControls = document.getElementById('custom-controls');
  const playPauseBtn = document.getElementById('play-pause');
  const centerPlayBtn = document.getElementById('center-play');
  const skipBackBtn = document.getElementById('skip-back');
  const skipForwardBtn = document.getElementById('skip-forward');
  const muteBtn = document.getElementById('mute-unmute');
  const volumeSlider = document.getElementById('volume-slider');
  const timelineSlider = document.getElementById('timeline-slider');
  const timelineProgress = document.getElementById('timeline-progress');
  const timelineBuffered = document.getElementById('timeline-buffered');
  const timelineTooltip = document.getElementById('timeline-tooltip');
  const timelineContainer = document.querySelector('.timeline-container');
  const currentTimeDisplay = document.getElementById('current-time');
  const totalDurationDisplay = document.getElementById('total-duration');
  const liveBadge = document.getElementById('live-badge');
  const pipBtn = document.getElementById('pip-toggle');
  const castBtn = document.getElementById('cast-toggle');
  const fullscreenBtn = document.getElementById('fullscreen-toggle');
  const bufferingSpinner = document.getElementById('buffering-spinner');

  // URL Input & Presets
  const streamUrlInput = document.getElementById('stream-url');
  const streamTypeSelect = document.getElementById('stream-type');
  const loadBtn = document.getElementById('load-btn');
  const presetButtons = document.querySelectorAll('.preset-btn');

  // Telemetry Elements
  const telFormat = document.getElementById('telemetry-format');
  const telResolution = document.getElementById('telemetry-resolution');
  const telEngine = document.getElementById('telemetry-engine');
  const telStatus = document.getElementById('telemetry-status');

  // Toast Notification
  const playerToast = document.getElementById('player-toast');
  const toastText = document.getElementById('toast-text');

  // Resume Playback Banner Elements
  const resumeBanner = document.getElementById('resume-banner');
  const resumeTimeText = document.getElementById('resume-time');
  const resumeAcceptBtn = document.getElementById('resume-accept');
  const resumeDeclineBtn = document.getElementById('resume-decline');

  // Custom Dropdowns
  const qualityTrigger = document.getElementById('quality-trigger');
  const qualityMenu = document.getElementById('quality-menu');
  const qualityWrapper = document.getElementById('quality-dropdown-wrapper');
  const activeQualityText = document.getElementById('active-quality');

  const speedTrigger = document.getElementById('speed-trigger');
  const speedMenu = document.getElementById('speed-menu');
  const speedWrapper = document.getElementById('speed-dropdown-wrapper');
  const activeSpeedText = document.getElementById('active-speed');

  // Streaming engines state
  let hlsInstance = null;
  let dashInstance = null;
  let currentUrl = '';
  let currentFormat = '';
  let isLiveStream = false;
  let mockCasting = false;

  // Keyboard and Control Bar Inactivity state
  let mouseIdleTimer = null;
  let previousVolume = 1;

  // 1. Initial State / Presets Setup
  const defaultPreset = document.querySelector('.preset-btn.active');
  if (defaultPreset) {
    streamUrlInput.value = defaultPreset.dataset.url;
    streamTypeSelect.value = defaultPreset.dataset.type;
    loadSource(defaultPreset.dataset.url, defaultPreset.dataset.type);
  }

  // Bind Preset Click Handlers
  presetButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      presetButtons.forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      streamUrlInput.value = btn.dataset.url;
      streamTypeSelect.value = btn.dataset.type;
      loadSource(btn.dataset.url, btn.dataset.type);
    });
  });

  // Bind Custom Load Click Handler
  loadBtn.addEventListener('click', () => {
    const url = streamUrlInput.value.trim();
    const type = streamTypeSelect.value;
    if (!url) {
      showToast('alert-triangle', 'Please enter a valid URL');
      return;
    }
    // Remove active state from presets if the URL does not match any
    presetButtons.forEach(btn => {
      if (btn.dataset.url === url) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });
    loadSource(url, type);
  });

  // 2. Main Stream Loader Engine
  function loadSource(url, formatType) {
    // Reset Resume Playback Banner
    hideResumeBanner();

    // Reset controls UI state
    video.pause();
    updatePlayPauseUI(false);
    isLiveStream = false;
    liveBadge.classList.add('hidden');
    timelineSlider.disabled = false;
    timelineSlider.value = 0;
    timelineProgress.style.width = '0%';
    timelineBuffered.style.width = '0%';
    currentTimeDisplay.textContent = '0:00';
    totalDurationDisplay.textContent = '0:00';

    currentUrl = url;

    // Detect format type if set to Auto-detect
    if (formatType === 'auto') {
      formatType = detectFormatFromUrl(url);
    }
    currentFormat = formatType;

    // Destroy existing players
    destroyPlayers();

    // Telemetry updates
    telFormat.textContent = formatType.toUpperCase();
    telEngine.textContent = 'Native HTML5';
    telStatus.textContent = 'Loading...';
    bufferingSpinner.classList.add('visible');

    if (formatType === 'hls') {
      initHls(url);
    } else if (formatType === 'dash') {
      initDash(url);
    } else {
      // Normal MP4/WebM Playback
      video.src = url;
      video.load();
      telResolution.textContent = 'Auto (MP4)';
      setupProgressiveQualityMenu();
    }

    // Trigger check for resume position
    checkResumePosition(url);
  }

  // URL Extension Type Detection
  function detectFormatFromUrl(url) {
    const cleanUrl = url.split('?')[0].split('#')[0];
    if (cleanUrl.endsWith('.m3u8')) return 'hls';
    if (cleanUrl.endsWith('.mpd')) return 'dash';
    return 'mp4';
  }

  function destroyPlayers() {
    if (hlsInstance) {
      hlsInstance.destroy();
      hlsInstance = null;
    }
    if (dashInstance) {
      dashInstance.reset();
      dashInstance = null;
    }
    video.removeAttribute('src');
    video.load();
  }

  // HLS.js Loader Implementation
  function initHls(url) {
    if (Hls.isSupported()) {
      hlsInstance = new Hls({
        maxMaxBufferLength: 30,
        enableWorker: true
      });
      telEngine.textContent = 'hls.js (MSE)';
      hlsInstance.loadSource(url);
      hlsInstance.attachMedia(video);

      hlsInstance.on(Hls.Events.MANIFEST_PARSED, (event, data) => {
        telStatus.textContent = 'Loaded';
        bufferingSpinner.classList.remove('visible');
        updateQualityMenuHLS();
        // Play video
        video.play().catch(() => {
          // Auto-play might be blocked by browser policies
          updatePlayPauseUI(false);
        });
      });

      hlsInstance.on(Hls.Events.LEVEL_LOADED, (event, data) => {
        // Detect if live stream
        isLiveStream = data.details.live;
        if (isLiveStream) {
          setupLiveUI();
        }
      });

      hlsInstance.on(Hls.Events.ERROR, (event, data) => {
        if (data.fatal) {
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              telStatus.textContent = 'Network Error';
              hlsInstance.startLoad();
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              telStatus.textContent = 'Media Error';
              hlsInstance.recoverMediaError();
              break;
            default:
              telStatus.textContent = 'Fatal Error';
              destroyPlayers();
              break;
          }
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      // Fallback for native HLS (e.g., Safari)
      video.src = url;
      telEngine.textContent = 'Safari Native';
      setupProgressiveQualityMenu();
    } else {
      telStatus.textContent = 'HLS Not Supported';
      showToast('alert-octagon', 'Your browser does not support HLS playback');
    }
  }

  // Dash.js Loader Implementation
  function initDash(url) {
    if (typeof dashjs !== 'undefined') {
      dashInstance = dashjs.MediaPlayer().create();
      dashInstance.initialize(video, url, true);
      telEngine.textContent = 'dash.js (MSE)';

      dashInstance.on(dashjs.MediaPlayer.events.PLAYBACK_METADATA_LOADED, () => {
        telStatus.textContent = 'Loaded';
        bufferingSpinner.classList.remove('visible');
        isLiveStream = dashInstance.isDynamic();
        if (isLiveStream) {
          setupLiveUI();
        }
        updateQualityMenuDASH();
      });

      dashInstance.on(dashjs.MediaPlayer.events.ERROR, (e) => {
        telStatus.textContent = 'DASH Error';
        console.error('DASH error:', e);
      });
    } else {
      telStatus.textContent = 'dash.js Missing';
      showToast('alert-octagon', 'Dash.js library not loaded');
    }
  }

  // 3. UI and Playback State Observers
  video.addEventListener('waiting', () => {
    bufferingSpinner.classList.add('visible');
    telStatus.textContent = 'Buffering...';
  });

  video.addEventListener('playing', () => {
    bufferingSpinner.classList.remove('visible');
    telStatus.textContent = 'Playing';
    updatePlayPauseUI(true);
  });

  video.addEventListener('pause', () => {
    updatePlayPauseUI(false);
    telStatus.textContent = 'Paused';
  });

  video.addEventListener('ended', () => {
    updatePlayPauseUI(false);
    telStatus.textContent = 'Ended';
    // Clear playback position when video ends to prevent loop prompt
    localStorage.removeItem(`play_pos_${encodeURIComponent(currentUrl)}`);
  });

  // Telemetry track dimension changes
  video.addEventListener('resize', () => {
    if (video.videoWidth > 0 && video.videoHeight > 0) {
      telResolution.textContent = `${video.videoWidth}x${video.videoHeight}`;
    }
  });

  function setupLiveUI() {
    liveBadge.classList.remove('hidden');
    timelineSlider.disabled = true;
    totalDurationDisplay.textContent = 'LIVE';
    timelineProgress.style.width = '100%';
  }

  // 4. Play / Pause Control Action
  function togglePlay() {
    if (video.paused) {
      video.play().then(() => {
        showToast('play', 'Playing');
      }).catch(err => {
        showToast('alert-triangle', 'Autoplay blocked or stream issue');
      });
    } else {
      video.pause();
      showToast('pause', 'Paused');
    }
  }

  playPauseBtn.addEventListener('click', togglePlay);
  centerPlayBtn.addEventListener('click', togglePlay);
  video.addEventListener('click', togglePlay);

  function updatePlayPauseUI(isPlaying) {
    const playPauseIcon = playPauseBtn.querySelector('i, svg');
    const centerPlayIcon = centerPlayBtn.querySelector('i, svg');

    if (isPlaying) {
      if (playPauseIcon) playPauseIcon.setAttribute('data-lucide', 'pause');
      if (centerPlayIcon) centerPlayIcon.setAttribute('data-lucide', 'pause');
      playerWrapper.classList.remove('paused');
      centerPlayBtn.style.opacity = '0';
    } else {
      if (playPauseIcon) playPauseIcon.setAttribute('data-lucide', 'play');
      if (centerPlayIcon) centerPlayIcon.setAttribute('data-lucide', 'play');
      playerWrapper.classList.add('paused');
      centerPlayBtn.style.opacity = '1';
    }
    lucide.createIcons({
      attrs: {
        'class': 'lucide-icon'
      },
      nameAttr: 'data-lucide'
    });
  }

  // 5. Volume Controls & Muting
  function toggleMute() {
    video.muted = !video.muted;
    updateVolumeUI();
    if (video.muted) {
      showToast('volume-x', 'Muted');
    } else {
      showToast('volume-2', `Volume ${Math.round(video.volume * 100)}%`);
    }
  }

  muteBtn.addEventListener('click', toggleMute);

  volumeSlider.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    video.volume = val;
    video.muted = (val === 0);
    updateVolumeUI();
  });

  function updateVolumeUI() {
    const muteIcon = muteBtn.querySelector('i, svg');
    const vol = video.volume;
    const isMuted = video.muted || vol === 0;

    volumeSlider.value = isMuted ? 0 : vol;

    if (muteIcon) {
      if (isMuted) {
        muteIcon.setAttribute('data-lucide', 'volume-x');
      } else if (vol < 0.3) {
        muteIcon.setAttribute('data-lucide', 'volume');
      } else if (vol < 0.7) {
        muteIcon.setAttribute('data-lucide', 'volume-1');
      } else {
        muteIcon.setAttribute('data-lucide', 'volume-2');
      }
    }

    lucide.createIcons();
  }

  // 6. Custom Progress Slider / Scrub Bar
  video.addEventListener('timeupdate', () => {
    if (isLiveStream) return;

    const current = video.currentTime;
    const duration = video.duration || 0;

    if (duration > 0) {
      const percent = (current / duration) * 100;
      timelineSlider.value = percent;
      timelineProgress.style.width = `${percent}%`;
      currentTimeDisplay.textContent = formatTime(current);
      totalDurationDisplay.textContent = formatTime(duration);
    }

    // Handle buffer representation
    updateBufferedProgress();

    // Cache current progress for Resume Playback feature
    savePlaybackPosition(current);
  });

  function updateBufferedProgress() {
    if (video.buffered.length > 0 && video.duration) {
      const duration = video.duration;
      const currentTime = video.currentTime;
      let bufferedEnd = 0;

      for (let i = 0; i < video.buffered.length; i++) {
        if (video.buffered.start(i) <= currentTime && video.buffered.end(i) >= currentTime) {
          bufferedEnd = video.buffered.end(i);
          break;
        }
      }
      const bufferedPercent = (bufferedEnd / duration) * 100;
      timelineBuffered.style.width = `${bufferedPercent}%`;
    }
  }

  // Scrub Bar seeking logic
  timelineSlider.addEventListener('input', (e) => {
    if (isLiveStream) return;
    const percent = parseFloat(e.target.value);
    const duration = video.duration || 0;
    if (duration > 0) {
      const seekTime = (percent / 100) * duration;
      video.currentTime = seekTime;
      timelineProgress.style.width = `${percent}%`;
      currentTimeDisplay.textContent = formatTime(seekTime);
    }
  });

  // Timeline tooltip and hover scrubbing preview
  timelineContainer.addEventListener('mousemove', (e) => {
    if (isLiveStream || !video.duration) return;
    const rect = timelineContainer.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const width = rect.width;
    let pct = mouseX / width;
    if (pct < 0) pct = 0;
    if (pct > 1) pct = 1;

    const previewTime = pct * video.duration;
    timelineTooltip.style.left = `${mouseX}px`;
    timelineTooltip.textContent = formatTime(previewTime);
  });

  // Format Seconds to MM:SS or HH:MM:SS
  function formatTime(seconds) {
    if (isNaN(seconds) || seconds === Infinity) return '0:00';
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);

    if (hrs > 0) {
      return `${hrs}:${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
    }
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  }

  // Skip buttons
  skipBackBtn.addEventListener('click', () => {
    if (isLiveStream) return;
    video.currentTime = Math.max(0, video.currentTime - 10);
    showToast('rotate-ccw', '-10s');
  });

  skipForwardBtn.addEventListener('click', () => {
    if (isLiveStream) return;
    video.currentTime = Math.min(video.duration || 0, video.currentTime + 10);
    showToast('rotate-cw', '+10s');
  });

  // 7. Dynamic Dropdowns Logic (Quality / Playback speed)
  // Dropdown general click handlers to prevent close on trigger click, close on click outside
  document.addEventListener('click', (e) => {
    if (!qualityWrapper.contains(e.target)) {
      qualityWrapper.classList.remove('active');
    }
    if (!speedWrapper.contains(e.target)) {
      speedWrapper.classList.remove('active');
    }
  });

  qualityTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    speedWrapper.classList.remove('active');
    qualityWrapper.classList.toggle('active');
  });

  speedTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    qualityWrapper.classList.remove('active');
    speedWrapper.classList.toggle('active');
  });

  // Speed Items Click Binder
  const speedItems = speedMenu.querySelectorAll('.dropdown-item');
  speedItems.forEach(item => {
    item.addEventListener('click', () => {
      const speed = parseFloat(item.dataset.speed);
      video.playbackRate = speed;
      activeSpeedText.textContent = speed === 1.0 ? '1x' : `${speed}x`;
      speedItems.forEach(i => i.classList.remove('active'));
      item.classList.add('active');
      speedWrapper.classList.remove('active');
      showToast('gauge', `Speed ${speed}x`);
    });
  });

  // 8. Adaptive Bitrate (ABR) Track Selector
  // HLS Dynamic quality list population
  function updateQualityMenuHLS() {
    qualityMenu.innerHTML = '';
    if (!hlsInstance) return;

    const levels = hlsInstance.levels;
    if (levels.length === 0) {
      setupProgressiveQualityMenu();
      return;
    }

    // Auto Quality Button
    const autoBtn = document.createElement('button');
    autoBtn.className = 'dropdown-item active';
    autoBtn.textContent = 'Auto';
    autoBtn.dataset.level = '-1';
    autoBtn.addEventListener('click', () => {
      hlsInstance.currentLevel = -1;
      activeQualityText.textContent = 'Auto';
      setSelectedQualityUI(autoBtn);
      showToast('sliders', 'Quality: Auto');
    });
    qualityMenu.appendChild(autoBtn);

    // Levels list (highest resolution first)
    const reversedLevels = [...levels].map((level, index) => ({ level, index })).reverse();
    reversedLevels.forEach(({ level, index }) => {
      const btn = document.createElement('button');
      btn.className = 'dropdown-item';
      const label = level.height ? `${level.height}p` : `${Math.round(level.bitrate / 1000)}kbps`;
      btn.textContent = label;
      btn.dataset.level = index;
      btn.addEventListener('click', () => {
        hlsInstance.currentLevel = index;
        activeQualityText.textContent = label;
        setSelectedQualityUI(btn);
        showToast('sliders', `Quality: ${label}`);
      });
      qualityMenu.appendChild(btn);
    });
  }

  // DASH Dynamic quality list population
  function updateQualityMenuDASH() {
    qualityMenu.innerHTML = '';
    if (!dashInstance) return;

    const bitrates = dashInstance.getBitrateInfoListFor('video');
    if (bitrates.length === 0) {
      setupProgressiveQualityMenu();
      return;
    }

    // Auto Quality Button
    const autoBtn = document.createElement('button');
    autoBtn.className = 'dropdown-item active';
    autoBtn.textContent = 'Auto';
    autoBtn.dataset.index = '-1';
    autoBtn.addEventListener('click', () => {
      dashInstance.updateSettings({
        'streaming': { 'abr': { 'autoSwitchBitrate': { 'video': true } } }
      });
      activeQualityText.textContent = 'Auto';
      setSelectedQualityUI(autoBtn);
      showToast('sliders', 'Quality: Auto');
    });
    qualityMenu.appendChild(autoBtn);

    // Populate levels
    bitrates.forEach((bitrate, index) => {
      const btn = document.createElement('button');
      btn.className = 'dropdown-item';
      const label = bitrate.height ? `${bitrate.height}p` : `${Math.round(bitrate.bitrate / 1000)}kbps`;
      btn.textContent = label;
      btn.dataset.index = index;
      btn.addEventListener('click', () => {
        dashInstance.updateSettings({
          'streaming': { 'abr': { 'autoSwitchBitrate': { 'video': false } } }
        });
        dashInstance.setQualityFor('video', index);
        activeQualityText.textContent = label;
        setSelectedQualityUI(btn);
        showToast('sliders', `Quality: ${label}`);
      });
      qualityMenu.appendChild(btn);
    });
  }

  // Static/Progressive Fallback quality menu
  function setupProgressiveQualityMenu() {
    qualityMenu.innerHTML = '';
    const btn = document.createElement('button');
    btn.className = 'dropdown-item active';
    btn.textContent = 'Source';
    btn.addEventListener('click', () => {
      activeQualityText.textContent = 'Source';
      showToast('sliders', 'Quality: Source (Fixed)');
    });
    qualityMenu.appendChild(btn);
    activeQualityText.textContent = 'Source';
  }

  function setSelectedQualityUI(activeBtn) {
    const items = qualityMenu.querySelectorAll('.dropdown-item');
    items.forEach(i => i.classList.remove('active'));
    activeBtn.classList.add('active');
    qualityWrapper.classList.remove('active');
  }

  // 9. Fullscreen Toggle (Standard cross-browser bindings on playerWrapper container)
  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      playerWrapper.requestFullscreen().then(() => {
        const icon = fullscreenBtn.querySelector('i, svg');
        if (icon) icon.setAttribute('data-lucide', 'minimize');
        lucide.createIcons();
        showToast('minimize', 'Fullscreen Enter');
      }).catch(err => {
        showToast('alert-circle', 'Fullscreen Failed');
      });
    } else {
      document.exitFullscreen().then(() => {
        const icon = fullscreenBtn.querySelector('i, svg');
        if (icon) icon.setAttribute('data-lucide', 'maximize');
        lucide.createIcons();
        showToast('maximize', 'Fullscreen Exit');
      });
    }
  }

  fullscreenBtn.addEventListener('click', toggleFullscreen);

  // Monitor fullscreen change events
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) {
      const icon = fullscreenBtn.querySelector('i, svg');
      if (icon) icon.setAttribute('data-lucide', 'maximize');
      lucide.createIcons();
    }
  });

  // 10. Picture-in-Picture Mode (PiP)
  async function togglePiP() {
    try {
      if (video !== document.pictureInPictureElement) {
        if (document.pictureInPictureEnabled) {
          await video.requestPictureInPicture();
          showToast('picture-in-picture', 'Entered Picture-in-Picture');
        } else {
          showToast('alert-triangle', 'PiP not supported on this browser');
        }
      } else {
        await document.exitPictureInPicture();
        showToast('picture-in-picture', 'Exited Picture-in-Picture');
      }
    } catch (error) {
      console.error('PiP Error:', error);
      showToast('alert-circle', 'Picture-in-Picture failed');
    }
  }

  pipBtn.addEventListener('click', togglePiP);

  // 11. AirPlay and Chromecast mock implementation
  castBtn.addEventListener('click', () => {
    const icon = castBtn.querySelector('i, svg');
    if (mockCasting) {
      mockCasting = false;
      castBtn.classList.remove('active');
      if (icon) icon.setAttribute('data-lucide', 'tv');
      lucide.createIcons();
      showToast('tv', 'Cast Disconnected');
    } else {
      // Simulate connecting sequence
      showToast('tv', 'Connecting to TV...');
      if (icon) icon.setAttribute('data-lucide', 'loader');
      lucide.createIcons();

      setTimeout(() => {
         mockCasting = true;
         castBtn.classList.add('active');
         const activeIcon = castBtn.querySelector('i, svg');
         if (activeIcon) activeIcon.setAttribute('data-lucide', 'monitor-play');
         lucide.createIcons();
         showToast('monitor-play', 'Casting to Living Room TV');
      }, 1500);
    }
  });

  // 12. Save & Resume Playback Progress
  function savePlaybackPosition(time) {
    if (!currentUrl || isLiveStream) return;
    // Don't save near the start or the absolute end
    if (time > 3 && (video.duration && time < video.duration - 10)) {
      const key = `play_pos_${encodeURIComponent(currentUrl)}`;
      localStorage.setItem(key, time.toString());
    }
  }

  function checkResumePosition(url) {
    if (isLiveStream) return;
    const key = `play_pos_${encodeURIComponent(url)}`;
    const savedVal = localStorage.getItem(key);

    if (savedVal) {
      const parsedTime = parseFloat(savedVal);
      if (parsedTime > 3) {
        resumeTimeText.textContent = formatTime(parsedTime);
        // Bind single use action events
        resumeAcceptBtn.onclick = () => {
          video.currentTime = parsedTime;
          video.play().catch(() => {});
          hideResumeBanner();
          showToast('history', 'Playback resumed');
        };
        resumeDeclineBtn.onclick = () => {
          localStorage.removeItem(key);
          hideResumeBanner();
        };
        showResumeBanner();
      }
    }
  }

  function showResumeBanner() {
    resumeBanner.classList.add('visible');
    // Hide resume banner after 10s of display
    setTimeout(hideResumeBanner, 10000);
  }

  function hideResumeBanner() {
    resumeBanner.classList.remove('visible');
  }

  // 13. UI Auto-Hide on mouse inactivity
  playerWrapper.addEventListener('mousemove', resetMouseIdleTimer);
  playerWrapper.addEventListener('click', resetMouseIdleTimer);

  function resetMouseIdleTimer() {
    playerWrapper.classList.remove('inactive-mouse');
    clearTimeout(mouseIdleTimer);

    if (!video.paused) {
      mouseIdleTimer = setTimeout(() => {
        playerWrapper.classList.add('inactive-mouse');
        // Close dropdowns when controls hide
        qualityWrapper.classList.remove('active');
        speedWrapper.classList.remove('active');
      }, 3000);
    }
  }

  // 14. Action Toast Notifications helper
  let toastTimer = null;
  function showToast(iconName, text) {
    const toastIcon = document.getElementById('toast-icon');
    if (toastIcon) {
      toastIcon.setAttribute('data-lucide', iconName);
    }
    toastText.textContent = text;
    lucide.createIcons();

    playerToast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      playerToast.classList.remove('visible');
    }, 2000);
  }

  // 15. Keyboard Accessibility Shortcuts Handler
  window.addEventListener('keydown', (e) => {
    // If typing in input, ignore keyboard shortcuts
    if (document.activeElement.tagName === 'INPUT' && document.activeElement.type === 'text') {
      return;
    }

    const key = e.key.toLowerCase();

    // Prevent arrow keys and space from scrolling the page
    if ([' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(e.key.toLowerCase())) {
      e.preventDefault();
    }

    switch (key) {
      case ' ':
      case 'k':
        togglePlay();
        break;
      case 'm':
        toggleMute();
        break;
      case 'f':
        toggleFullscreen();
        break;
      case 'p':
        togglePiP();
        break;
      case 'arrowleft':
        if (!isLiveStream) {
          video.currentTime = Math.max(0, video.currentTime - 10);
          showToast('rotate-ccw', '-10s');
        }
        break;
      case 'arrowright':
        if (!isLiveStream) {
          video.currentTime = Math.min(video.duration || 0, video.currentTime + 10);
          showToast('rotate-cw', '+10s');
        }
        break;
      case 'arrowup':
        video.volume = Math.min(1, video.volume + 0.1);
        video.muted = false;
        updateVolumeUI();
        showToast('volume-2', `Volume ${Math.round(video.volume * 100)}%`);
        break;
      case 'arrowdown':
        video.volume = Math.max(0, video.volume - 0.1);
        updateVolumeUI();
        showToast('volume-1', `Volume ${Math.round(video.volume * 100)}%`);
        break;
      default:
        break;
    }
  });
});
