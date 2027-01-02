const { app, BrowserWindow, Menu, Notification, Tray, dialog, globalShortcut, ipcMain, nativeImage, safeStorage, session, shell } = require('electron');
const Module = require('module');
const fs = require('fs');
const path = require('path');
if (process.resourcesPath) {
  const extraNodeModules = path.join(process.resourcesPath, 'node_modules');
  const asarNodeModules = path.join(__dirname, '..', 'node_modules');
  if (fs.existsSync(extraNodeModules)) {
    // Do not inherit untrusted external NODE_PATH in packaged desktop builds
    process.env.NODE_PATH = [asarNodeModules, extraNodeModules].join(path.delimiter);
    Module._initPaths();
  }
}
const start = require('../server');
const { MAX_FILE_BYTES } = require('../services/fileProcessor');

let server;
let window;
let tray;
let splash;
let quitting = false;
let localOrigin = '';

process.on('uncaughtException', err => {
  console.error('[Mashal AI] uncaughtException:', err);
});
process.on('unhandledRejection', reason => {
  console.error('[Mashal AI] unhandledRejection:', reason);
});

const safeOpenExternal = rawUrl => {
  if (!isAllowedExternalUrl(rawUrl)) return;
  Promise.resolve(shell.openExternal(String(rawUrl))).catch(err => {
    console.error('[Mashal AI] openExternal failed:', err?.message || err);
  });
};

const isSameOrigin = (rawUrl, origin) => {
  if (!origin) return false;
  try {
    return new URL(String(rawUrl || '')).origin === origin;
  } catch {
    return false;
  }
};

const isTrustedIpcEvent = event => {
  if (!window || window.isDestroyed()) return false;
  if (event.sender !== window.webContents) return false;
  if (event.senderFrame && event.senderFrame !== window.webContents.mainFrame) return false;
  if (localOrigin && event.senderFrame?.url && !isSameOrigin(event.senderFrame.url, localOrigin)) return false;
  return true;
};

const closeSplash = () => {
  if (splash && !splash.isDestroyed()) {
    splash.close();
  }
  splash = null;
};

app.setAppUserModelId('com.mashalkhan.mashalai');
if (process.argv.includes('--version') || process.argv.includes('--help')) app.exit(0);
const gotLock = app.requestSingleInstanceLock();

const sendStatus = status => {
  if (window && !window.isDestroyed()) window.webContents.send('desktop:update-status', status);
};

