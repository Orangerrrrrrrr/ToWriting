import React, { useState } from 'react';
import { Check, Copy, Download, Image as ImageIcon, X } from 'lucide-react';
import {
  copyImageSlotToClipboard,
  downloadImageSlot,
  type ImageSlotItem,
} from '../lib/image-handoff';

interface ImageHandoffDrawerProps {
  slots: ImageSlotItem[];
  onClose: () => void;
  onNotify: (msg: string) => void;
}

/**
 * Non-blocking floating checklist opened after copying HTML with local image slots.
 * Supports one-click transparent PNG clipboard copy (Ctrl+V straight into WeChat!),
 * single/batch PNG export, and native drag-out fallback.
 */
export const ImageHandoffDrawer: React.FC<ImageHandoffDrawerProps> = ({
  slots,
  onClose,
  onNotify,
}) => {
  const [doneSet, setDoneSet] = useState<Set<number>>(() => new Set());
  const [busyIdx, setBusyIdx] = useState<number | null>(null);
  const [savingAll, setSavingAll] = useState(false);

  const handleCopy = async (slot: ImageSlotItem) => {
    setBusyIdx(slot.index);
    try {
      const result = await copyImageSlotToClipboard(slot);
      setDoneSet((prev) => new Set(prev).add(slot.index));
      if (result === 'gif_download') {
        onNotify(`GIF 动图已下载（${slot.code}-${slot.filename}），请上传至公众号动图库`);
      } else {
        onNotify(`已复制 [ 图 ${slot.code} ] 高清${slot.isSvg ? '透明 PNG' : '图片'}！选中公众号槽位 Ctrl+V 替换`);
      }
    } catch (err) {
      onNotify('复制图片失败：' + (err as Error).message);
    } finally {
      setBusyIdx(null);
    }
  };

  const handleDownloadOne = async (slot: ImageSlotItem) => {
    try {
      await downloadImageSlot(slot);
      setDoneSet((prev) => new Set(prev).add(slot.index));
      onNotify(`已另存 [ 图 ${slot.code} ]`);
    } catch (err) {
      onNotify('另存失败：' + (err as Error).message);
    }
  };

  const handleDownloadAll = async () => {
    setSavingAll(true);
    try {
      for (const slot of slots) {
        await downloadImageSlot(slot);
        await new Promise((r) => window.setTimeout(r, 180));
      }
      setDoneSet(new Set(slots.map((s) => s.index)));
      onNotify(`已按顺序导出全部 ${slots.length} 张配图`);
    } catch (err) {
      onNotify('批量导出中断：' + (err as Error).message);
    } finally {
      setSavingAll(false);
    }
  };

  const handleDragStart = (e: React.DragEvent, slot: ImageSlotItem) => {
    // Allow dragging directly to desktop/folder in Chromium via DownloadURL
    const absUrl = new URL(slot.url, window.location.origin).href;
    const mime = slot.isSvg ? 'image/svg+xml' : slot.isGif ? 'image/gif' : 'image/png';
    e.dataTransfer.setData('DownloadURL', `${mime}:${slot.code}-${slot.filename}:${absUrl}`);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const doneCount = doneSet.size;

  return (
    <aside className="tw-handoff-drawer" aria-label="配图槽位清单">
      <div className="tw-handoff-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <ImageIcon size={14} color="var(--accent)" />
          <strong style={{ fontSize: 13 }}>配图槽位清单</strong>
          <span className="tw-handoff-count">
            {doneCount}/{slots.length}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            className="tw-btn tw-btn-subtle tw-btn-sm"
            style={{ height: 24, padding: '0 7px', fontSize: 11 }}
            disabled={savingAll}
            onClick={() => void handleDownloadAll()}
            title="按 01/02/03 编号全部另存为 PNG/原图"
          >
            <Download size={11} /> {savingAll ? '导出中…' : '全部另存'}
          </button>
          <button
            className="tw-btn tw-btn-subtle tw-btn-icon"
            style={{ height: 24, width: 24, border: 0 }}
            onClick={onClose}
            aria-label="收起配图清单"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <p className="tw-handoff-tip">
        公众号内已预留 <code>[ 图 01 ]</code> 等虚线槽位：点「复制图片」→ 选中槽位删除后 <strong>Ctrl+V</strong> 即可（透明 SVG 已自动转 2x 透明 PNG）。也可把缩略图拖到桌面后再上传素材库。
      </p>

      <div className="tw-handoff-list">
        {slots.map((slot) => {
          const isDone = doneSet.has(slot.index);
          const isBusy = busyIdx === slot.index;
          return (
            <div key={slot.index} className={`tw-handoff-row ${isDone ? 'is-done' : ''}`}>
              <div
                className="tw-handoff-thumb"
                draggable
                onDragStart={(e) => handleDragStart(e, slot)}
                title="可拖到桌面保存；最稳方式是点右侧「复制图片」后 Ctrl+V"
              >
                <img src={slot.url} alt={slot.filename} />
              </div>

              <div className="tw-handoff-info">
                <div className="tw-handoff-name-line">
                  <span className="tw-handoff-code">{slot.code}</span>
                  <span className="tw-handoff-name" title={slot.filename}>
                    {slot.filename}
                  </span>
                </div>
                <div className="tw-handoff-meta">
                  {slot.isSvg ? 'SVG → 2x 透明 PNG' : slot.isGif ? 'GIF 动图（点右侧下载）' : slot.ext.toUpperCase()}
                  {slot.hint ? ` · ${slot.hint}` : ''}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                <button
                  className={`tw-btn tw-btn-sm ${isDone ? 'tw-btn-subtle' : 'tw-btn-primary'}`}
                  style={{ height: 26, padding: '0 8px', fontSize: 11 }}
                  disabled={isBusy}
                  onClick={() => void handleCopy(slot)}
                >
                  {isDone ? (
                    <>
                      <Check size={11} /> 已处理
                    </>
                  ) : slot.isGif ? (
                    <>
                      <Download size={11} /> 下载
                    </>
                  ) : (
                    <>
                      <Copy size={11} /> {isBusy ? '处理…' : '复制图片'}
                    </>
                  )}
                </button>
                {!slot.isGif && (
                  <button
                    className="tw-btn tw-btn-subtle tw-btn-icon"
                    style={{ height: 26, width: 26 }}
                    onClick={() => void handleDownloadOne(slot)}
                    title={slot.isSvg ? '另存为 2x 透明 PNG' : '另存图片'}
                    aria-label={`另存图 ${slot.code}`}
                  >
                    <Download size={11} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
};
