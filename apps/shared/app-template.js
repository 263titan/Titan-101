// ─────────────────────────────────────────────────────────────────────────────
// Titan App — Shared HTML Template
// Generates the branded window content for each Titan desktop application.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @param {object} opts
 * @param {string} opts.name       - e.g. "Titan Design"
 * @param {string} opts.icon       - emoji icon
 * @param {string} opts.tagline    - short description
 * @param {string} opts.version    - semver string
 * @param {string} opts.phase      - e.g. "Phase 5"
 * @param {string} opts.accentHex  - CSS hex color for accents
 * @param {string} opts.features   - newline-separated feature list
 */
function buildAppHtml({ name, icon, tagline, version, phase, accentHex, features }) {
  const featureLines = (features || '').split('\n').filter(Boolean);
  const featureHtml = featureLines.map(f =>
    `<li><span class="feat-dot" style="background:${accentHex}"></span>${f}</li>`
  ).join('\n            ');

  return /*html*/ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy"
        content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;" />
  <title>${name}</title>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    body {
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      background: #070d0f;
      color: #e0e6e8;
      min-height: 100vh;
      overflow: hidden;
      user-select: none;
    }
    .aurora {
      position: fixed; inset: 0; z-index: 0; pointer-events: none;
      background:
        radial-gradient(ellipse 800px 600px at 20% 20%, ${accentHex}15 0%, transparent 70%),
        radial-gradient(ellipse 600px 400px at 80% 80%, ${accentHex}10 0%, transparent 70%);
      animation: drift 20s ease-in-out infinite alternate;
    }
    @keyframes drift {
      0%   { opacity: 0.5; transform: translate(0, 0); }
      50%  { opacity: 0.8; transform: translate(-20px, 10px); }
      100% { opacity: 0.5; transform: translate(10px, -10px); }
    }
    .grid-bg {
      position: fixed; inset: 0; z-index: 0; pointer-events: none;
      background-image:
        linear-gradient(${accentHex}08 1px, transparent 1px),
        linear-gradient(90deg, ${accentHex}08 1px, transparent 1px);
      background-size: 40px 40px;
    }
    .content {
      position: relative; z-index: 1;
      display: flex; flex-direction: column;
      align-items: center; justify-content: center;
      min-height: 100vh; padding: 40px;
    }
    .icon-ring {
      width: 100px; height: 100px;
      border-radius: 24px;
      background: linear-gradient(135deg, ${accentHex}20, ${accentHex}08);
      border: 1px solid ${accentHex}40;
      display: flex; align-items: center; justify-content: center;
      font-size: 48px;
      margin-bottom: 24px;
      animation: pulse-ring 3s ease-in-out infinite;
      box-shadow: 0 0 40px ${accentHex}15;
    }
    @keyframes pulse-ring {
      0%, 100% { box-shadow: 0 0 40px ${accentHex}15; }
      50%      { box-shadow: 0 0 60px ${accentHex}25; }
    }
    h1 {
      font-size: 28px; font-weight: 700;
      background: linear-gradient(135deg, #e0e6e8, ${accentHex});
      -webkit-background-clip: text; -webkit-text-fill-color: transparent;
      margin-bottom: 8px;
    }
    .tagline {
      font-size: 14px; color: #8b9da5;
      margin-bottom: 32px; letter-spacing: 0.3px;
    }
    .status-bar {
      display: flex; gap: 24px; align-items: center;
      padding: 12px 24px; border-radius: 12px;
      background: #0d1518; border: 1px solid #1a262b;
      margin-bottom: 32px;
    }
    .status-item {
      display: flex; align-items: center; gap: 6px;
      font-size: 12px; color: #8b9da5;
    }
    .status-dot {
      width: 6px; height: 6px; border-radius: 50%;
      background: ${accentHex};
      animation: blink 2s ease-in-out infinite;
    }
    @keyframes blink {
      0%, 100% { opacity: 1; }
      50%      { opacity: 0.3; }
    }
    .features {
      list-style: none; padding: 0;
      display: grid; grid-template-columns: repeat(2, 1fr);
      gap: 10px 32px; max-width: 560px;
    }
    .features li {
      display: flex; align-items: center; gap: 8px;
      font-size: 13px; color: #8b9da5;
    }
    .feat-dot {
      width: 5px; height: 5px; border-radius: 50%; flex-shrink: 0;
    }
    .version-badge {
      margin-top: 32px; padding: 6px 16px;
      border-radius: 20px; font-size: 11px;
      background: ${accentHex}12; border: 1px solid ${accentHex}30;
      color: ${accentHex}; letter-spacing: 0.5px;
    }
    /* Drag region for frameless window */
    .drag-bar {
      position: fixed; top: 0; left: 0; right: 0; height: 32px;
      -webkit-app-region: drag; z-index: 10;
    }
  </style>
</head>
<body>
  <div class="drag-bar"></div>
  <div class="aurora"></div>
  <div class="grid-bg"></div>
  <div class="content">
    <div class="icon-ring">${icon}</div>
    <h1>${name}</h1>
    <p class="tagline">${tagline}</p>
    <div class="status-bar">
      <div class="status-item"><span class="status-dot"></span> Active</div>
      <div class="status-item">${phase}</div>
      <div class="status-item">${version}</div>
    </div>
    ${featureHtml ? `<ul class="features">
            ${featureHtml}
          </ul>` : ''}
    <div class="version-badge">${name} ${version}</div>
  </div>
</body>
</html>`;
}

module.exports = { buildAppHtml };
