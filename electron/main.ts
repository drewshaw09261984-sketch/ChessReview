import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, session } from 'electron';
import { IPC_CHANNELS, type AnalyzeAck, type AnalyzeRequest } from '../shared/ipc';
import type { AnalysisSnapshot, DbStatus, DiagnosticsState } from '../shared/types';
import { TestDatabaseManager } from './db/testDb';
import { discoverEngineBinary } from './engine/discovery';
import { LiveEngineController } from './engine/live';

const MAX_FEN_LENGTH = 256;
const MAX_MOVES_LENGTH = 1024;
const MAX_UCI_MOVE_LENGTH = 8;

const PROD_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none';";

let mainWindow: BrowserWindow | null = null;
let liveController: LiveEngineController | null = null;
let dbManager: TestDatabaseManager | null = null;
let lastDbStatus: DbStatus | null = null;

function getOverridePathFile(): string {
  return path.join(app.getPath('userData'), 'engine-override.json');
}

function readCustomEnginePath(): string | null {
  try {
    const raw = fs.readFileSync(getOverridePathFile(), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      'binaryPath' in parsed &&
      typeof parsed.binaryPath === 'string'
    ) {
      return parsed.binaryPath;
    }
  } catch {
    // No override configured yet.
  }
  return null;
}

function writeCustomEnginePath(binaryPath: string): void {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(getOverridePathFile(), JSON.stringify({ binaryPath }, null, 2), 'utf8');
}

function getDiagnosticsState(): DiagnosticsState {
  if (!liveController) {
    return {
      engine: {
        idName: null,
        idAuthor: null,
        evalFile: null,
        binaryPath: null,
        source: 'none'
      },
      status: 'uninitialized',
      engineError: null,
      threads: 1,
      hashMb: 128,
      db: lastDbStatus
    };
  }
  return {
    ...liveController.getDiagnosticsBase(),
    db: lastDbStatus
  };
}

function broadcastToRenderer<T>(channel: string, payload: T): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function validateAnalyzePayload(raw: unknown): AnalyzeRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (
    typeof obj.requestId !== 'number' ||
    !Number.isSafeInteger(obj.requestId) ||
    obj.requestId < 1
  ) {
    return null;
  }

  if (typeof obj.fen !== 'string' || obj.fen.length > MAX_FEN_LENGTH) {
    return null;
  }

  let moves: string[] | undefined;
  if (obj.moves !== undefined) {
    if (!Array.isArray(obj.moves) || obj.moves.length > MAX_MOVES_LENGTH) {
      return null;
    }
    const cleanMoves: string[] = [];
    for (const item of obj.moves) {
      if (typeof item !== 'string' || item.length > MAX_UCI_MOVE_LENGTH) {
        return null;
      }
      cleanMoves.push(item);
    }
    moves = cleanMoves;
  }

  return {
    requestId: obj.requestId,
    fen: obj.fen,
    moves
  };
}

