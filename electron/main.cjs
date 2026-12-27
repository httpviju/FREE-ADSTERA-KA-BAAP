const { app, BrowserWindow, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

let activeServer = null;
let mainWindow = null;

function writeLog(message) {
  try {
    const logPath = path.join(app.getPath('userData'), 'startup.log');
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.appendFileSync(logPath, `[${new Date().toISOString()}] ${message}\n`, 'utf8');
  } catch {
    // ignore logging failure
  }
}

function showFatalError(err) {
  const msg = err && err.stack ? err.stack : String(err || 'Unknown startup error');
  writeLog('FATAL: ' + msg);
  try {
    dialog.showErrorBox(
      'Multi-Session VPN Tester - Startup Error',
      `App failed to start:\n\n${err?.message || String(err)}\n\nLog saved in:\n${path.join(app.getPath('userData'), 'startup.log')}`
    );
  } catch {
    // ignore
  }
}

process.on('uncaughtException', (err) => {
  showFatalError(err);
});

process.on('unhandledRejection', (err) => {
  showFatalError(err);
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    writeLog(`App ready | platform=${process.platform} arch=${process.arch} electron=${process.versions.electron} node=${process.versions.node}`);
    try {
      const started = await startInProcessServer();
      activeServer = started.server;
      createWindow(started.port);
    } catch (err) {
      showFatalError(err);
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    if (activeServer) {
      try { activeServer.close(); } catch {}
      activeServer = null;
    }
    app.quit();
  });

  app.on('before-quit', () => {
    if (activeServer) {
      try { activeServer.close(); } catch {}
      activeServer = null;
    }
  });
}

async function startInProcessServer() {
  const serverEntry = path.join(__dirname, '..', 'desktop-server', 'server.cjs');
  const distDir = path.join(__dirname, '..', 'dist');
  writeLog(`Loading server bundle: ${serverEntry} | dist: ${distDir}`);

  if (!fs.existsSync(serverEntry)) {
    throw new Error(`Missing backend bundle: ${serverEntry}`);
  }
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error(`Missing frontend build: ${path.join(distDir, 'index.html')}`);
  }

  const mod = require(serverEntry);
  if (typeof mod.startDesktopServer !== 'function') {
    throw new Error('Backend bundle does not export startDesktopServer()');
  }

  const result = await mod.startDesktopServer({ port: 0, distDir });
  writeLog(`Server started successfully on http://127.0.0.1:${result.port}/`);
  return result;
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#090d16',
    title: 'Multi-Session Web & VPN Tester',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  // Fallback show in case ready-to-show takes long
  setTimeout(() => {
    if (mainWindow && !mainWindow.isVisible()) {
      mainWindow.show();
    }
  }, 3000);

  mainWindow.webContents.on('did-fail-load', (_ev, code, desc) => {
    writeLog(`did-fail-load (${code}): ${desc}`);
  });

  mainWindow.loadURL(`http://127.0.0.1:${port}/`);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}
