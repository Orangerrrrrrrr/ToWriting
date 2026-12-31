import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, Images, Plus, Trash2, Upload, X } from 'lucide-react';
import { compileArticleToWechatHtml, type MaterialItem, type ThemeConfig } from '@towriting/core';
import { api, fileToDataUrl } from '../lib/api';
import { ModalShell } from './ModalShell';

interface GalleryComposerModalProps {
  activeTheme: ThemeConfig;
  imageMaterials: MaterialItem[];
  onClose: () => void;
  onInsert: (directive: string) => void;
  onRefreshMaterials: () => void;
  onNotify: (msg: string) => void;
}

type GalleryMode = 'swipe' | 'carousel' | 'expand';

function isLocalUrl(url: string): boolean {
  const s = url.trim();
  return Boolean(s && !/^https?:\/\//i.test(s) && !/^data:/i.test(s));
}

export const GalleryComposerModal: React.FC<GalleryComposerModalProps> = ({
  activeTheme,
  imageMaterials,
  onClose,
  onInsert,
  onRefreshMaterials,
  onNotify,
}) => {
  const [mode, setMode] = useState<GalleryMode>('swipe');
  const [urls, setUrls] = useState<string[]>(() => {
    const firstTwo = imageMaterials.filter((m) => m.url && !/\.svg$/i.test(m.url)).slice(0, 2);
    return firstTwo.map((m) => m.url!);
  });
  const [urlInput, setUrlInput] = useState('');
  const [ratio, setRatio] = useState('4:3');
  const [expandRatio, setExpandRatio] = useState('3:4');
  const [radius, setRadius] = useState(8);
  const [swipeWidth, setSwipeWidth] = useState(82);
  const [gap, setGap] = useState(10);
  const [intervalSec, setIntervalSec] = useState(3);
  const [labelText, setLabelText] = useState('点击展开查看完整内容 ↓');
  const [hintText, setHintText] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const directive = useMemo(() => {
    const clean = urls.map((u) => u.trim()).filter(Boolean);
    if (!clean.length) return '';
    if (mode === 'swipe') {
      const params = [`w=${swipeWidth}%`, `gap=${gap}`, `ratio=${ratio}`, `r=${radius}`];
      if (hintText.trim()) params.push(`hint=${hintText.trim()}`);
      return `:::swipe[${[...clean, ...params].join('|')}]:::`;
    }
    if (mode === 'carousel') {
      const params = [`interval=${intervalSec}`, `ratio=${ratio}`, `r=${radius}`];
      if (hintText.trim()) params.push(`caption=${hintText.trim()}`);
      return `:::carousel[${[...clean, ...params].join('|')}]:::`;
    }
    const params = [`ratio=${ratio}`, `eratio=${expandRatio}`, `r=${radius}`, `label=${labelText.trim() || '点击展开查看完整内容 ↓'}`];
    return `:::expand[${[...clean.slice(0, 2), ...params].join('|')}]:::`;
  }, [urls, mode, swipeWidth, gap, ratio, expandRatio, radius, intervalSec, labelText, hintText]);

  const previewHtml = useMemo(() => {
    if (!directive) return '';
    return compileArticleToWechatHtml(directive, [], {
      themeId: activeTheme.id,
      themeConfigOverride: activeTheme,
      showCover: false,
      showHeaderImage: false,
      showFooterImage: false,
      showIntroQuote: false,
      showToc: false,
      showSignature: false,
    }).html;
  }, [directive, activeTheme]);

  const hasLocal = urls.some(isLocalUrl);

  const handleAddUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    setUrls((prev) => [...prev, trimmed]);
    setUrlInput('');
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploading(true);
    try {
      const added: string[] = [];
      for (const file of files) {
        const dataUrl = await fileToDataUrl(file);
        const res = await api.uploadImageMaterial({
          themeId: 'common',
          name: file.name.replace(/\.[^.]+$/, ''),
          category: '正文配图',
          filename: file.name,
          dataUrl,
        });
        if (res.material.url) added.push(res.material.url);
      }
      setUrls((prev) => [...prev, ...added]);
      onRefreshMaterials();
      onNotify(`已上传 ${added.length} 张图片到互动图集`);
    } catch (err) {
      onNotify('上传失败：' + (err as Error).message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const moveItem = (idx: number, delta: -1 | 1) => {
    setUrls((prev) => {
      const next = [...prev];
      const target = idx + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleConfirm = () => {
    if (!directive) {
      onNotify('请先添加至少 1 张图片');
      return;
    }
    onInsert(`\n\n${directive}\n\n`);
    onNotify(
      mode === 'swipe'
        ? '已插入左右滑动多图（在编辑区已自动折叠为胶囊）'
        : mode === 'carousel'
          ? '已插入多图自动轮播 SVG 组件（预览区已自动播放）'
          : '已插入点击展开图片 SVG 组件（预览区可直接点击测试展开）'
    );
    onClose();
  };

  return (
    <ModalShell width={900} ariaLabel="互动图集与展开组件" onClose={onClose}>
      {(requestClose) => (
        <>
          <div className="tw-modal-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Images size={15} color="var(--accent)" />
                <strong style={{ fontSize: 15 }}>互动图集组件</strong>
              </div>
              <div className="tw-seg">
                <button
                  className={`tw-seg-btn ${mode === 'swipe' ? 'active' : ''}`}
                  onClick={() => {
                    setMode('swipe');
                    setRatio('4:3');
                  }}
                >
                  左右滑动多图
                </button>
                <button
                  className={`tw-seg-btn ${mode === 'carousel' ? 'active' : ''}`}
                  onClick={() => {
                    setMode('carousel');
                    setRatio('16:9');
                  }}
                >
                  多图自动轮播
                </button>
                <button
                  className={`tw-seg-btn ${mode === 'expand' ? 'active' : ''}`}
                  onClick={() => {
                    setMode('expand');
                    setRatio('16:9');
                  }}
                >
                  点击展开图片
                </button>
              </div>
            </div>
            <button
              className="tw-btn tw-btn-subtle tw-btn-icon"
              style={{ height: 28, width: 28 }}
              onClick={requestClose}
              aria-label="关闭"
            >
              <X size={14} />
            </button>
          </div>

          <div className="tw-modal-body">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, alignItems: 'start' }}>
              {/* 左侧配置 */}
              <div>
                <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                  <input
                    className="tw-input"
                    style={{ flex: 1, fontSize: 11.5 }}
                    placeholder="粘贴图片 URL（推荐微信 mmbiz.qpic.cn / HTTPS 链接）"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddUrl();
                    }}
                  />
                  <button className="tw-btn tw-btn-sm" onClick={handleAddUrl}>
                    <Plus size={12} /> 添加
                  </button>
                  <button
                    className="tw-btn tw-btn-subtle tw-btn-sm"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                  >
                    <Upload size={12} /> {uploading ? '上传中' : '本地图'}
                  </button>
                  <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={handleUpload} />
                </div>

                {/* 图片顺序清单（支持直接改 URL 换成微信链接） */}
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 4 }}>
                  {mode === 'expand'
                    ? '图片位（第 1 张为折叠封面，第 2 张为展开后大图；只放 1 张则展开同一张长图）'
                    : `已选图片（${urls.length} 张，可排序或直接替换成公网链接）`}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 150, overflowY: 'auto', marginBottom: 10 }}>
                  {urls.length === 0 ? (
                    <div style={{ padding: 14, textAlign: 'center', fontSize: 11.5, color: 'var(--ink-faint)', border: '1px dashed var(--rule)', borderRadius: 6 }}>
                      暂无图片，可从下方素材库点选、上传本地图或粘贴 URL
                    </div>
                  ) : (
                    urls.map((u, idx) => (
                      <div key={`${idx}-${u.slice(0, 12)}`} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        <img
                          src={u}
                          alt=""
                          style={{ width: 34, height: 26, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--rule)', flexShrink: 0, background: '#f4f4f5' }}
                        />
                        <input
                          className="tw-input"
                          style={{ flex: 1, height: 26, fontSize: 10.5, fontFamily: 'var(--font-mono)' }}
                          value={u}
                          onChange={(e) =>
                            setUrls((prev) => prev.map((item, i) => (i === idx ? e.target.value : item)))
                          }
                        />
                        <button className="tw-btn tw-btn-subtle tw-btn-icon" style={{ height: 24, width: 22 }} onClick={() => moveItem(idx, -1)} disabled={idx === 0}>
                          <ArrowUp size={11} />
                        </button>
                        <button className="tw-btn tw-btn-subtle tw-btn-icon" style={{ height: 24, width: 22 }} onClick={() => moveItem(idx, 1)} disabled={idx === urls.length - 1}>
                          <ArrowDown size={11} />
                        </button>
                        <button
                          className="tw-btn tw-btn-subtle tw-btn-icon"
                          style={{ height: 24, width: 22 }}
                          onClick={() => setUrls((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                {/* 素材库快速点选 */}
                {imageMaterials.length > 0 && (
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 10.5, color: 'var(--ink-muted)', marginBottom: 4 }}>从素材库快速点选添加：</div>
                    <div style={{ display: 'flex', gap: 5, overflowX: 'auto', paddingBottom: 4 }}>
                      {imageMaterials.slice(0, 12).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => m.url && setUrls((prev) => [...prev, m.url!])}
                          title={`添加「${m.name}」`}
                          style={{
                            width: 48,
                            height: 36,
                            padding: 0,
                            flexShrink: 0,
                            border: '1px solid var(--rule)',
                            borderRadius: 5,
                            overflow: 'hidden',
                            background: '#fff',
                            cursor: 'pointer',
                          }}
                        >
                          <img src={m.url} alt={m.name} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 参数 */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 8 }}>
                  <div className="tw-field" style={{ marginBottom: 0 }}>
                    <label>{mode === 'expand' ? '折叠比例' : '画幅比例'}</label>
                    <select className="tw-select" value={ratio} onChange={(e) => setRatio(e.target.value)}>
                      <option value="16:9">16:9 横屏</option>
                      <option value="4:3">4:3 经典</option>
                      <option value="1:1">1:1 方形</option>
                      <option value="3:4">3:4 竖版</option>
                    </select>
                  </div>
                  <div className="tw-field" style={{ marginBottom: 0 }}>
                    <label>圆角 (px)</label>
                    <input
                      type="number"
                      className="tw-input"
                      min={0}
                      max={24}
                      value={radius}
                      onChange={(e) => setRadius(Number(e.target.value) || 0)}
                    />
                  </div>
                  {mode === 'swipe' ? (
                    <div className="tw-field" style={{ marginBottom: 0 }}>
                      <label>单图宽 (%)</label>
                      <input
                        type="number"
                        className="tw-input"
                        min={50}
                        max={100}
                        value={swipeWidth}
                        onChange={(e) => setSwipeWidth(Number(e.target.value) || 82)}
                      />
                    </div>
                  ) : mode === 'carousel' ? (
                    <div className="tw-field" style={{ marginBottom: 0 }}>
                      <label>间隔 (秒)</label>
                      <input
                        type="number"
                        className="tw-input"
                        min={1.5}
                        max={12}
                        step={0.5}
                        value={intervalSec}
                        onChange={(e) => setIntervalSec(Number(e.target.value) || 3)}
                      />
                    </div>
                  ) : (
                    <div className="tw-field" style={{ marginBottom: 0 }}>
                      <label>展开比例</label>
                      <select className="tw-select" value={expandRatio} onChange={(e) => setExpandRatio(e.target.value)}>
                        <option value="4:3">4:3 中高</option>
                        <option value="1:1">1:1 方形</option>
                        <option value="3:4">3:4 竖长</option>
                        <option value="9:16">9:16 长图</option>
                      </select>
                    </div>
                  )}
                </div>

                {mode === 'swipe' ? (
                  <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: 8 }}>
                    <div className="tw-field" style={{ marginBottom: 0 }}>
                      <label>图间距 (px)</label>
                      <input
                        type="number"
                        className="tw-input"
                        min={4}
                        max={28}
                        value={gap}
                        onChange={(e) => setGap(Number(e.target.value) || 10)}
                      />
                    </div>
                    <div className="tw-field" style={{ marginBottom: 0 }}>
                      <label>底部滑动提示（留空用默认）</label>
                      <input
                        className="tw-input"
                        placeholder="← 左右滑动查看全部 →"
                        value={hintText}
                        onChange={(e) => setHintText(e.target.value)}
                      />
                    </div>
                  </div>
                ) : mode === 'carousel' ? (
                  <div className="tw-field" style={{ marginBottom: 0 }}>
                    <label>图注说明（留空用默认）</label>
                    <input
                      className="tw-input"
                      placeholder="自动轮播 · 每 3 秒切换"
                      value={hintText}
                      onChange={(e) => setHintText(e.target.value)}
                    />
                  </div>
                ) : (
                  <div className="tw-field" style={{ marginBottom: 0 }}>
                    <label>展开按钮文字</label>
                    <input
                      className="tw-input"
                      value={labelText}
                      onChange={(e) => setLabelText(e.target.value)}
                    />
                  </div>
                )}
              </div>

              {/* 右侧真实互动预览 */}
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6 }}>
                  实时互动预览（{mode === 'swipe' ? '可直接横向滚动' : mode === 'carousel' ? '已自动轮播' : '可直接点击展开测试'}）
                </div>
                <div
                  style={{
                    border: '1px solid var(--rule-strong)',
                    borderRadius: 10,
                    background: '#FFFFFF',
                    padding: '6px 0',
                    minHeight: 210,
                    maxHeight: 360,
                    overflowY: 'auto',
                  }}
                >
                  {previewHtml ? (
                    <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
                  ) : (
                    <div style={{ padding: '72px 16px', textAlign: 'center', fontSize: 12, color: 'var(--ink-faint)' }}>
                      请先添加图片即可实时预览效果
                    </div>
                  )}
                </div>

                {hasLocal && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: '8px 10px',
                      borderRadius: 6,
                      background: 'var(--warn-soft)',
                      border: '1px solid #FDE68A',
                      color: 'var(--warn)',
                      fontSize: 11.5,
                      lineHeight: 1.55,
                    }}
                  >
                    <AlertTriangle size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                    当前包含本地 <code>/media/</code> 图片，预览正常；<strong>发到公众号前</strong>，请把图片上传至微信素材库并替换上面的 URL（<code>左右滑动</code> 也可走配图槽位清单替换）。
                  </div>
                )}
                {mode !== 'swipe' && (
                  <div style={{ marginTop: 6, fontSize: 11, color: 'var(--ink-muted)', lineHeight: 1.55 }}>
                    <strong>粘贴提示：</strong>自动轮播与点击展开使用微信规范内联 <code>&lt;svg&gt;</code> SMIL 动画（零 JS）。如直接 Ctrl+V 后动画被微信编辑器过滤，点顶栏复制下拉菜单里的「<strong>复制纯 &lt;section&gt; 源码</strong>」，贴进 135 编辑器或公众号 SVG 源码模式即可完整保留互动。
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="tw-modal-footer">
            <button className="tw-btn tw-btn-subtle" onClick={requestClose}>
              取消
            </button>
            <button className="tw-btn tw-btn-primary" disabled={!directive} onClick={handleConfirm}>
              一键插入到正文
            </button>
          </div>
        </>
      )}
    </ModalShell>
  );
};
