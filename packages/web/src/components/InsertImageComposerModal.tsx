import React, { useState } from 'react';
import { X } from 'lucide-react';
import { ModalShell } from './ModalShell';
import type { MaterialItem } from '@towriting/core';

interface InsertImageComposerModalProps {
  item: MaterialItem;
  allImages: MaterialItem[];
  onClose: () => void;
  onInsert: (directive: string) => void;
}

type LayoutMode = 'single' | 'surround_tb' | 'surround_lr';

export const InsertImageComposerModal: React.FC<InsertImageComposerModalProps> = ({
  item,
  allImages,
  onClose,
  onInsert,
}) => {
  const initialMode: LayoutMode =
    item.category === '包围装饰' ? 'surround_lr' : item.category === '透明线条' ? 'surround_tb' : 'single';
  const [mode, setMode] = useState<LayoutMode>(initialMode);
  const [widthPct, setWidthPct] = useState(item.category === '表情贴纸' ? 22 : item.category === '透明线条' ? 76 : 100);
  const [sidePx, setSidePx] = useState(28);
  const [align, setAlign] = useState<'left' | 'center' | 'right'>('center');
  const [marginY, setMarginY] = useState(18);
  const [caption, setCaption] = useState('');
  const [text, setText] = useState('写在这里的文字会被透明装饰线条优雅包围');
  const [pairUrl, setPairUrl] = useState(item.url || '');

  const mainUrl = item.url || '';

  const handleConfirm = () => {
    if (!mainUrl) return;
    if (mode === 'single') {
      const parts = [mainUrl, `width=${widthPct}%`, `align=${align}`, `mt=${marginY}`, `mb=${marginY}`];
      if (caption.trim()) parts.push(`caption=${caption.trim()}`);
      onInsert(`\n\n:::img[${parts.join('|')}]:::\n\n`);
    } else if (mode === 'surround_tb') {
      const top = mainUrl;
      const bottom = pairUrl || mainUrl;
      onInsert(
        `\n\n:::surround[top=${top}|bottom=${bottom}|w=${widthPct}%|align=${align}|mt=${marginY}|mb=${marginY}]\n${text.trim() || '这里填写居中强调的文字'}\n:::\n\n`
      );
    } else {
      const left = mainUrl;
      const right = pairUrl || mainUrl;
      onInsert(
        `\n\n:::surround[left=${left}|right=${right}|w=${sidePx}px|align=${align}|mt=${marginY}|mb=${marginY}]\n${text.trim() || '这里填写左右包围的文字'}\n:::\n\n`
      );
    }
    onClose();
  };

  return (
    <ModalShell width={620} ariaLabel={`自定义排版插入 · ${item.name}`} onClose={onClose}>
      {(requestClose) => (
        <>
        <div className="tw-modal-header">
          <strong style={{ fontSize: 14.5 }}>自定义排版插入 · {item.name}</strong>
          <button className="tw-btn tw-btn-subtle tw-btn-icon" style={{ height: 28, width: 28 }} onClick={requestClose} aria-label="关闭">
            <X size={14} />
          </button>
        </div>

        <div className="tw-modal-body">
          <div className="tw-seg" style={{ width: '100%', marginBottom: 12 }}>
            <button
              className={`tw-seg-btn ${mode === 'single' ? 'active' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => setMode('single')}
            >
              独立图片 / 线条
            </button>
            <button
              className={`tw-seg-btn ${mode === 'surround_tb' ? 'active' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => setMode('surround_tb')}
            >
              上下夹击文字
            </button>
            <button
              className={`tw-seg-btn ${mode === 'surround_lr' ? 'active' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => setMode('surround_lr')}
            >
              左右包围文字
            </button>
          </div>

          {/* 实时微信安全预览 */}
          <div
            style={{
              border: '1px solid var(--rule)',
              borderRadius: 6,
              background: '#FFFFFF',
              padding: '20px 18px',
              marginBottom: 14,
              minHeight: 110,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {mode === 'single' && (
              <div style={{ width: '100%', textAlign: align }}>
                <img
                  src={mainUrl}
                  alt=""
                  style={{
                    width: `${widthPct}%`,
                    maxWidth: '100%',
                    height: 'auto',
                    display: 'block',
                    margin: align === 'left' ? '0 auto 0 0' : align === 'right' ? '0 0 0 auto' : '0 auto',
                  }}
                />
                {caption && (
                  <p style={{ margin: '6px 0 0', fontSize: 12, color: '#6B7280', textAlign: align }}>{caption}</p>
                )}
              </div>
            )}
            {mode === 'surround_tb' && (
              <div style={{ width: '100%', textAlign: align }}>
                <img
                  src={mainUrl}
                  alt=""
                  style={{
                    width: `${widthPct}%`,
                    maxWidth: '100%',
                    display: 'block',
                    margin: align === 'left' ? '0 auto 8px 0' : align === 'right' ? '0 0 8px auto' : '0 auto 8px',
                  }}
                />
                <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: '#18181B', lineHeight: 1.8 }}>{text}</p>
                <img
                  src={pairUrl || mainUrl}
                  alt=""
                  style={{
                    width: `${widthPct}%`,
                    maxWidth: '100%',
                    display: 'block',
                    margin: align === 'left' ? '8px auto 0 0' : align === 'right' ? '8px 0 0 auto' : '8px auto 0',
                  }}
                />
              </div>
            )}
            {mode === 'surround_lr' && (
              <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
                <img src={mainUrl} alt="" style={{ width: sidePx, height: 'auto', flexShrink: 0 }} />
                <p style={{ flex: 1, margin: 0, fontSize: 15, fontWeight: 600, color: '#18181B', textAlign: align, lineHeight: 1.8 }}>
                  {text}
                </p>
                <img src={pairUrl || mainUrl} alt="" style={{ width: sidePx, height: 'auto', flexShrink: 0 }} />
              </div>
            )}
          </div>

          {mode !== 'single' && (
            <>
              <div className="tw-field">
                <label>被包围的文字</label>
                <textarea
                  className="tw-textarea"
                  style={{ minHeight: 54, fontSize: 12.5 }}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </div>
              <div className="tw-field">
                <label>{mode === 'surround_tb' ? '下侧配套线条图（默认复用同一张）' : '右侧配套角标/括弧（可另选）'}</label>
                <select className="tw-select" value={pairUrl} onChange={(e) => setPairUrl(e.target.value)}>
                  {allImages.map((img) => (
                    <option key={`${img.themeId}/${img.id}`} value={img.url || ''}>
                      {img.category} · {img.name}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {mode === 'single' && (
            <div className="tw-field">
              <label>可选图注（留空不显示，绝不自动显示文件名）</label>
              <input
                className="tw-input"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="例如：图 1 · 瑞利散射示意"
              />
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                <span>{mode === 'surround_lr' ? '两侧装饰宽度' : '图片/线条宽度'}</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5 }}>
                  {mode === 'surround_lr' ? `${sidePx}px` : `${widthPct}%`}
                </span>
              </div>
              {mode === 'surround_lr' ? (
                <input
                  type="range"
                  min={14}
                  max={64}
                  step={2}
                  value={sidePx}
                  onChange={(e) => setSidePx(Number(e.target.value))}
                  style={{ width: '100%', accentColor: 'var(--klein)' }}
                />
              ) : (
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={2}
                  value={widthPct}
                  onChange={(e) => setWidthPct(Number(e.target.value))}
                  style={{ width: '100%', accentColor: 'var(--klein)' }}
                />
              )}
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                <span>上下留白间距</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5 }}>{marginY}px</span>
              </div>
              <input
                type="range"
                min={4}
                max={48}
                step={2}
                value={marginY}
                onChange={(e) => setMarginY(Number(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--klein)' }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 12 }}>
            <span>对齐：</span>
            {(['left', 'center', 'right'] as const).map((a) => (
              <button
                key={a}
                className={`tw-cat-chip ${align === a ? 'active' : ''}`}
                onClick={() => setAlign(a)}
              >
                {a === 'left' ? '左对齐' : a === 'center' ? '居中' : '右对齐'}
              </button>
            ))}
          </div>
          <p style={{ margin: '10px 0 0', fontSize: 11, color: 'var(--ink-muted)', lineHeight: 1.5 }}>
            安全保障：自动编译为纯 &lt;section&gt; / display:flex 结构，绝不使用微信会剥离的 position:absolute 或 float。
          </p>
        </div>

        <div className="tw-modal-footer">
          <button className="tw-btn tw-btn-subtle" onClick={requestClose}>
            取消
          </button>
          <button className="tw-btn tw-btn-primary" onClick={handleConfirm}>
            插入到光标处
          </button>
        </div>
        </>
      )}
    </ModalShell>
  );
};
