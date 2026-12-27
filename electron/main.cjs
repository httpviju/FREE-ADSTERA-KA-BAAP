const { app, BrowserWindow, shell } = require('electron');
const { spawn } = require('child_process');
const path = require('path');

let serverProcess = null;
let mainWindow = null;

function startLocalServer() {
  return new Promise((resolve, reject) => {
    const serverEntry = path.join(__dirname, '..', 'desktop-server', 'server.mjs');
    const distDir = path.join(__dirname, '..', 'dist');

    // Run standalone server using Electron's embedded Node runtime (no system Node.js required!)
    serverProcess = spawn(process.execPath, [serverEntry], {
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        PORT: '0',
        DIST_DIR: distDir,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let settled = false;
    let outputBuf = '';
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Local backend server timed out while starting.'));
      }
    }, 15000);

    serverProcess.stdout.on('data', (chunk) => {
      outputBuf += chunk.toString('utf8');
      const match = outputBuf.match(/READY_PORT:(\d+)/);
      if (match && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve(Number(match[1]));
      }
    });

    serverProcess.stderr.on('data', (chunk) => {
      process.stderr.write(chunk);
    });

    serverProcess.on('exit', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`Local backend server exited early (code ${code})`));
      }
    });
  });
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#090d16',
    title: 'Multi-Session Web & VPN Tester',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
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

app.whenReady().then(async () => {
  try {
    const port = await startLocalServer();
    createWindow(port);
  } catch (err) {
    console.error(err);
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (serverProcess) {
    try { serverProcess.kill(); } catch {}
    serverProcess = null;
  }
  app.quit();
});

app.on('before-quit', () => {
  if (serverProcess) {
    try { serverProcess.kill(); } catch {}
    serverProcess = null;
  }
});
