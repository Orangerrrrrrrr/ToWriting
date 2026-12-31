import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { AnnotationItem } from '@towriting/core';

interface InlineStyleControlsProps {
  ann: AnnotationItem;
  onUpdate: (patch: Partial<AnnotationItem>) => void;
  compact?: boolean;
}

export const BG_SWATCHES = [
  { label: '纯白', color: '#FFFFFF' },
  { label: '暖米', color: '#FAF3E3' },
  { label: '浅杏', color: '#FFEDD5' },
  { label: '淡黄', color: '#FEF3C7' },
  { label: '鼠尾草', color: '#E3EFE9' },
  { label: '浅青', color: '#CCFBF1' },
  { label: '雾蓝', color: '#DBEAFE' },
  { label: '薰衣草', color: '#EDE9FE' },
  { label: '浅粉', color: '#FCE7F3' },
  { label: '柔桃', color: '#FFE4E6' },
  { label: '浅灰', color: '#F4F4F5' },
  { label: '深墨黑', color: '#18181B' },
];

export const TEXT_SWATCHES = [
  { label: '炭黑', color: '#18181B' },
  { label: '墨灰', color: '#52525B' },
  { label: '森绿', color: '#2D6E56' },
  { label: '冷青', color: '#0F766E' },
  { label: '深靛', color: '#1E3A8A' },
  { label: '克莱因', color: '#2546F0' },
  { label: '暗绛', color: '#9F1239' },
  { label: '绯红', color: '#DC2626' },
  { label: '暖铜', color: '#B45309' },
  { label: '琥珀', color: '#D97706' },
  { label: '靛紫', color: '#6D28D9' },
  { label: '纯白', color: '#FFFFFF' },
];

const FONT_SIZE_PRESETS = [13, 15, 17, 20, 24];

/**
 * Compact, WeChat-safe inline typography controls shared between
 * the Editor annotation popover and the RightPane diagnostic cards.
 */
