"use strict";
/**
 * API Client — Thin wrapper around the Amomitto GRC backend REST API
 *
 * All communication with the backend goes through this module.
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.ApiClient = void 0;
const https = __importStar(require("https"));
const http = __importStar(require("http"));
class ApiClient {
    baseUrl;
    constructor(baseUrl) {
        this.baseUrl = baseUrl.replace(/\/$/, '');
    }
    async getSkills() {
        return this.get('/skills');
    }
    async getSkillDetail(id) {
        return this.get(`/skills/${id}`);
    }
    async loadSkill(id) {
        return this.post(`/skills/${id}/load`);
    }
    async routeTask(task) {
        return this.post('/skills/route', { task });
    }
    async getManifest() {
        return this.get('/context/manifest');
    }
    async clearContext() {
        return this.delete('/context');
    }
    async getHealth() {
        return this.get('/health');
    }
    async chat(message, tenantId, framework) {
        return this.request('POST', '/chat', {
            message,
            tenant_id: tenantId,
            framework,
        }, 60000); // 60s timeout for LLM calls
    }
    // ── HTTP helpers ──────────────────────────────────────────────────────
    get(path) {
        return this.request('GET', path);
    }
    post(path, body) {
        return this.request('POST', path, body);
    }
    delete(path) {
        return this.request('DELETE', path);
    }
    request(method, path, body, timeoutMs) {
        return new Promise((resolve, reject) => {
            const url = new URL(this.baseUrl + path);
            const isHttps = url.protocol === 'https:';
            const lib = isHttps ? https : http;
            const headers = {
                'Accept': 'application/json',
            };
            if (body !== undefined) {
                headers['Content-Type'] = 'application/json';
            }
            const options = {
                hostname: url.hostname,
                port: url.port || (isHttps ? 443 : 80),
                path: url.pathname,
                method,
                headers,
            };
            const req = lib.request(options, (res) => {
                let data = '';
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    try {
                        resolve(JSON.parse(data));
                    }
                    catch {
                        reject(new Error(`Invalid JSON response: ${data.slice(0, 200)}`));
                    }
                });
            });
            req.on('error', reject);
            req.setTimeout(timeoutMs || 10000, () => {
                req.destroy();
                reject(new Error('Request timeout (10s)'));
            });
            if (body) {
                req.write(JSON.stringify(body));
            }
            req.end();
        });
    }
}
exports.ApiClient = ApiClient;
//# sourceMappingURL=api-client.js.map