function initializeServices(): void {
  dbManager = new TestDatabaseManager(app.getPath('userData'));
  lastDbStatus = dbManager.runHealthCheck();

  liveController = new LiveEngineController({
    onAnalysisUpdate: (snapshot: AnalysisSnapshot) => {
      broadcastToRenderer(IPC_CHANNELS.ENGINE_ON_ANALYSIS_UPDATE, snapshot);
    },
    onDiagnosticsUpdate: (state: DiagnosticsState) => {
      broadcastToRenderer(IPC_CHANNELS.ENGINE_ON_DIAGNOSTICS_UPDATE, {
        ...state,
        db: lastDbStatus
      });
    }
  });

  const discovery = discoverEngineBinary({
    isPackaged: app.isPackaged,
    appRoot: app.getAppPath(),
    resourcesPath: process.resourcesPath,
    customPath: readCustomEnginePath()
  });

  if (discovery.binaryPath && discovery.source !== 'none') {
    liveController.startBinary(discovery.binaryPath, discovery.source);
  } else {
    liveController.markMissing();
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.DIAGNOSTICS_GET_STATE, (): DiagnosticsState => {
    return getDiagnosticsState();
  });

  ipcMain.handle(IPC_CHANNELS.DIAGNOSTICS_RUN_DB_CHECK, (): DbStatus => {
    if (!dbManager) {
      dbManager = new TestDatabaseManager(app.getPath('userData'));
    }
    lastDbStatus = dbManager.runHealthCheck();
    broadcastToRenderer(IPC_CHANNELS.ENGINE_ON_DIAGNOSTICS_UPDATE, getDiagnosticsState());
    return lastDbStatus;
  });

  ipcMain.handle(IPC_CHANNELS.ENGINE_ANALYZE, (_event, rawPayload: unknown): AnalyzeAck => {
    const req = validateAnalyzePayload(rawPayload);
    if (!req) {
      return {
        accepted: false,
        requestId: 0,
        error: 'Invalid analysis request payload.'
      };
    }
    if (!liveController) {
      return {
        accepted: false,
        requestId: req.requestId,
        error: 'Engine controller is not initialized.'
      };
    }
    return liveController.analyze(req);
  });

  ipcMain.handle(IPC_CHANNELS.ENGINE_STOP, (): void => {
    liveController?.stop();
  });

  ipcMain.handle(IPC_CHANNELS.ENGINE_RESTART, (): DiagnosticsState => {
    if (liveController) {
      const currentPath = liveController.getIdentity().binaryPath;
      if (currentPath) {
        liveController.restart();
      } else {
        const discovery = discoverEngineBinary({
          isPackaged: app.isPackaged,
          appRoot: app.getAppPath(),
          resourcesPath: process.resourcesPath,
          customPath: readCustomEnginePath()
        });
        if (discovery.binaryPath && discovery.source !== 'none') {
          liveController.startBinary(discovery.binaryPath, discovery.source);
        } else {
          liveController.markMissing();
        }
      }
    }
    return getDiagnosticsState();
  });

  ipcMain.handle(IPC_CHANNELS.ENGINE_SELECT_BINARY, async (): Promise<DiagnosticsState> => {
    const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const filters =
      process.platform === 'win32'
        ? [{ name: 'Stockfish Executable', extensions: ['exe'] }]
        : [{ name: 'Executable', extensions: ['*'] }];

    const result = parent
      ? await dialog.showOpenDialog(parent, {
          title: 'Select Stockfish Binary',
          properties: ['openFile'],
          filters
        })
      : await dialog.showOpenDialog({
          title: 'Select Stockfish Binary',
          properties: ['openFile'],
          filters
        });

    if (!result.canceled && result.filePaths[0]) {
      const selected = result.filePaths[0];
      writeCustomEnginePath(selected);
      liveController?.startBinary(selected, 'custom');
    }
    return getDiagnosticsState();
  });
}

function configureSecurity(): void {
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  const devOrigin = devUrl ? new URL(devUrl).origin : null;

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const csp = devOrigin
      ? `default-src 'self' ${devOrigin}; script-src 'self' 'unsafe-inline' ${devOrigin}; style-src 'self' 'unsafe-inline' ${devOrigin}; img-src 'self' data: ${devOrigin}; connect-src 'self' ${devOrigin} ws://127.0.0.1:5173; object-src 'none'; base-uri 'self'; form-action 'none';`
      : PROD_CSP;

    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp]
      }
    });
  });

  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));

    contents.on('will-navigate', (event, targetUrl) => {
      if (devOrigin && targetUrl.startsWith(devOrigin)) {
        return;
      }
      event.preventDefault();
    });

    contents.on('will-attach-webview', (event) => {
      event.preventDefault();
    });
  });
}

function createMainWindow(): void {
  const preloadPath = path.join(__dirname, 'preload.js');

  mainWindow = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 920,
    minHeight: 640,
    backgroundColor: '#262421',
    title: 'Chess Review Pro',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false
    }
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    // dist-electron/electron/main.js -> ../../dist/index.html
    const indexHtml = path.join(__dirname, '..', '..', 'dist', 'index.html');
    void mainWindow.loadFile(indexHtml);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  configureSecurity();
  initializeServices();
  registerIpcHandlers();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  liveController?.dispose();
  dbManager?.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
