import { DownloadAssetButton } from "@/components/download-asset-button";
import { StatusPill } from "@/components/status-pill";
import type { LibraryItem } from "@/lib/types";

type LibraryPanelProps = {
  assets: LibraryItem[];
};

function formatBytes(value: number) {
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

export function LibraryPanel({ assets }: LibraryPanelProps) {
  return (
    <section className="panel library-panel" id="library">
      <div className="library-heading">
        <h2>媒体库</h2>
      </div>

      {assets.length ? (
        <div className="list-stack">
          {assets.map((asset) => (
            <article key={asset.id} className="list-row">
              <div>
                <strong>{asset.title}</strong>
                <p>{asset.normalizedUrl}</p>
              </div>
              <div className="row-end">
                <DownloadAssetButton assetId={asset.id} />
                <StatusPill tone="neutral">{formatBytes(asset.fileSizeBytes)}</StatusPill>
                <StatusPill tone="success">{asset.platform}</StatusPill>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="muted-text">还没有保存的视频。</p>
      )}
    </section>
  );
}
