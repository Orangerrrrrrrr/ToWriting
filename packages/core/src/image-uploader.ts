/**
 * 轻量图片上传抽象（二期预留接口，默认使用本地磁盘保存）。
 * 后续若接入 Cloudflare R2 / SM.MS / 七牛 / 阿里云 OSS，只需实现并注册 ImageUploadProvider 即可。
 */
export interface ImageUploadRequest {
  filename: string;
  mimeType: string;
  data: Uint8Array | Buffer;
  scope: 'article' | 'material';
  scopeId: string;
}

export interface ImageUploadResult {
  filename: string;
  url: string;
  isLocal: boolean;
  providerId: string;
}

export interface ImageUploadProvider {
  id: string;
  name: string;
  isLocal: boolean;
  upload(req: ImageUploadRequest): Promise<ImageUploadResult>;
}

const providerRegistry = new Map<string, ImageUploadProvider>();
let activeProviderId = 'local';

export function registerImageUploadProvider(provider: ImageUploadProvider): void {
  providerRegistry.set(provider.id, provider);
}

export function setActiveImageUploadProvider(id: string): void {
  activeProviderId = id;
}

export function getActiveImageUploadProvider(): ImageUploadProvider | undefined {
  return providerRegistry.get(activeProviderId);
}

export function listImageUploadProviders(): ImageUploadProvider[] {
  return Array.from(providerRegistry.values());
}