const isAllowedExternalUrl = rawUrl => {
  try {
    const parsed = new URL(String(rawUrl || ''));
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

const showWindow = () => {
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
};

const MIME_MAP = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xls': 'application/vnd.ms-excel',
  '.json': 'application/json',
  '.md': 'text/markdown'
};

const createSplash = () => {
  splash = new BrowserWindow({
    width: 430,
    height: 290,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  splash.on('closed', () => { splash = null; });
  splash.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  splash.webContents.on('will-navigate', event => event.preventDefault());
  splash.loadFile(path.join(__dirname, 'splash.html'));
};

const createWindow = async () => {
  const icon = nativeImage.createFromPath(path.join(__dirname, '..', 'public', 'icon.ico'));
  window = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 900,
    minHeight: 620,
    show: false,
    title: 'Mashal AI',
    icon,
    backgroundColor: '#FFFFFF',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#FFFFFF', symbolColor: '#18181B', height: 36 },
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      preload: path.join(__dirname, 'preload.js')
    }
  });
  localOrigin = `http://127.0.0.1:${server.address().port}`;
  window.webContents.setWindowOpenHandler(({ url }) => {
    safeOpenExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isSameOrigin(targetUrl, localOrigin)) {
      event.preventDefault();
      safeOpenExternal(targetUrl);
    }
  });
  window.webContents.on('will-redirect', (event, targetUrl) => {
    if (!isSameOrigin(targetUrl, localOrigin)) {
      event.preventDefault();
      safeOpenExternal(targetUrl);
    }
  });
  window.webContents.on('will-attach-webview', event => {
    event.preventDefault();
  });
  window.webContents.on('render-process-gone', (_event, details) => {
    console.error('[Mashal AI] renderer gone:', details?.reason);
    if (!quitting && window && !window.isDestroyed() && details?.reason !== 'clean-exit') {
      window.loadURL(localOrigin).catch(() => {});
    }
  });
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const requestingUrl = details?.requestingUrl || wc?.getURL?.() || '';
    if (!isSameOrigin(requestingUrl, localOrigin)) return callback(false);
    if (permission === 'notifications') return callback(true);
    if (permission === 'media') {
      const types = Array.isArray(details?.mediaTypes) ? details.mediaTypes : [];
      // Allow audio-only or unspecified mediaTypes (Electron Speech/getUserMedia probes may omit mediaTypes); deny video.
      return callback(types.length === 0 || types.every(t => t === 'audio'));
    }
    return callback(false);
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, requestingOrigin) => {
    const originToCheck = requestingOrigin || wc?.getURL?.() || '';
    if (!isSameOrigin(originToCheck, localOrigin)) return false;
    return permission === 'notifications' || permission === 'media';
  });
  window.once('ready-to-show', () => {
    closeSplash();
    if (window && !window.isDestroyed()) window.show();
  });
  window.on('close', event => {
    if (!quitting) {
      event.preventDefault();
      window.hide();
    }
  });
  window.on('closed', () => { window = null; });
  await window.loadURL(localOrigin);
  closeSplash();
};

const createTray = () => {
  const icon = nativeImage.createFromPath(path.join(__dirname, '..', 'public', 'icon.ico'));
  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip('Mashal AI');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Mashal AI', click: showWindow },
    { label: 'Hide', click: () => { if (window && !window.isDestroyed()) window.hide(); } },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on('double-click', showWindow);
};

const registerIpc = () => {
  ipcMain.handle('desktop:get-startup', event => {
    if (!isTrustedIpcEvent(event)) return false;
    return app.getLoginItemSettings().openAtLogin;
  });
  ipcMain.handle('desktop:set-startup', (event, enabled) => {
    if (!isTrustedIpcEvent(event)) return false;
    try {
      const execPath = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
      app.setLoginItemSettings({ openAtLogin: Boolean(enabled), path: execPath });
      return app.getLoginItemSettings().openAtLogin;
    } catch {
      return false;
    }
  });
  ipcMain.handle('desktop:notify', (event, title, body) => {
    if (!isTrustedIpcEvent(event)) return false;
    if (!Notification.isSupported()) return false;
    new Notification({ title: String(title).slice(0, 80), body: String(body).slice(0, 300) }).show();
    return true;
  });
  ipcMain.handle('desktop:open-external', (event, url) => {
    if (!isTrustedIpcEvent(event)) return;
    safeOpenExternal(url);
  });
  ipcMain.handle('desktop:show-window', event => {
    if (!isTrustedIpcEvent(event)) return;
    showWindow();
  });
  ipcMain.handle('desktop:set-theme', (event, theme) => {
    if (!isTrustedIpcEvent(event)) return 'light';
    const isDark = String(theme || '').toLowerCase() === 'dark';
    const color = isDark ? '#0F1115' : '#FFFFFF';
    const symbolColor = isDark ? '#ECEDEF' : '#18181B';
    if (window && !window.isDestroyed()) {
      window.setBackgroundColor(color);
      if (typeof window.setTitleBarOverlay === 'function') {
        window.setTitleBarOverlay({ color, symbolColor, height: 36 });
      }
    }
    return isDark ? 'dark' : 'light';
  });
  ipcMain.handle('desktop:open-files', async (event, kind = 'all') => {
    if (!isTrustedIpcEvent(event)) return [];
    const filters = kind === 'images'
      ? [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }]
      : kind === 'documents'
        ? [{ name: 'Documents & Code', extensions: ['pdf', 'docx', 'doc', 'txt', 'csv', 'xlsx', 'xls', 'json', 'md', 'py', 'js', 'jsx', 'ts', 'tsx', 'html', 'css', 'java', 'cpp', 'c', 'sql', 'php', 'xml'] }]
        : [
            { name: 'All Supported Files', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'pdf', 'docx', 'doc', 'txt', 'csv', 'xlsx', 'xls', 'json', 'md', 'py', 'js', 'jsx', 'ts', 'tsx', 'html', 'css', 'java', 'cpp', 'c', 'sql', 'php', 'xml'] },
            { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
            { name: 'Documents', extensions: ['pdf', 'docx', 'doc', 'txt', 'csv', 'xlsx', 'xls', 'json', 'md'] },
            { name: 'Code Files', extensions: ['py', 'js', 'jsx', 'ts', 'tsx', 'html', 'css', 'java', 'cpp', 'c', 'sql', 'php', 'xml'] }
          ];
    if (!window || window.isDestroyed()) return [];
    const result = await dialog.showOpenDialog(window, {
      properties: ['openFile', 'multiSelections'],
      filters
    });
    if (result.canceled) return [];
    const files = [];
    for (const filePath of result.filePaths.slice(0, 12)) {
      try {
        const stat = await fs.promises.stat(filePath);
        if (!stat.isFile() || stat.size > MAX_FILE_BYTES) continue;
        const ext = path.extname(filePath).toLowerCase();
        const mime = MIME_MAP[ext] || 'text/plain';
        const data = await fs.promises.readFile(filePath);
        files.push({
          name: path.basename(filePath),
          type: mime,
          size: stat.size,
          dataUrl: `data:${mime};base64,${data.toString('base64')}`
        });
      } catch (fileErr) {
        console.error('[Mashal AI] skipping unreadable file:', fileErr?.message || fileErr);
      }
    }
    return files;
  });
};

