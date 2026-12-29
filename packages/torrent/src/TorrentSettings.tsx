import { useCallback, useEffect, useState } from "react";
import { FolderOpen, Magnet, Link2 } from "lucide-react";
import { getAtervesSdk, type OsAssociationStatus } from "@aterves/plugin-sdk";
import {
  PLUGIN_ID,
  getDefaultDownloadRoot,
  getPluginDir,
  setCustomDownloadRoot,
} from "./api";

export function TorrentSettingsSection() {
  const sdk = getAtervesSdk();
  const { Button, SectionLabel, Badge } = sdk.ui;

  const [assoc, setAssoc] = useState<OsAssociationStatus>({
    magnetRegistered: false,
    torrentRegistered: false,
    supported: false,
  });
  const [downloadRoot, setDownloadRoot] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const root = await getDefaultDownloadRoot().catch(() => "Plugins/Torrent");
    setDownloadRoot(root);
    if (sdk.runtime.isTauri()) {
      const status = await sdk.os.getAssociationStatus().catch(() => assoc);
      setAssoc(status);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleMagnet = async () => {
    setBusy(true);
    try {
      const next = await sdk.os.setMagnetAssociation(!assoc.magnetRegistered);
      setAssoc(next);
      sdk.notifications.success(
        next.magnetRegistered ? "magnet: handler registered" : "magnet: handler removed",
        { source: PLUGIN_ID }
      );
    } catch (err) {
      sdk.notifications.error("Failed to update magnet: association", err, {
        source: PLUGIN_ID,
      });
    } finally {
      setBusy(false);
    }
  };

  const toggleTorrent = async () => {
    setBusy(true);
    try {
      const next = await sdk.os.setTorrentAssociation(!assoc.torrentRegistered);
      setAssoc(next);
      sdk.notifications.success(
        next.torrentRegistered ? ".torrent association registered" : ".torrent association removed",
        { source: PLUGIN_ID }
      );
    } catch (err) {
      sdk.notifications.error("Failed to update .torrent association", err, {
        source: PLUGIN_ID,
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePickRoot = async () => {
    const picked = await getPluginDir().pickCustomRoot("Choose Torrent Download Folder");
    if (!picked) return;
    await setCustomDownloadRoot(picked);
    setDownloadRoot(picked);
  };

  const handleResetRoot = async () => {
    await setCustomDownloadRoot(null);
    const def = await getDefaultDownloadRoot().catch(() => "Plugins/Torrent");
    setDownloadRoot(def);
  };

  return (
    <div className="space-y-5 p-4 text-xs">
      <div className="space-y-2 rounded border border-[var(--rule)] bg-[var(--bg-surface)] p-4">
        <SectionLabel>Default Download Folder</SectionLabel>
        <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--ink-secondary)]">
          <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
          <span className="truncate">{downloadRoot}</span>
        </div>
        <p className="text-[11px] text-[var(--ink-secondary)]">
          Defaults to <code>&lt;AtervesRoot&gt;/Plugins/Torrent/</code> (excluded from metadata backups).
          Override this if you want downloads or seeding folders on another drive.
        </p>
        <div className="flex items-center gap-2 pt-1">
          <Button variant="outline" size="xs" onClick={() => void handlePickRoot()}>
            Choose Custom Folder
          </Button>
          <Button variant="ghost" size="xs" onClick={() => void handleResetRoot()}>
            Reset to Default
          </Button>
        </div>
      </div>

      <div className="space-y-3 rounded border border-[var(--rule)] bg-[var(--bg-surface)] p-4">
        <SectionLabel>Windows OS Associations</SectionLabel>
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 font-medium text-[var(--ink-primary)]">
              <Magnet className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>magnet: URI Handler</span>
              {assoc.magnetRegistered && <Badge tone="accent" mono>ACTIVE</Badge>}
            </div>
            <p className="text-[11px] text-[var(--ink-secondary)]">
              Open clicked magnet links from browsers directly in Aterves (HKCU, no admin required).
            </p>
          </div>
          <Button
            variant={assoc.magnetRegistered ? "outline" : "accent"}
            size="xs"
            disabled={!assoc.supported || busy}
            onClick={() => void toggleMagnet()}
          >
            {assoc.magnetRegistered ? "Unregister" : "Register"}
          </Button>
        </div>

        <div className="border-t border-[var(--rule)] pt-3 flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 font-medium text-[var(--ink-primary)]">
              <Link2 className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>.torrent File Association</span>
              {assoc.torrentRegistered && <Badge tone="accent" mono>ACTIVE</Badge>}
            </div>
            <p className="text-[11px] text-[var(--ink-secondary)]">
              Double-click <code>.torrent</code> files to automatically add them to Aterves.
            </p>
          </div>
          <Button
            variant={assoc.torrentRegistered ? "outline" : "accent"}
            size="xs"
            disabled={!assoc.supported || busy}
            onClick={() => void toggleTorrent()}
          >
            {assoc.torrentRegistered ? "Unregister" : "Register"}
          </Button>
        </div>
      </div>
    </div>
  );
}
