import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC_CHANNELS, type AnalyzeRequest, type ChessReviewApi } from '../shared/ipc';
import type { AnalysisSnapshot, DiagnosticsState } from '../shared/types';

const api: ChessReviewApi = {
  getDiagnosticsState: () => ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTICS_GET_STATE),
  runDbCheck: () => ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTICS_RUN_DB_CHECK),
  analyzePosition: (request: AnalyzeRequest) => ipcRenderer.invoke(IPC_CHANNELS.ENGINE_ANALYZE, request),
  stopAnalysis: () => ipcRenderer.invoke(IPC_CHANNELS.ENGINE_STOP),
  selectEngineBinary: () => ipcRenderer.invoke(IPC_CHANNELS.ENGINE_SELECT_BINARY),
  restartEngine: () => ipcRenderer.invoke(IPC_CHANNELS.ENGINE_RESTART),
  onAnalysisUpdate: (listener) => {
    const handler = (_event: IpcRendererEvent, snapshot: AnalysisSnapshot) => {
      listener(snapshot);
    };
    ipcRenderer.on(IPC_CHANNELS.ENGINE_ON_ANALYSIS_UPDATE, handler);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.ENGINE_ON_ANALYSIS_UPDATE, handler);
    };
  },
  onDiagnosticsUpdate: (listener) => {
    const handler = (_event: IpcRendererEvent, state: DiagnosticsState) => {
      listener(state);
    };
    ipcRenderer.on(IPC_CHANNELS.ENGINE_ON_DIAGNOSTICS_UPDATE, handler);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.ENGINE_ON_DIAGNOSTICS_UPDATE, handler);
    };
  }
};

contextBridge.exposeInMainWorld('chessReview', api);
