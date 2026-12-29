// Programa de escritorio: sirve la app compilada (dist) por un protocolo propio "app://",
// con las cabeceras COOP/COEP que FFmpeg necesita para usar varios hilos.
const { app, BrowserWindow, protocol, shell, Menu } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const ORIGIN = 'app://studio';
const DIST = path.join(__dirname, '..', 'dist');
// En el .exe portable, esta variable es la carpeta donde está el .exe.
const EXE_DIR = process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(app.getPath('exe'));

// Si junto al .exe existe la carpeta "Perfil", la configuración se guarda ahí (viaja con el programa).
const PERFIL = path.join(EXE_DIR, 'Perfil');
if (fs.existsSync(PERFIL)) app.setPath('userData', PERFIL);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.gz': 'application/gzip',
};

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);

async function serve(request) {
  const url = new URL(request.url);
  if (url.host !== 'studio') return new Response('No encontrado', { status: 404 });
  let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
  let root = DIST;
  // Datos de la empresa: carpeta "Datos" junto al .exe (no van dentro del programa).
  if (rel.startsWith('datos/')) {
    root = path.join(EXE_DIR, 'Datos');
    rel = rel.slice('datos/'.length);
  }
  const file = path.resolve(root, rel);
  if (!file.startsWith(path.resolve(root) + path.sep)) return new Response('Prohibido', { status: 403 });
  try {
    const body = await fs.promises.readFile(file);
    return new Response(body, {
      headers: {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
        'Cross-Origin-Resource-Policy': 'same-origin',
      },
    });
  } catch {
    return new Response('No encontrado', { status: 404 });
  }
}

const isInternal = (url) => url.startsWith(`${ORIGIN}/`) || url.startsWith(`blob:${ORIGIN}`);
const openOutside = (url) => {
  if (/^(https:|mailto:)/i.test(url)) shell.openExternal(url);
};

app.on('web-contents-created', (_e, contents) => {
  // WhatsApp, correo y mapas se abren en el navegador o programa del equipo.
  contents.setWindowOpenHandler(({ url }) => {
    if (isInternal(url)) return { action: 'allow' };
    openOutside(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    if (isInternal(url)) return;
    event.preventDefault();
    openOutside(url);
  });
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 420,
    minHeight: 600,
    backgroundColor: '#090D16',
    title: 'Programación Studio',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadURL(`${ORIGIN}/index.html`);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    protocol.handle('app', serve);
    Menu.setApplicationMenu(null);
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
