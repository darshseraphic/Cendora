(() => {
  const root = document.documentElement;
  const themeButton = document.getElementById('theme-toggle');
  const menuButton = document.getElementById('menu-toggle');
  const nav = document.getElementById('primary-nav');
  const copyButton = document.getElementById('copy-clone');
  const copyStatus = document.getElementById('copy-status');
  const cloneCommand = document.getElementById('clone-command');
  const year = document.getElementById('year');
  const previewButtons = [...document.querySelectorAll('[data-preview]')];
  const previewTrack = document.querySelector('.track-info b');
  const previewArtist = document.querySelector('.track-info span');
  const previewSource = document.querySelector('.track-info small');
  const queueRows = [...document.querySelectorAll('.preview-queue-row')];
  const themeOrder = ['system', 'light', 'dark'];
  const themeLabels = { system: 'System', light: 'Light', dark: 'Dark' };

  const repositoryUrl = window.CENDORA_CONFIG?.repositoryUrl || 'https://github.com/darshseraphic/Cendora';
  const command = window.CENDORA_CONFIG?.cloneCommand || 'git clone https://github.com/darshseraphic/Cendora.git';
  if (cloneCommand) cloneCommand.textContent = command;
  document.querySelectorAll('a[href="https://github.com/darshseraphic/Cendora"]').forEach((link) => {
    link.href = repositoryUrl;
  });

  if (year) year.textContent = String(new Date().getFullYear());

  function setTheme(theme) {
    root.dataset.theme = theme;
    try { localStorage.setItem('cendora-site-theme', theme); } catch { /* Private browsing may disable storage. */ }
    if (themeButton) {
      themeButton.title = `Theme: ${themeLabels[theme]}. Click to change.`;
      themeButton.setAttribute('aria-label', `Theme: ${themeLabels[theme]}. Change theme`);
    }
  }

  let savedTheme = 'system';
  try {
    const stored = localStorage.getItem('cendora-site-theme');
    if (themeOrder.includes(stored)) savedTheme = stored;
  } catch { /* Use the system preference when storage is unavailable. */ }
  setTheme(savedTheme);

  themeButton?.addEventListener('click', () => {
    const current = themeOrder.indexOf(root.dataset.theme || 'system');
    setTheme(themeOrder[(current + 1) % themeOrder.length]);
  });

  menuButton?.addEventListener('click', () => {
    const open = menuButton.getAttribute('aria-expanded') !== 'true';
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
    nav?.classList.toggle('is-open', open);
  });

  nav?.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => {
    nav.classList.remove('is-open');
    menuButton?.setAttribute('aria-expanded', 'false');
    menuButton?.setAttribute('aria-label', 'Open navigation');
  }));

  async function copyText(text) {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'absolute';
    area.style.left = '-9999px';
    document.body.append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    if (!copied) throw new Error('Clipboard access is unavailable.');
  }

  copyButton?.addEventListener('click', async () => {
    try {
      await copyText(command);
      copyStatus.textContent = 'Command copied. Paste it into your terminal.';
      copyButton.setAttribute('aria-label', 'Git clone command copied');
    } catch {
      copyStatus.textContent = 'Copy was unavailable. Select the command and copy it manually.';
    }
    window.setTimeout(() => {
      copyButton.setAttribute('aria-label', 'Copy git clone command');
    }, 2200);
  });

  const previewStates = {
    queue: {
      title: 'Night Drive', artist: 'Independent artist', source: 'AUDIUS',
      rows: [['01', 'Soft Focus', 'Artist name', '3:16'], ['02', 'Open Window', 'Artist name', '4:02']]
    },
    random: {
      title: 'Slow Motion', artist: 'Independent artist', source: 'AUDIUS · RANDOM',
      rows: [['01', 'Quiet Signals', 'Artist name', '2:58'], ['02', 'Sunday Light', 'Artist name', '3:41']]
    },
    sources: {
      title: 'Open Window', artist: 'Independent artist', source: 'JAMENDO',
      rows: [['01', 'Night Drive', 'Audius', '3:48'], ['02', 'Soft Focus', 'Audius', '3:16']]
    }
  };

  previewButtons.forEach((button) => button.addEventListener('click', () => {
    const state = previewStates[button.dataset.preview];
    if (!state || !previewTrack || !previewArtist || !previewSource) return;
    previewTrack.textContent = state.title;
    previewArtist.textContent = state.artist;
    previewSource.textContent = state.source;
    queueRows.forEach((row, index) => {
      const values = state.rows[index];
      if (!values) return;
      const cells = row.children;
      cells[0].textContent = values[0];
      cells[1].textContent = values[1];
      cells[2].textContent = values[2];
      cells[3].textContent = values[3];
    });
    previewButtons.forEach((candidate) => {
      const active = candidate === button;
      candidate.classList.toggle('active', active);
      candidate.setAttribute('aria-pressed', String(active));
    });
  }));

  document.querySelectorAll('.faq-list details').forEach((detail) => {
    detail.addEventListener('toggle', () => {
      if (!detail.open) return;
      document.querySelectorAll('.faq-list details').forEach((other) => {
        if (other !== detail) other.open = false;
      });
    });
  });
})();
