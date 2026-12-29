/* Before the page is drawn: the light or dark somebody chose, and the browser's one offer to install, kept until Install is pressed (app-frame.js). */
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.installOffer = e; });
addEventListener('appinstalled', () => { window.installOffer = null; window.installed = true; dispatchEvent(new Event('app-installed')); });
try { document.documentElement.classList.toggle('light', localStorage.getItem('bmoneyx-theme') === 'light'); } catch { /* dark */ }
