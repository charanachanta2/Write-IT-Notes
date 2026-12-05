import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { EcosystemStatus } from '../../src/types/document';

export interface EkyraManifest {
  userId: string;
  displayName: string;
  workspacePath: string;
  apps: {
    writeIt?: { mcpUrl: string; dbPath: string; updatedAt: string };
    rynIde?: { mcpUrl?: string; workspacePath?: string; updatedAt?: string };
    localGpt?: { endpoint: string; modelsDir?: string; updatedAt?: string };
  };
}

/**
 * Manages the shared local EKYRA ecosystem registry at `~/.ekyra/ecosystem.json`.
 * This allows Write IT, RYN-IDE, and LocalGPT to discover each other locally via MCP
 * without requiring a cloud backend.
 */
export class EcosystemBridge {
  private ekyraDir: string;
  private manifestPath: string;

  constructor() {
    this.ekyraDir = process.env.EKYRA_HOME || path.join(os.homedir(), '.ekyra');
    this.manifestPath = path.join(this.ekyraDir, 'ecosystem.json');
    this.ensureDir();
  }

  private ensureDir(): void {
    if (!fs.existsSync(this.ekyraDir)) {
      fs.mkdirSync(this.ekyraDir, { recursive: true });
    }
  }

  readManifest(): EkyraManifest {
    if (!fs.existsSync(this.manifestPath)) {
      const initial: EkyraManifest = {
        userId: 'local-user',
        displayName: os.userInfo().username || 'Writer',
        workspacePath: path.join(os.homedir(), 'EKYRA-Workspace'),
        apps: {},
      };
      this.writeManifest(initial);
      return initial;
    }

    try {
      return JSON.parse(fs.readFileSync(this.manifestPath, 'utf-8')) as EkyraManifest;
    } catch {
      return {
        userId: 'local-user',
        displayName: 'Writer',
        workspacePath: path.join(os.homedir(), 'EKYRA-Workspace'),
        apps: {},
      };
    }
  }

  writeManifest(manifest: EkyraManifest): void {
    this.ensureDir();
    const temp = `${this.manifestPath}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(manifest, null, 2), 'utf-8');
    fs.renameSync(temp, this.manifestPath);
  }

  /** Where LocalGPT says it is running (it writes this when it starts). */
  localGptEndpoint(): string | null {
    const endpoint = this.readManifest().apps.localGpt?.endpoint;
    return endpoint && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/i.test(endpoint) ? endpoint : null;
  }

  /** Shows who is signed in, so the other apps and LocalGPT can see it. Never a secret. */
  setIdentity(userId: string, displayName: string): void {
    const manifest = this.readManifest();
    manifest.userId = userId;
    manifest.displayName = displayName;
    this.writeManifest(manifest);
  }

  registerWriteIt(mcpPort: number, dbPath: string, customWorkspace?: string): EkyraManifest {
    const manifest = this.readManifest();
    if (customWorkspace) {
      manifest.workspacePath = customWorkspace;
    }
    manifest.apps.writeIt = {
      mcpUrl: `http://127.0.0.1:${mcpPort}/mcp`,
      dbPath,
      updatedAt: new Date().toISOString(),
    };
    this.writeManifest(manifest);
    return manifest;
  }

  getStatus(localGptConnected: boolean, localGptModels: string[], mcpRunning: boolean, mcpPort: number): EcosystemStatus {
    const manifest = this.readManifest();
    return {
      localGptConnected,
      localGptModels,
      mcpServerRunning: mcpRunning,
      mcpPort,
      ekyraIdentity: {
        userId: manifest.userId,
        displayName: manifest.displayName,
        workspacePath: manifest.workspacePath,
      },
      linkedApps: {
        rynIdeDetected: Boolean(manifest.apps.rynIde),
        localGptDetected: Boolean(manifest.apps.localGpt) || localGptConnected,
      },
    };
  }
}
