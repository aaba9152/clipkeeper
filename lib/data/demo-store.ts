import type {
  CredentialProfileRecord,
  DownloadJobRecord,
  InviteRecord,
  JobEventRecord,
  PlatformCapabilityRecord,
  VideoAssetRecord,
} from "@/lib/types";
import { platformCapabilities } from "@/lib/platforms";

declare global {
  var __videoExtractorStore:
    | {
        jobs: DownloadJobRecord[];
        assets: VideoAssetRecord[];
        events: JobEventRecord[];
        credentials: CredentialProfileRecord[];
        invites: InviteRecord[];
        platformCapabilities: PlatformCapabilityRecord[];
      }
    | undefined;
}

export function getDemoStore() {
  if (!globalThis.__videoExtractorStore) {
    globalThis.__videoExtractorStore = {
      jobs: [],
      assets: [],
      events: [],
      credentials: [],
      invites: [],
      platformCapabilities: Object.values(platformCapabilities),
    };
  }

  return globalThis.__videoExtractorStore;
}
