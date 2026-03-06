/**
 * Context Manifest Panel — Sidebar webview showing live manifest state
 * 
 * Shows: skills loaded, docs in scope, token count vs limit (progress bar),
 * confidence score. Refreshes on skill load/unload.
 */

import * as vscode from 'vscode';
import { ApiClient, type Manifest } from './api-client';

export class ManifestPanelProvider implements vscode.WebviewViewProvider {
    public static readonly viewType = 'amomitto.manifestPanel';
    private _view?: vscode.WebviewView;
    private _apiClient: ApiClient;

    constructor(
        private readonly _extensionUri: vscode.Uri,
        apiClient: ApiClient
    ) {
        this._apiClient = apiClient;
    }

    resolveWebviewView(
        webviewView: vscode.WebviewView
    ): void {
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this._extensionUri],
        };

        // Initial render
        this.refresh();

        // Handle messages from webview
        webviewView.webview.onDidReceiveMessage(async (message) => {
            if (message.command === 'refresh') {
                await this.refresh();
            } else if (message.command === 'clearContext') {
                await this._apiClient.clearContext();
                await this.refresh();
            }
        });
    }

    async refresh(): Promise<void> {
        if (!this._view) { return; }

        try {
            const manifest = await this._apiClient.getManifest();
            this._view.webview.html = this._getHtml(manifest);
        } catch (err) {
            this._view.webview.html = this._getErrorHtml(
                err instanceof Error ? err.message : 'Failed to connect to API'
            );
        }
    }

    private _getHtml(manifest: Manifest): string {
        const tokenPercent = Math.round((manifest.token_count / manifest.token_limit) * 100);
        const confidencePercent = Math.round(manifest.confidence * 100);
        const timestamp = new Date(manifest.timestamp).toLocaleTimeString();

        const skillsHtml = manifest.skills_loaded.length > 0
            ? manifest.skills_loaded.map(s =>
                `<div class="skill-tag">${this._escapeHtml(s)}</div>`
            ).join('')
            : '<div class="empty">No skills loaded</div>';

        const docsHtml = manifest.docs_in_scope.length > 0
            ? manifest.docs_in_scope.map(d =>
                `<div class="doc-tag">${this._escapeHtml(d)}</div>`
            ).join('')
            : '<div class="empty">No documents in scope</div>';

        return `<!DOCTYPE html>
<html>
<head>
  <style>
    body {
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
      color: var(--vscode-foreground);
      padding: 12px;
      margin: 0;
    }
    .section { margin-bottom: 16px; }
    .section-title {
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: var(--vscode-descriptionForeground);
      margin-bottom: 6px;
    }
    .skill-tag {
      display: inline-block;
      background: var(--vscode-badge-background);
      color: var(--vscode-badge-foreground);
      padding: 2px 8px;
      border-radius: 10px;
      font-size: 11px;
      margin: 2px 4px 2px 0;
    }
    .doc-tag {
      display: inline-block;
      background: var(--vscode-editorInfo-background, rgba(0,120,212,0.15));
      color: var(--vscode-foreground);
      padding: 2px 8px;
      border-radius: 10px;
      font-size: 11px;
      margin: 2px 4px 2px 0;
    }
    .empty {
      color: var(--vscode-descriptionForeground);
      font-style: italic;
      font-size: 11px;
    }
    .progress-container {
      width: 100%;
      height: 6px;
      background: var(--vscode-progressBar-background, #333);
      border-radius: 3px;
      overflow: hidden;
      margin: 4px 0;
    }
    .progress-bar {
      height: 100%;
      border-radius: 3px;
      transition: width 0.3s ease;
    }
    .progress-bar.low { background: #4ec9b0; }
    .progress-bar.medium { background: #dcdcaa; }
    .progress-bar.high { background: #f44747; }
    .stat-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 12px;
      margin: 4px 0;
    }
    .stat-value {
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .confidence {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .confidence-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }
    .confidence-dot.high { background: #4ec9b0; }
    .confidence-dot.medium { background: #dcdcaa; }
    .confidence-dot.low { background: #f44747; }
    .actions {
      display: flex;
      gap: 8px;
      margin-top: 12px;
    }
    .btn {
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      padding: 4px 12px;
      border-radius: 2px;
      font-size: 11px;
      cursor: pointer;
    }
    .btn:hover { background: var(--vscode-button-hoverBackground); }
    .btn-secondary {
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
    }
    .timestamp {
      color: var(--vscode-descriptionForeground);
      font-size: 10px;
      text-align: right;
      margin-top: 8px;
    }
  </style>
</head>
<body>
  <div class="section">
    <div class="section-title">Skills Loaded (${manifest.skills_loaded.length})</div>
    ${skillsHtml}
  </div>

  <div class="section">
    <div class="section-title">Documents in Scope (${manifest.docs_in_scope.length})</div>
    ${docsHtml}
  </div>

  <div class="section">
    <div class="section-title">Token Budget</div>
    <div class="stat-row">
      <span>${manifest.token_count.toLocaleString()} / ${manifest.token_limit.toLocaleString()}</span>
      <span class="stat-value">${tokenPercent}%</span>
    </div>
    <div class="progress-container">
      <div class="progress-bar ${tokenPercent > 75 ? 'high' : tokenPercent > 40 ? 'medium' : 'low'}"
           style="width: ${Math.min(tokenPercent, 100)}%"></div>
    </div>
  </div>

  <div class="section">
    <div class="section-title">Confidence</div>
    <div class="confidence">
      <span class="confidence-dot ${confidencePercent >= 70 ? 'high' : confidencePercent >= 40 ? 'medium' : 'low'}"></span>
      <span class="stat-value">${confidencePercent}%</span>
    </div>
  </div>

  <div class="actions">
    <button class="btn" onclick="vscode.postMessage({command:'refresh'})">↻ Refresh</button>
    <button class="btn btn-secondary" onclick="vscode.postMessage({command:'clearContext'})">Clear Context</button>
  </div>

  <div class="timestamp">Updated ${timestamp}</div>

  <script>
    const vscode = acquireVsCodeApi();
  </script>
</body>
</html>`;
    }

    private _getErrorHtml(error: string): string {
        return `<!DOCTYPE html>
<html>
<head>
  <style>
    body {
      font-family: var(--vscode-font-family);
      color: var(--vscode-foreground);
      padding: 16px;
    }
    .error {
      color: var(--vscode-errorForeground);
      padding: 8px;
      border-radius: 4px;
      background: var(--vscode-inputValidation-errorBackground, rgba(255,0,0,0.1));
    }
    .btn {
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      padding: 4px 12px;
      border-radius: 2px;
      font-size: 11px;
      cursor: pointer;
      margin-top: 12px;
    }
  </style>
</head>
<body>
  <div class="error">⚠ API Error: ${this._escapeHtml(error)}</div>
  <p style="font-size:11px;color:var(--vscode-descriptionForeground)">
    Make sure the backend is running: <code>npx tsx src/api/server.ts</code>
  </p>
  <button class="btn" onclick="vscode.postMessage({command:'refresh'})">Retry</button>
  <script>const vscode = acquireVsCodeApi();</script>
</body>
</html>`;
    }

    private _escapeHtml(text: string): string {
        return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
}
