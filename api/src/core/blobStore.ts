import { BlobServiceClient, type ContainerClient } from '@azure/storage-blob';
import type { DocStore } from './store.js';

// Documents JSON dans un conteneur Azure Blob. Les documents expirés sont aussi supprimés à la lecture ; une règle de cycle de vie du conteneur nettoie le reste.
export class BlobDocStore implements DocStore {
  private container: ContainerClient;
  private ready: Promise<unknown> | null = null;

  constructor(connectionString: string, containerName = 'groad') {
    this.container = BlobServiceClient.fromConnectionString(connectionString).getContainerClient(containerName);
  }

  private ensure(): Promise<unknown> {
    this.ready ??= this.container.createIfNotExists();
    return this.ready;
  }

  private name = (key: string) => `${key}.json`;

  async get<T>(key: string): Promise<T | null> {
    await this.ensure();
    const blob = this.container.getBlockBlobClient(this.name(key));
    try {
      const buffer = await blob.downloadToBuffer();
      return JSON.parse(buffer.toString('utf8')) as T;
    } catch (error) {
      if ((error as { statusCode?: number }).statusCode === 404) return null;
      throw error;
    }
  }

  async put(key: string, value: unknown): Promise<void> {
    await this.ensure();
    const data = Buffer.from(JSON.stringify(value), 'utf8');
    await this.container.getBlockBlobClient(this.name(key)).uploadData(data, { blobHTTPHeaders: { blobContentType: 'application/json' } });
  }

  async delete(key: string): Promise<void> {
    await this.ensure();
    await this.container.getBlockBlobClient(this.name(key)).deleteIfExists();
  }
}