export const InlineStyleControls: React.FC<InlineStyleControlsProps> = ({
  ann,
  onUpdate,
  compact = false,
}) => {
  const hasAny =
    Boolean(ann.customBg) ||
    Boolean(ann.customColor) ||
    typeof ann.customFontSize === 'number' ||
    typeof ann.customBold === 'boolean' ||
    typeof ann.customItalic === 'boolean' ||
    typeof ann.customUnderline === 'boolean' ||
    typeof ann.customLetterSpacing === 'number' ||
    ann.customLabel !== undefined;

  const isBlockCard = ann.styleVariant === 'quote_card' || ann.styleVariant === 'conflict_callout';
  const defaultCardLabel = ann.styleVariant === 'conflict_callout' ? '转折 · 冲突' : 'HIGHLIGHT · 金句';
  const curSize = typeof ann.customFontSize === 'number' ? ann.customFontSize : 15;
  const swSize = compact ? 15 : 17;

  const stepSize = (delta: number) => {
    const next = Math.min(32, Math.max(11, curSize + delta));
    onUpdate({ customFontSize: next, enabledForLayout: true });
  };

  return (
    <div
      style={{
        marginTop: 8,
        paddingTop: 8,
        borderTop: '1px solid var(--rule-soft)',
        display: 'flex',
        flexDirection: 'column',
        gap: 7,
      }}
    >
      {/* 字号 + B / I / U */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
          <span style={{ fontSize: 10.5, color: 'var(--ink-muted)', marginRight: 2 }}>字号</span>
          <button
            className="tw-btn tw-btn-subtle tw-btn-sm"
            style={{ height: 22, width: 22, padding: 0, fontSize: 12 }}
            onClick={() => stepSize(-1)}
            title="减小字号"
          >
            −
          </button>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              minWidth: 34,
              textAlign: 'center',
              color: typeof ann.customFontSize === 'number' ? 'var(--accent)' : 'var(--ink-muted)',
              fontWeight: typeof ann.customFontSize === 'number' ? 700 : 500,
            }}
          >
            {typeof ann.customFontSize === 'number' ? `${ann.customFontSize}px` : '默认'}
          </span>
          <button
            className="tw-btn tw-btn-subtle tw-btn-sm"
            style={{ height: 22, width: 22, padding: 0, fontSize: 12 }}
            onClick={() => stepSize(1)}
            title="增大字号"
          >
            +
          </button>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
          <button
            className={`tw-btn tw-btn-sm ${ann.customBold === true ? 'tw-btn-primary' : 'tw-btn-subtle'}`}
            style={{ height: 22, width: 24, padding: 0, fontWeight: 800, fontSize: 11.5 }}
            onClick={() =>
              onUpdate({ customBold: ann.customBold === true ? undefined : true, enabledForLayout: true })
            }
            title="加粗"
          >
            B
          </button>
          <button
            className={`tw-btn tw-btn-sm ${ann.customItalic === true ? 'tw-btn-primary' : 'tw-btn-subtle'}`}
            style={{ height: 22, width: 24, padding: 0, fontStyle: 'italic', fontFamily: 'Georgia, serif', fontSize: 11.5 }}
            onClick={() =>
              onUpdate({ customItalic: ann.customItalic === true ? undefined : true, enabledForLayout: true })
            }
            title="斜体"
          >
            I
          </button>
          <button
            className={`tw-btn tw-btn-sm ${ann.customUnderline === true ? 'tw-btn-primary' : 'tw-btn-subtle'}`}
            style={{ height: 22, width: 24, padding: 0, textDecoration: 'underline', fontSize: 11.5 }}
            onClick={() =>
              onUpdate({
                customUnderline: ann.customUnderline === true ? undefined : true,
                enabledForLayout: true,
              })
            }
            title="下划线"
          >
            U
          </button>
        </div>
      </div>

      {/* 常用字号预设 + 字间距 */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 5, flexWrap: 'wrap' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
          {FONT_SIZE_PRESETS.map((sz) => (
            <button
              key={sz}
              className={`tw-cat-chip ${ann.customFontSize === sz ? 'active' : ''}`}
              style={{ height: 20, padding: '0 5px', fontSize: 10, fontFamily: 'var(--font-mono)' }}
              onClick={() =>
                onUpdate({
                  customFontSize: ann.customFontSize === sz ? undefined : sz,
                  enabledForLayout: true,
                })
              }
            >
              {sz}
            </button>
          ))}
        </div>
        <select
          className="tw-select"
          style={{ width: 78, height: 21, padding: '0 4px', fontSize: 10.5 }}
          value={typeof ann.customLetterSpacing === 'number' ? String(ann.customLetterSpacing) : ''}
          onChange={(e) =>
            onUpdate({
              customLetterSpacing: e.target.value === '' ? undefined : Number(e.target.value),
              enabledForLayout: true,
            })
          }
          title="字间距"
        >
          <option value="">间距默认</option>
          <option value="0.5">0.5px</option>
          <option value="1">1px</option>
          <option value="2">2px</option>
          <option value="3">3px</option>
        </select>
      </div>

      {/* 块级卡片眉标文字编辑（仅 quote_card / conflict_callout 显示） */}
      {isBlockCard && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ fontSize: 10.5, color: 'var(--ink-muted)', width: 28, flexShrink: 0 }}>标签</span>
          <input
            className="tw-input"
            style={{ flex: 1, height: 24, padding: '1px 7px', fontSize: 11 }}
            placeholder={ann.customLabel === '' ? '已隐藏（输入文字恢复）' : defaultCardLabel}
            value={ann.customLabel ?? ''}
            onChange={(e) => onUpdate({ customLabel: e.target.value, enabledForLayout: true })}
          />
          <button
            type="button"
            className={`tw-btn tw-btn-sm ${ann.customLabel === '' ? 'tw-btn-primary' : 'tw-btn-subtle'}`}
            style={{ height: 24, padding: '0 6px', fontSize: 10, flexShrink: 0 }}
            onClick={() =>
              onUpdate({
                customLabel: ann.customLabel === '' ? undefined : '',
                enabledForLayout: true,
              })
            }
            title={ann.customLabel === '' ? '恢复默认标签文字' : '隐藏此卡片标签'}
          >
            {ann.customLabel === '' ? '显示' : '隐藏'}
          </button>
        </div>
      )}

      {/* 文字色 */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 4 }}>
        <span style={{ fontSize: 10.5, color: 'var(--ink-muted)', width: 28, flexShrink: 0, paddingTop: 2 }}>文字</span>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexWrap: 'wrap' }}>
            {TEXT_SWATCHES.map((sw) => (
              <button
                key={sw.color}
                title={`${sw.label} ${sw.color}`}
                onClick={() =>
                  onUpdate({
                    customColor: ann.customColor === sw.color ? undefined : sw.color,
                    enabledForLayout: true,
                  })
                }
                style={{
                  width: swSize,
                  height: swSize,
                  borderRadius: 4,
                  background: sw.color,
                  border: ann.customColor === sw.color ? '2px solid var(--accent)' : '1px solid rgba(24,24,27,0.2)',
                  cursor: 'pointer',
                  padding: 0,
                }}
              />
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <input
              type="color"
              value={/^#[0-9a-fA-F]{6}$/.test(ann.customColor || '') ? ann.customColor : '#18181B'}
              onChange={(e) => onUpdate({ customColor: e.target.value, enabledForLayout: true })}
              title="自定义文字色"
              style={{ width: 22, height: 20, padding: 0, border: '1px solid var(--rule)', borderRadius: 3, cursor: 'pointer', background: 'none' }}
            />
            <input
              className="tw-input"
              style={{ width: 72, height: 20, padding: '0 5px', fontSize: 10, fontFamily: 'var(--font-mono)' }}
              placeholder="#HEX"
              value={ann.customColor || ''}
              onChange={(e) => onUpdate({ customColor: e.target.value || undefined, enabledForLayout: true })}
            />
            {ann.customColor && (
              <button
                type="button"
                className="tw-btn tw-btn-subtle tw-btn-sm"
                style={{ height: 20, padding: '0 4px', fontSize: 10, border: 0 }}
                onClick={() => onUpdate({ customColor: undefined })}
                title="清除文字色"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 底色 */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 4 }}>
        <span style={{ fontSize: 10.5, color: 'var(--ink-muted)', width: 28, flexShrink: 0, paddingTop: 2 }}>底色</span>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexWrap: 'wrap' }}>
            {BG_SWATCHES.map((sw) => (
              <button
                key={sw.color}
                title={`${sw.label} ${sw.color}`}
                onClick={() =>
                  onUpdate({
                    customBg: ann.customBg === sw.color ? undefined : sw.color,
                    enabledForLayout: true,
                  })
                }
                style={{
                  width: swSize,
                  height: swSize,
                  borderRadius: 4,
                  background: sw.color,
                  border: ann.customBg === sw.color ? '2px solid var(--ink)' : '1px solid rgba(24,24,27,0.2)',
                  cursor: 'pointer',
                  padding: 0,
                }}
              />
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <input
              type="color"
              value={/^#[0-9a-fA-F]{6}$/.test(ann.customBg || '') ? ann.customBg : '#FEF3C7'}
              onChange={(e) => onUpdate({ customBg: e.target.value, enabledForLayout: true })}
              title="自定义底色"
              style={{ width: 22, height: 20, padding: 0, border: '1px solid var(--rule)', borderRadius: 3, cursor: 'pointer', background: 'none' }}
            />
            <input
              className="tw-input"
              style={{ width: 72, height: 20, padding: '0 5px', fontSize: 10, fontFamily: 'var(--font-mono)' }}
              placeholder="#HEX"
              value={ann.customBg || ''}
              onChange={(e) => onUpdate({ customBg: e.target.value || undefined, enabledForLayout: true })}
            />
            {ann.customBg && (
              <button
                type="button"
                className="tw-btn tw-btn-subtle tw-btn-sm"
                style={{ height: 20, padding: '0 4px', fontSize: 10, border: 0 }}
                onClick={() => onUpdate({ customBg: undefined })}
                title="清除底色"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      {hasAny && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            className="tw-btn tw-btn-subtle tw-btn-sm"
            style={{ height: 20, padding: '0 6px', fontSize: 10, border: 0 }}
            onClick={() =>
              onUpdate({
                customBg: undefined,
                customColor: undefined,
                customFontSize: undefined,
                customBold: undefined,
                customItalic: undefined,
                customUnderline: undefined,
                customLetterSpacing: undefined,
                customLabel: undefined,
              })
            }
          >
            <RotateCcw size={10} /> 恢复默认样式
          </button>
        </div>
      )}
    </div>
  );
};
