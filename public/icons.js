/**
 * Minimalist, cute, soft-rounded line-art SVG icon set
 * Designed to harmonize with the dark luxury obsidian + dusty rose aesthetic.
 */
(function (global) {
  'use strict';

  const PATHS = {
    heart: '<path d="M12 20.2c-.3 0-.6-.1-.8-.3C6.1 15.6 3 12.6 3 8.8 3 6.1 5.1 4 7.7 4c1.6 0 3.1.8 4.3 2.1C13.2 4.8 14.7 4 16.3 4 18.9 4 21 6.1 21 8.8c0 3.8-3.1 6.8-8.2 11.1-.2.2-.5.3-.8.3z"/>',
    heartFill: '<path fill="currentColor" stroke="none" d="M12 20.2c-.3 0-.6-.1-.8-.3C6.1 15.6 3 12.6 3 8.8 3 6.1 5.1 4 7.7 4c1.6 0 3.1.8 4.3 2.1C13.2 4.8 14.7 4 16.3 4 18.9 4 21 6.1 21 8.8c0 3.8-3.1 6.8-8.2 11.1-.2.2-.5.3-.8.3z"/>',
    pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>',
    map: '<path d="M3.5 6.2 9 4l6 2.2 5.5-2.2v13.8L15 20l-6-2.2-5.5 2.2V6.2z"/><path d="M9 4v13.8M15 6.2V20"/>',
    journal: '<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v18H7.5A2.5 2.5 0 0 0 5 22V4.5z"/><path d="M5 19.5A2.5 2.5 0 0 1 7.5 17H19"/><path d="M9.5 7.5h5M9.5 11h3.5"/>',
    camera: '<rect x="3" y="6.5" width="18" height="13" rx="3.2"/><path d="M8.5 6.5 10 4.2h4l1.5 2.3"/><circle cx="12" cy="13" r="3"/>',
    sparkle: '<path d="M12 3.5c.6 4.4 2.1 5.9 6.5 6.5-4.4.6-5.9 2.1-6.5 6.5-.6-4.4-2.1-5.9-6.5-6.5 4.4-.6 5.9-2.1 6.5-6.5z"/><path d="M18.5 16c.2 1.3.7 1.8 2 2-1.3.2-1.8.7-2 2-.2-1.3-.7-1.8-2-2 1.3-.2 1.8-.7 2-2z"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 9.8h17M8 3.2v3M16 3.2v3"/>',
    snow: '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9"/><circle cx="12" cy="12" r="2.2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M18 6l-1.4 1.4M7.4 16.6 6 18"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.6 15.6 4.4 4.4"/>',
    sync: '<path d="M19.5 11a7.5 7.5 0 0 0-13.2-4.8"/><path d="M5.5 3.5v3.2h3.2"/><path d="M4.5 13a7.5 7.5 0 0 0 13.2 4.8"/><path d="M18.5 20.5v-3.2h-3.2"/>',
    edit: '<path d="M15.8 4.2a2.2 2.2 0 0 1 3.1 3.1L8.5 17.7 4.2 19l1.3-4.3L15.8 4.2z"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.8c0-.7.6-1.3 1.3-1.3h2.4c.7 0 1.3.6 1.3 1.3V7"/><path d="M6.8 7l.9 12.2c.1 1 .9 1.8 1.9 1.8h4.8c1 0 1.8-.8 1.9-1.8L17.2 7"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.8 12h16.4M12 3.5c2.6 2.4 3.8 5.3 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.3-3.8-8.5s1.2-6.1 3.8-8.5z"/>',
    compass: '<circle cx="12" cy="12" r="8.5"/><polygon points="15.4 8.6 13.4 13.4 8.6 15.4 10.6 10.6 15.4 8.6"/>',
    plane: '<path d="M20.2 4.3 3.8 10.7l6.4 2.3 2.3 6.4 7.7-15.1z"/><path d="m10.2 13 4.5-4.5"/>',
    food: '<path d="M4 11.5h16a7 7 0 0 1-14 0z"/><path d="M8 18.5h8M9 7.5c0-1.1.7-1.6.7-2.5M12 7.5c0-1.1.7-1.6.7-2.5M15 7.5c0-1.1.7-1.6.7-2.5"/>',
    flower: '<circle cx="12" cy="12" r="2.2"/><path d="M12 9.8c-1.8-2.8 1.8-5.3 0-5.3s-1.8 2.5 0 5.3z"/><path d="M12 14.2c-1.8 2.8 1.8 5.3 0 5.3s-1.8-2.5 0-5.3z"/><path d="M9.8 12c-2.8-1.8-5.3 1.8-5.3 0s2.5-1.8 5.3 0z"/><path d="M14.2 12c2.8-1.8 5.3 1.8 5.3 0s-2.5-1.8-5.3 0z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M18 6l-1.4 1.4M7.4 16.6 6 18"/>',
    moon: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>',
    cup: '<path d="M4.5 9h11.5v5.5a4.5 4.5 0 0 1-4.5 4.5H9a4.5 4.5 0 0 1-4.5-4.5V9z"/><path d="M16 10.5h2a2.2 2.2 0 0 1 0 4.4h-2"/>',
    gift: '<rect x="4" y="9.5" width="16" height="10.5" rx="2"/><path d="M12 9.5V20M4 13h16M12 9.5c-1.2-3-5-3-5-.5 0 1.4 2.2 1.2 5 .5zm0 0c1.2-3 5-3 5-.5 0 1.4-2.2 1.2-5 .5z"/>',
    ticket: '<path d="M4 8.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1.8a1.7 1.7 0 0 0 0 3.4v1.8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1.8a1.7 1.7 0 0 0 0-3.4V8.5z"/><path d="M10 6.5v11"/>',
    clock: '<circle cx="12" cy="12" r="8.2"/><path d="M12 7.5V12l3 2"/>',
    tag: '<path d="M4.5 11.2V5.8A1.3 1.3 0 0 1 5.8 4.5h5.4l8 8a1.8 1.8 0 0 1 0 2.5l-4.2 4.2a1.8 1.8 0 0 1-2.5 0l-8-8z"/><circle cx="8.5" cy="8.5" r="1.1"/>',
    download: '<path d="M12 4v11m0 0-4-4m4 4 4-4"/><path d="M4.5 17.5v1a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-1"/>',
    upload: '<path d="M12 15V4m0 0-4 4m4-4 4 4"/><path d="M4.5 17.5v1a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-1"/>',
    file: '<path d="M6.5 3.5h7.5L18.5 8v12.5h-12V3.5z"/><path d="M14 3.5V8h4.5"/>',
    cloud: '<path d="M7.5 18.5h9.5a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.1 9.2 3.8 3.8 0 0 0 7.5 18.5z"/>',
    sort: '<path d="M8 6v12m0 0-3-3m3 3 3-3"/><path d="M16 18V6m0 0-3 3m3-3 3 3"/>',
  };

  function icon(name, extraClass = '') {
    const inner = PATHS[name] || PATHS.sparkle;
    const cls = extraClass ? `ui-icon ${extraClass}` : 'ui-icon';
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  }

  function hydrateStaticIcons() {
    document.querySelectorAll('[data-icon]').forEach((el) => {
      const name = el.getAttribute('data-icon');
      const size = el.getAttribute('data-icon-size') || '';
      el.innerHTML = icon(name, size ? `ui-icon-${size}` : '');
    });
  }

  global.UIIcons = {
    icon,
    hydrateStaticIcons,
  };
})(window);