const startDesktop = async () => {
  createSplash();
  const encryptionAvailable = safeStorage.isEncryptionAvailable();
  const serverOptions = {
    dir: app.getPath('userData'),
    enc: value => encryptionAvailable ? safeStorage.encryptString(value).toString('base64') : value,
    dec: value => {
      if (!encryptionAvailable) return value;
      try {
        return safeStorage.decryptString(Buffer.from(value, 'base64'));
      } catch {
        return value;
      }
    }
  };
  try {
    server = await start({ port: 47615, ...serverOptions });
  } catch (err) {
    if (err && (err.code === 'EADDRINUSE' || err.code === 'EACCES')) {
      server = await start({ port: 0, ...serverOptions });
    } else {
      throw err;
    }
  }
  registerIpc();
  await createWindow();
  createTray();
  globalShortcut.register('CommandOrControl+Alt+M', showWindow);

  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.on('update-available', () => sendStatus('update-available'));
    autoUpdater.on('update-downloaded', () => sendStatus('update-downloaded'));
    autoUpdater.on('error', err => {
      console.error('[Mashal AI] autoUpdater error:', err?.message || err);
      sendStatus('update-error');
    });
    Promise.resolve(autoUpdater.checkForUpdatesAndNotify()).catch(err => {
      console.error('[Mashal AI] checkForUpdates failed:', err?.message || err);
      sendStatus('update-error');
    });
  } catch {
    sendStatus('update-unavailable');
  }
};

app.on('second-instance', () => showWindow());
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  try { tray?.destroy(); } catch {}
  tray = null;
  server?.closeAllConnections?.();
  server?.close();
});
app.on('window-all-closed', () => {});
app.on('activate', showWindow);

if (!gotLock) app.quit();
else app.whenReady().then(startDesktop).catch(() => {
  closeSplash();
  dialog.showErrorBox('Mashal AI', 'Service temporarily unavailable. Please try again later.');
  app.quit();
});
