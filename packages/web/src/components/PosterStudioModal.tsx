import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Download,
  Image as ImageIcon,
  Layers,
  Palette,
  Plus,
  QrCode,
  Sparkles,
  Type,
  Upload,
  X,
} from 'lucide-react';
import type { ThemeConfig } from '@towriting/core';
import { ModalShell } from './ModalShell';
import { api, fileToDataUrl } from '../lib/api';

type StudioTemplate = 'wordart' | 'header' | 'footer' | 'quote' | 'stamp';
type ArtPreset = 'street' | 'pop' | 'orbit' | 'overlay' | 'candy' | 'bay';
type HeaderLayout = 'masthead' | 'editorial_split' | 'poster_center' | 'film_frame' | 'oriental_scroll' | 'vintage_ticket';
type FooterLayout = 'receipt' | 'minimal_rule' | 'qr_split' | 'triple_cta' | 'stamp_sign';
type QuoteLayout = 'classic_frame' | 'polaroid' | 'minimal_type' | 'vertical_ink';
type StampLayout = 'square_seal' | 'round_postmark' | 'pill_badge' | 'ticket_tag';
type BgPreset = 'transparent' | 'dark' | 'paper' | 'white' | 'soft' | 'gradient' | 'custom' | 'image';
type TexturePreset = 'none' | 'dots' | 'grid' | 'lines' | 'grain';
type ParamTab = 'layout' | 'bg' | 'type';

interface PosterStudioModalProps {
  activeTheme: ThemeConfig;
  defaultTitle: string;
  initialBgImage?: string;
  initialTpl?: StudioTemplate;
  onClose: () => void;
  onSavedMaterial: () => void;
  onInsertMarkdown: (md: string) => void;
  onSetHeaderImage: (url: string, name: string) => void;
  onSetFooterImage: (url: string, name: string) => void;
  onNotify: (msg: string) => void;
}

const TEMPLATE_META: Record<StudioTemplate, { label: string; w: number; h: number; category: string }> = {
  header: { label: '首图封面', w: 900, h: 383, category: '首图封面' },
  footer: { label: '尾图落款', w: 900, h: 240, category: '尾图落款' },
  quote: { label: '金句海报', w: 720, h: 960, category: '正文配图' },
  wordart: { label: '海报艺术字', w: 840, h: 320, category: '艺术字' },
  stamp: { label: '印章角标', w: 400, h: 400, category: '印章角标' },
};

const RATIO_PRESETS = [
  { label: '2.35:1 公众号首图', w: 900, h: 383 },
  { label: '16:9 横屏封面', w: 960, h: 540 },
  { label: '900×240 尾图', w: 900, h: 240 },
  { label: '3:4 竖版金句', w: 720, h: 960 },
  { label: '1:1 方形贴纸', w: 600, h: 600 },
];

const HEADER_LAYOUTS: Array<{ id: HeaderLayout; name: string }> = [
  { id: 'masthead', name: '报刊通栏' },
  { id: 'editorial_split', name: '分栏几何' },
  { id: 'poster_center', name: '海报居中' },
  { id: 'film_frame', name: '胶片画幅' },
  { id: 'oriental_scroll', name: '宣纸竖题' },
  { id: 'vintage_ticket', name: '复古票据' },
];

const FOOTER_LAYOUTS: Array<{ id: FooterLayout; name: string }> = [
  { id: 'receipt', name: '读者回执' },
  { id: 'minimal_rule', name: '极简细线' },
  { id: 'qr_split', name: '左文右码' },
  { id: 'triple_cta', name: '三连胶囊' },
  { id: 'stamp_sign', name: '印章署名' },
];

const QUOTE_LAYOUTS: Array<{ id: QuoteLayout; name: string }> = [
  { id: 'classic_frame', name: '典雅细框' },
  { id: 'polaroid', name: '拍立得白边' },
  { id: 'minimal_type', name: '报刊大字' },
  { id: 'vertical_ink', name: '竖排留白' },
];

const STAMP_LAYOUTS: Array<{ id: StampLayout; name: string }> = [
  { id: 'square_seal', name: '朱红方印' },
  { id: 'round_postmark', name: '复古邮戳' },
  { id: 'pill_badge', name: '几何胶囊' },
  { id: 'ticket_tag', name: '刊号票签' },
];

const ART_PRESETS: Array<{
  id: ArtPreset;
  name: string;
  text: string;
  accent: string;
  stroke: string;
  shadow: string;
  bg: BgPreset;
  skew: number;
  bounce: number;
  strokeW: number;
  shadowOff: number;
  topTag: string;
  subEn: string;
}> = [
  { id: 'street', name: '街头斜切', text: '#38BDF8', accent: '#94A3B8', stroke: '#0F172A', shadow: '#0EA5E9', bg: 'dark', skew: -16, bounce: 18, strokeW: 0, shadowOff: 6, topTag: '', subEn: 'Unbridled Street' },
  { id: 'pop', name: '撞色波普', text: '#FFFFFF', accent: '#FACC15', stroke: '#18181B', shadow: '#18181B', bg: 'dark', skew: -6, bounce: 68, strokeW: 5, shadowOff: 6, topTag: 'FEATURE', subEn: 'NIGHT ESCAPE' },
  { id: 'orbit', name: '复古星轨', text: '#E0F7FA', accent: '#F472B6', stroke: '#1E293B', shadow: '#0F172A', bg: 'dark', skew: -8, bounce: 26, strokeW: 3, shadowOff: 4, topTag: '✦ 精选', subEn: 'AIRSHIP · 2026' },
  { id: 'overlay', name: '叠层手写', text: '#F06A5B', accent: '#FDE68A', stroke: '#18181B', shadow: '#7F1D1D', bg: 'dark', skew: -6, bounce: 42, strokeW: 0, shadowOff: 0, topTag: '', subEn: 'Quiet & Unforgettable' },
  { id: 'candy', name: '糖果块面', text: '#F9A8D4', accent: '#34D399', stroke: '#1E293B', shadow: '#BE185D', bg: 'dark', skew: 0, bounce: 12, strokeW: 6, shadowOff: 8, topTag: '/sù/', subEn: 'Hello Typography' },
  { id: 'bay', name: '刊物斜纹', text: '#F8FAFC', accent: '#86EFAC', stroke: '#18181B', shadow: '#334155', bg: 'dark', skew: -10, bounce: 8, strokeW: 0, shadowOff: 4, topTag: 'ISSUE', subEn: 'SPECIAL FEATURE' },
];

function drawFourPointStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx + r * 0.16, cy - r * 0.16, cx + r, cy);
  ctx.quadraticCurveTo(cx + r * 0.16, cy + r * 0.16, cx, cy + r);
  ctx.quadraticCurveTo(cx - r * 0.16, cy + r * 0.16, cx - r, cy);
  ctx.quadraticCurveTo(cx - r * 0.16, cy - r * 0.16, cx, cy - r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHatchedBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  for (let i = -h; i < w + h; i += 10) {
    ctx.beginPath();
    ctx.moveTo(x + i, y + h);
    ctx.lineTo(x + i + h * 0.85, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const result: string[] = [];
  for (const para of text.split('\n')) {
    if (!para.trim()) {
      result.push('');
      continue;
    }
    let line = '';
    for (const ch of para) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line) {
        result.push(line);
        line = ch;
      } else {
        line = test;
      }
    }
    if (line) result.push(line);
  }
  return result;
}

function drawTexture(ctx: CanvasRenderingContext2D, w: number, h: number, texture: TexturePreset, isDark: boolean) {
  if (texture === 'none') return;
  ctx.save();
  const color = isDark ? 'rgba(255,255,255,0.09)' : 'rgba(24,24,27,0.075)';
  if (texture === 'dots') {
    ctx.fillStyle = color;
    for (let y = 16; y < h; y += 26) {
      for (let x = 16; x < w; x += 26) {
        ctx.beginPath();
        ctx.arc(x, y, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (texture === 'grid') {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }
  } else if (texture === 'lines') {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    for (let y = 18; y < h; y += 22) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }
  } else if (texture === 'grain') {
    const step = 10;
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const seed = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const frac = seed - Math.floor(seed);
        if (frac > 0.68) {
          ctx.fillStyle = isDark ? `rgba(255,255,255,${(frac - 0.65) * 0.14})` : `rgba(24,24,27,${(frac - 0.65) * 0.1})`;
          ctx.fillRect(x, y, 2, 2);
        }
      }
    }
  }
  ctx.restore();
}

function drawCoverImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number) {
  const iw = img.naturalWidth || img.width || w;
  const ih = img.naturalHeight || img.height || h;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

function drawSeal(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, char: string, color: string, paperBg: string) {
  ctx.save();
  drawRoundedRect(ctx, cx - size / 2, cy - size / 2, size, size, Math.max(3, size * 0.08));
  ctx.fillStyle = color;
  ctx.fill();
  drawRoundedRect(ctx, cx - size / 2 + 4, cy - size / 2 + 4, size - 8, size - 8, Math.max(2, size * 0.05));
  ctx.strokeStyle = paperBg;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = paperBg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(size * 0.52)}px "Noto Serif SC", "Songti SC", Georgia, serif`;
  ctx.fillText((char || '阅').slice(0, 1), cx, cy + 1);
  ctx.restore();
}

export const PosterStudioModal: React.FC<PosterStudioModalProps> = ({
  activeTheme,
  defaultTitle,
  initialBgImage,
  initialTpl,
  onClose,
  onSavedMaterial,
  onInsertMarkdown,
  onSetHeaderImage,
  onSetFooterImage,
  onNotify,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bgFileRef = useRef<HTMLInputElement>(null);
  const qrFileRef = useRef<HTMLInputElement>(null);

  const [paramTab, setParamTab] = useState<ParamTab>('layout');
  const [tpl, setTpl] = useState<StudioTemplate>(initialTpl ?? (initialBgImage ? 'header' : 'header'));
  const [preset, setPreset] = useState<ArtPreset>('orbit');
  const [headerLayout, setHeaderLayout] = useState<HeaderLayout>('masthead');
  const [footerLayout, setFooterLayout] = useState<FooterLayout>('receipt');
  const [quoteLayout, setQuoteLayout] = useState<QuoteLayout>('classic_frame');
  const [stampLayout, setStampLayout] = useState<StampLayout>('square_seal');

  const [canvasW, setCanvasW] = useState(TEMPLATE_META[initialTpl ?? 'header'].w);
  const [canvasH, setCanvasH] = useState(TEMPLATE_META[initialTpl ?? 'header'].h);

  const [bg, setBg] = useState<BgPreset>(initialBgImage ? 'image' : 'paper');
  const [customBgColor, setCustomBgColor] = useState('#F4F4F1');
  const [gradStart, setGradStart] = useState(activeTheme.palette.primary);
  const [gradEnd, setGradEnd] = useState('#0F172A');
  const [gradAngle, setGradAngle] = useState(135);
  const [texture, setTexture] = useState<TexturePreset>('dots');
  const [cornerRadius, setCornerRadius] = useState(0);
  const [showBorder, setShowBorder] = useState(true);

  const [bgImageSrc, setBgImageSrc] = useState<string>(initialBgImage || '');
  const [bgImageEl, setBgImageEl] = useState<HTMLImageElement | null>(null);
  const [scrimOpacity, setScrimOpacity] = useState(0.32);

  const [qrImageSrc, setQrImageSrc] = useState<string>('');
  const [qrImageEl, setQrImageEl] = useState<HTMLImageElement | null>(null);

  const [title, setTitle] = useState((defaultTitle || '写给每一个认真思考的夜晚').slice(0, 36));
  const [topTag, setTopTag] = useState('ISSUE · 01');
  const [subtitle, setSubtitle] = useState('深度观察 · 2026');
  const [stampText, setStampText] = useState('阅');
  const [ctaText, setCtaText] = useState('点赞 · 在看 · 转发');

  const [fontStyle, setFontStyle] = useState<
    'TW-Pangmen' | 'TW-Kuaile' | 'TW-Wenyi' | 'TW-Muyao' | 'TW-Longzang' | 'serif' | 'sans'
  >('serif');
  const [enFont, setEnFont] = useState<'TW-Caveat' | 'TW-Bungee' | 'TW-Basteleur' | 'TW-SpaceGrotesk' | 'TW-Tektur'>(
    'TW-SpaceGrotesk'
  );
  const [fontReadyTick, setFontReadyTick] = useState(0);

  const [textColor, setTextColor] = useState(activeTheme.palette.title || '#111827');
  const [textFillMode, setTextFillMode] = useState<'solid' | 'gradient'>('solid');
  const [textGradEnd, setTextGradEnd] = useState(activeTheme.palette.primary);
  const [accentColor, setAccentColor] = useState(activeTheme.palette.primary);
  const [strokeColor, setStrokeColor] = useState('#1E293B');
  const [shadowColor, setShadowColor] = useState('#0F172A');

  const [align, setAlign] = useState<'left' | 'center' | 'right'>('center');
  const [writingDir, setWritingDir] = useState<'horizontal' | 'vertical'>('horizontal');
  const [fontSize, setFontSize] = useState(44);
  const [letterSpacing, setLetterSpacing] = useState(2);
  const [skewDeg, setSkewDeg] = useState(0);
  const [bounce, setBounce] = useState(18);
  const [strokeW, setStrokeW] = useState(0);
  const [shadowOff, setShadowOff] = useState(0);

  const [showShape, setShowShape] = useState(true);
  const [showStars, setShowStars] = useState(true);
  const [showOrbit, setShowOrbit] = useState(true);
  const [showRays, setShowRays] = useState(false);
  const [saving, setSaving] = useState(false);

  const meta = TEMPLATE_META[tpl];

  // Load background image when src changes
  useEffect(() => {
    if (!bgImageSrc) {
      setBgImageEl(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => setBgImageEl(img);
    img.onerror = () => setBgImageEl(null);
    img.src = bgImageSrc;
  }, [bgImageSrc]);

  // Load QR image when src changes
  useEffect(() => {
    if (!qrImageSrc) {
      setQrImageEl(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => setQrImageEl(img);
    img.onerror = () => setQrImageEl(null);
    img.src = qrImageSrc;
  }, [qrImageSrc]);

  const applyThemePalette = () => {
    setAccentColor(activeTheme.palette.primary);
    setTextColor(bg === 'dark' || bg === 'gradient' ? '#FFFFFF' : activeTheme.palette.title);
    setTextGradEnd(activeTheme.palette.primary);
    setGradStart(activeTheme.palette.primary);
    setGradEnd(activeTheme.palette.accent);
    setCustomBgColor(activeTheme.palette.surface);
    onNotify(`已同步「${activeTheme.name}」主题配色`);
  };

  const applyPreset = (id: ArtPreset) => {
    const p = ART_PRESETS.find((x) => x.id === id);
    if (!p) return;
    setPreset(id);
    setTextColor(p.text);
    setAccentColor(p.accent);
    setStrokeColor(p.stroke);
    setShadowColor(p.shadow);
    setSkewDeg(p.skew);
    setBounce(p.bounce);
    setStrokeW(p.strokeW);
    setShadowOff(p.shadowOff);
    setTopTag(p.topTag);
    setSubtitle(p.subEn);
    setShowShape(id === 'pop' || id === 'bay');
    setShowOrbit(id === 'orbit' || id === 'street');
    setShowStars(id === 'orbit' || id === 'candy');
    setShowRays(id === 'pop');
    if (id === 'street') { setFontStyle('TW-Pangmen'); setEnFont('TW-Tektur'); }
    else if (id === 'pop') { setFontStyle('TW-Kuaile'); setEnFont('TW-Bungee'); }
    else if (id === 'orbit') { setFontStyle('TW-Wenyi'); setEnFont('TW-SpaceGrotesk'); }
    else if (id === 'overlay') { setFontStyle('TW-Longzang'); setEnFont('TW-Caveat'); }
    else if (id === 'candy') { setFontStyle('TW-Kuaile'); setEnFont('TW-SpaceGrotesk'); }
    else if (id === 'bay') { setFontStyle('TW-Pangmen'); setEnFont('TW-Basteleur'); }
    if (bg !== 'transparent' && bg !== 'image') setBg(p.bg);
  };

  const handleSelectTpl = (next: StudioTemplate) => {
    setTpl(next);
    setCanvasW(TEMPLATE_META[next].w);
    setCanvasH(TEMPLATE_META[next].h);
    if (next === 'wordart') {
      setBg('transparent');
      setFontSize(92);
      setSkewDeg(-8);
      setBounce(24);
      setTitle((defaultTitle || '放肆思考').slice(0, 8));
      setTopTag('✦ 精选');
      setSubtitle('Night Notes · 2026');
    } else if (next === 'header') {
      if (!bgImageSrc) setBg('paper');
      setFontSize(44);
      setSkewDeg(0);
      setTitle(defaultTitle || '写给每一个认真思考的夜晚');
      setTopTag('ISSUE · 01');
      setSubtitle('深度观察 · 2026');
      setFontStyle('serif');
    } else if (next === 'footer') {
      setBg('paper');
      setFontSize(24);
      setSkewDeg(0);
      setTitle('感谢你读到这里，我们下篇见');
      setSubtitle('欢迎在留言区分享你的想法');
      setTopTag('READER RECEIPT');
      setFontStyle('serif');
    } else if (next === 'quote') {
      setBg('paper');
      setFontSize(36);
      setSkewDeg(0);
      setTitle(defaultTitle || '真正值得保留的，是那些在计划之外亲手摸到的毛边。');
      setSubtitle('—— 摘自本文');
      setTopTag('QUOTE');
      setFontStyle('serif');
    } else {
      setBg('transparent');
      setFontSize(48);
      setSkewDeg(0);
      setStampText('阅');
      setTopTag('EDITION');
      setSubtitle('2026');
      setTitle('精选');
      setAccentColor('#9E2A2B');
    }
  };

  useEffect(() => {
    let active = true;
    const loads: Promise<FontFace[]>[] = [];
    if (fontStyle.startsWith('TW-')) loads.push(document.fonts.load(`400 ${fontSize}px "${fontStyle}"`));
    if (enFont.startsWith('TW-')) loads.push(document.fonts.load(`400 28px "${enFont}"`));
    if (loads.length > 0) {
      void Promise.allSettled(loads).then(() => {
        if (active) setFontReadyTick((n) => n + 1);
      });
    }
    return () => { active = false; };
  }, [fontStyle, enFont, fontSize]);

  // Main Canvas renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = 2;
    canvas.width = canvasW * dpr;
    canvas.height = canvasH * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvasW, canvasH);

    // Clip corner radius
    if (cornerRadius > 0) {
      drawRoundedRect(ctx, 0, 0, canvasW, canvasH, cornerRadius);
      ctx.clip();
    }

    const isDark = bg === 'dark' || bg === 'gradient' || (bg === 'image' && scrimOpacity >= 0.35);
    const inkAuto = textColor;
    const mutedAuto = isDark ? 'rgba(248,250,252,0.72)' : '#64748B';
    const paperBase = bg === 'white' ? '#FFFFFF' : bg === 'paper' ? '#FAF6EE' : bg === 'soft' ? activeTheme.palette.primarySoft : customBgColor;

    // 1. Background
    if (bg === 'dark') {
      ctx.fillStyle = '#18181B';
      ctx.fillRect(0, 0, canvasW, canvasH);
    } else if (bg === 'white' || bg === 'paper' || bg === 'soft' || bg === 'custom') {
      ctx.fillStyle = paperBase;
      ctx.fillRect(0, 0, canvasW, canvasH);
    } else if (bg === 'gradient') {
      const rad = ((gradAngle - 90) * Math.PI) / 180;
      const cx = canvasW / 2;
      const cy = canvasH / 2;
      const len = Math.sqrt(canvasW * canvasW + canvasH * canvasH) / 2;
      const g = ctx.createLinearGradient(cx - Math.cos(rad) * len, cy - Math.sin(rad) * len, cx + Math.cos(rad) * len, cy + Math.sin(rad) * len);
      g.addColorStop(0, gradStart);
      g.addColorStop(1, gradEnd);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, canvasW, canvasH);
    } else if (bg === 'image') {
      if (bgImageEl) {
        drawCoverImage(ctx, bgImageEl, canvasW, canvasH);
      } else {
        ctx.fillStyle = '#F4F4F5';
        ctx.fillRect(0, 0, canvasW, canvasH);
      }
      if (scrimOpacity > 0) {
        ctx.fillStyle = `rgba(15,23,42,${scrimOpacity})`;
        ctx.fillRect(0, 0, canvasW, canvasH);
      }
    }

    if (bg !== 'transparent') {
      drawTexture(ctx, canvasW, canvasH, texture, isDark);
    }

    const fontFamily =
      fontStyle === 'serif'
        ? '"Noto Serif SC", "Songti SC", "STSong", Georgia, serif'
        : fontStyle === 'sans'
          ? '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'
          : `"${fontStyle}", "PingFang SC", "Microsoft YaHei", sans-serif`;
    const latinFamily = `"${enFont}", Georgia, sans-serif`;

    const makeTextFill = (x0: number, y0: number, x1: number, y1: number) => {
      if (textFillMode === 'gradient') {
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, inkAuto);
        g.addColorStop(1, textGradEnd);
        return g;
      }
      return inkAuto;
    };

    // ================= 1. STAMP / BADGE =================
    if (tpl === 'stamp') {
      const cx = canvasW / 2;
      const cy = canvasH / 2;
      const c = accentColor;
      if (stampLayout === 'square_seal') {
        const s = Math.min(canvasW, canvasH) * 0.66;
        drawSeal(ctx, cx, cy, s, stampText || title || '阅', c, '#FAF6EE');
      } else if (stampLayout === 'round_postmark') {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-0.18);
        const r = Math.min(canvasW, canvasH) * 0.36;
        ctx.strokeStyle = c;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, r - 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = c;
        ctx.textAlign = 'center';
        ctx.font = `700 22px ${latinFamily}`;
        ctx.fillText((topTag || 'CERTIFIED').toUpperCase(), 0, -r * 0.38);
        ctx.font = `900 ${Math.round(fontSize * 1.1)}px ${fontFamily}`;
        ctx.fillText((stampText || title || '已阅').slice(0, 4), 0, 12);
        ctx.font = `600 20px monospace`;
        ctx.fillText(subtitle || '2026', 0, r * 0.5);
        ctx.restore();
      } else if (stampLayout === 'pill_badge') {
        const bw = canvasW * 0.8;
        const bh = Math.min(canvasH * 0.36, 130);
        drawRoundedRect(ctx, cx - bw / 2, cy - bh / 2, bw, bh, bh / 2);
        ctx.fillStyle = c;
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${Math.round(fontSize * 0.9)}px ${fontFamily}`;
        ctx.fillText((title || '精选').slice(0, 6), cx + 10, cy + 2);
        ctx.fillStyle = '#FDE68A';
        ctx.beginPath();
        ctx.arc(cx - bw / 2 + 44, cy, 12, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // ticket_tag
        const bw = canvasW * 0.78;
        const bh = canvasH * 0.38;
        ctx.save();
        ctx.fillStyle = bg === 'transparent' ? '#FAF6EE' : paperBase;
        ctx.strokeStyle = c;
        ctx.lineWidth = 5;
        drawRoundedRect(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = bg === 'dark' ? '#18181B' : '#FFFFFF';
        ctx.beginPath();
        ctx.arc(cx - bw / 2, cy, 18, -Math.PI / 2, Math.PI / 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + bw / 2, cy, 18, Math.PI / 2, -Math.PI / 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = c;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${Math.round(fontSize * 0.8)}px ${latinFamily}`;
        ctx.fillText((topTag || 'NO.01').slice(0, 8), cx, cy + 2);
        ctx.restore();
      }
      return;
    }

    // ================= 2. WORDART =================
    if (tpl === 'wordart') {
      const cx = canvasW / 2;
      const cy = canvasH / 2 + (topTag ? 6 : 0);
      const chars = Array.from((title || '艺术字').trim());

      if (showShape && preset === 'pop') {
        ctx.save();
        ctx.translate(cx - Math.min(220, chars.length * fontSize * 0.34), cy - 4);
        ctx.rotate(-0.24);
        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.ellipse(0, 0, fontSize * 0.56, fontSize * 0.88, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      if (showShape && preset === 'bay') {
        const bw = Math.min(canvasW - 140, Math.max(180, chars.length * (fontSize + letterSpacing) * 0.56));
        drawHatchedBar(ctx, cx - bw / 2, cy - fontSize * 0.86, bw, 11, accentColor);
        drawHatchedBar(ctx, cx - bw / 2, cy + fontSize * 0.66, bw, 11, accentColor);
      }
      if (showOrbit) {
        ctx.save();
        ctx.strokeStyle = accentColor;
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = preset === 'street' ? 2.2 : 1.5;
        if (preset === 'street') {
          const lineW = Math.min(canvasW - 120, Math.max(260, chars.length * (fontSize + letterSpacing) * 0.85));
          ctx.beginPath();
          ctx.moveTo(cx - lineW / 2, cy + fontSize * 0.62);
          ctx.lineTo(cx + lineW / 2, cy + fontSize * 0.44);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.ellipse(cx, cy + 4, Math.min(canvasW * 0.42, chars.length * fontSize * 0.58 + 38), fontSize * 0.86, -0.05, Math.PI * 1.1, Math.PI * 1.9);
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(cx, cy - 2, Math.min(canvasW * 0.42, chars.length * fontSize * 0.58 + 38), fontSize * 0.86, -0.05, Math.PI * 0.12, Math.PI * 0.9);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (showRays) {
        const rx = cx + Math.min(canvasW * 0.42, chars.length * (fontSize + letterSpacing) * 0.48 + 18);
        ctx.save();
        ctx.strokeStyle = inkAuto;
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(rx, cy - fontSize * 0.35); ctx.lineTo(rx + 28, cy - fontSize * 0.52);
        ctx.moveTo(rx + 6, cy - fontSize * 0.04); ctx.lineTo(rx + 36, cy - fontSize * 0.08);
        ctx.moveTo(rx, cy + fontSize * 0.28); ctx.lineTo(rx + 22, cy + fontSize * 0.42);
        ctx.stroke();
        ctx.restore();
      }

      ctx.font = `900 ${fontSize}px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      const widths = chars.map((ch) => ctx.measureText(ch).width + letterSpacing);
      const totalW = widths.reduce((a, b) => a + b, 0) - letterSpacing;
      const scaleFit = totalW > canvasW - 96 ? (canvasW - 96) / totalW : 1;

      const drawGlyphs = (mode: 'shadow' | 'stroke' | 'fill') => {
        let cursor = -totalW / 2;
        chars.forEach((ch, idx) => {
          const w = widths[idx];
          const gx = cursor + (w - letterSpacing) / 2;
          cursor += w;
          const dir = idx % 2 === 0 ? 1 : -1;
          const yOff = (bounce / 100) * fontSize * 0.14 * dir * (idx % 3 === 0 ? 1 : -0.7);
          const rot = (bounce / 100) * 0.12 * dir;
          const charScale = 1 + (bounce / 100) * (idx === 0 ? 0.14 : idx % 2 === 1 ? -0.06 : 0.04);
          ctx.save();
          ctx.translate(cx + gx * scaleFit, cy + yOff * scaleFit);
          ctx.transform(1, 0, Math.tan((skewDeg * Math.PI) / 180), 1, 0, 0);
          ctx.rotate(rot);
          ctx.scale(scaleFit * charScale, scaleFit * charScale);
          if (mode === 'shadow' && shadowOff > 0) {
            ctx.fillStyle = shadowColor;
            for (let s = shadowOff; s >= 1; s--) ctx.fillText(ch, s, s * 0.9);
          } else if (mode === 'stroke' && strokeW > 0) {
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = strokeW * 2;
            ctx.strokeText(ch, 0, 0);
          } else if (mode === 'fill') {
            ctx.fillStyle = makeTextFill(-fontSize / 2, -fontSize / 2, fontSize / 2, fontSize / 2);
            ctx.fillText(ch, 0, 0);
          }
          ctx.restore();
        });
      };

      if (shadowOff > 0) drawGlyphs('shadow');
      if (strokeW > 0) drawGlyphs('stroke');
      drawGlyphs('fill');

      if (subtitle.trim()) {
        ctx.save();
        if (preset === 'overlay') {
          ctx.translate(cx, cy + 4);
          ctx.rotate(-0.08);
          ctx.font = `italic 600 ${Math.max(24, Math.round(fontSize * 0.36))}px ${latinFamily}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.strokeStyle = isDark ? '#1C1E21' : '#FFFFFF';
          ctx.lineWidth = 4;
          ctx.strokeText(subtitle, 0, 0);
          ctx.fillStyle = accentColor;
          ctx.fillText(subtitle, 0, 0);
        } else {
          ctx.font = `700 ${Math.max(14, Math.round(fontSize * 0.19))}px ${latinFamily}`;
          ctx.fillStyle = preset === 'candy' ? accentColor : isDark ? 'rgba(248,250,252,0.78)' : accentColor;
          ctx.textAlign = 'center';
          ctx.fillText(subtitle.toUpperCase(), cx, cy + fontSize * 0.72 + (preset === 'bay' ? 16 : 6));
        }
        ctx.restore();
      }
      if (topTag.trim()) {
        ctx.save();
        ctx.font = `700 ${Math.max(14, Math.round(fontSize * 0.19))}px ${latinFamily}`;
        ctx.fillStyle = isDark ? '#F8FAFC' : accentColor;
        ctx.textAlign = 'center';
        ctx.fillText(topTag, cx, cy - fontSize * 0.72 - (preset === 'bay' ? 14 : 6));
        ctx.restore();
      }
      if (showStars) {
        const spanX = Math.min(canvasW * 0.43, totalW * scaleFit * 0.56 + 24);
        drawFourPointStar(ctx, cx - spanX, cy - fontSize * 0.25, 13, accentColor);
        drawFourPointStar(ctx, cx + spanX, cy + fontSize * 0.08, 15, accentColor);
      }
      return;
    }

    // ================= 3. HEADER COVER (6 dedicated layouts!) =================
    if (tpl === 'header') {
      const pad = Math.round(canvasW * 0.06);
      const borderCol = isDark ? 'rgba(255,255,255,0.28)' : 'rgba(24,24,27,0.2)';
      const titleFill = makeTextFill(pad, canvasH * 0.3, canvasW - pad, canvasH * 0.7);
      const textX = align === 'left' ? pad + 18 : align === 'right' ? canvasW - pad - 18 : canvasW / 2;

      if (headerLayout === 'masthead') {
        if (showBorder) {
          ctx.fillStyle = isDark ? '#FFFFFF' : '#18181B';
          ctx.fillRect(pad, 26, canvasW - pad * 2, 4);
          ctx.fillRect(pad, 34, canvasW - pad * 2, 1.2);
          ctx.fillRect(pad, canvasH - 36, canvasW - pad * 2, 1.5);
          ctx.fillStyle = accentColor;
          ctx.fillRect(pad, canvasH - 30, 110, 3);
        }
        ctx.fillStyle = accentColor;
        ctx.textAlign = 'left';
        ctx.font = `700 14px ${latinFamily}`;
        ctx.fillText((topTag || 'ISSUE · 01').toUpperCase(), pad, 62);
        ctx.textAlign = 'right';
        ctx.fillStyle = mutedAuto;
        ctx.font = `600 13px monospace`;
        ctx.fillText(subtitle || '2026', canvasW - pad, 62);

        ctx.strokeStyle = borderCol;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad, 78); ctx.lineTo(canvasW - pad, 78);
        ctx.stroke();

        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${fontSize}px ${fontFamily}`;
        ctx.fillStyle = titleFill;
        const lines = wrapLines(ctx, title, canvasW - pad * 2 - 40);
        const lh = fontSize * 1.32;
        const startY = canvasH / 2 + 12 - ((lines.length - 1) * lh) / 2;
        lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, textX, startY + i * lh));
      } else if (headerLayout === 'editorial_split') {
        const splitX = Math.round(canvasW * 0.64);
        ctx.save();
        ctx.fillStyle = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,118,110,0.06)';
        ctx.fillRect(splitX, 0, canvasW - splitX, canvasH);
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(splitX + (canvasW - splitX) / 2, canvasH / 2, Math.min(canvasH * 0.28, 96), 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = accentColor;
        ctx.globalAlpha = 0.16;
        ctx.beginPath();
        ctx.arc(splitX + (canvasW - splitX) / 2, canvasH / 2, Math.min(canvasH * 0.17, 58), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = accentColor;
        ctx.fillRect(pad, 58, 42, 4);
        ctx.textAlign = 'left';
        ctx.font = `700 13px ${latinFamily}`;
        ctx.fillText((topTag || 'DEEP DIVE').toUpperCase(), pad, 92);

        ctx.fillStyle = titleFill;
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${fontSize}px ${fontFamily}`;
        const lines = wrapLines(ctx, title, splitX - pad * 1.5);
        const lh = fontSize * 1.35;
        const startY = canvasH / 2 + 4 - ((lines.length - 1) * lh) / 2;
        lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, pad, startY + i * lh));

        ctx.fillStyle = mutedAuto;
        ctx.font = `500 15px ${fontFamily}`;
        ctx.fillText(subtitle, pad, canvasH - 52);
      } else if (headerLayout === 'poster_center') {
        if (showBorder) {
          ctx.strokeStyle = accentColor;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(28, 28, canvasW - 56, canvasH - 56);
        }
        if (showStars) {
          drawFourPointStar(ctx, 74, 72, 12, accentColor);
          drawFourPointStar(ctx, canvasW - 74, canvasH - 72, 12, accentColor);
        }
        ctx.textAlign = 'center';
        ctx.fillStyle = accentColor;
        ctx.font = `700 14px ${latinFamily}`;
        ctx.fillText((topTag || 'FEATURE').toUpperCase(), canvasW / 2, 74);

        ctx.fillStyle = titleFill;
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${Math.round(fontSize * 1.15)}px ${fontFamily}`;
        const lines = wrapLines(ctx, title, canvasW - 160);
        const lh = fontSize * 1.38;
        const startY = canvasH / 2 - ((lines.length - 1) * lh) / 2;
        lines.slice(0, 2).forEach((l, i) => ctx.fillText(l, canvasW / 2, startY + i * lh));

        ctx.fillStyle = accentColor;
        ctx.fillRect(canvasW / 2 - 26, canvasH - 86, 52, 2.5);
        ctx.fillStyle = mutedAuto;
        ctx.font = `500 15px ${fontFamily}`;
        ctx.fillText(subtitle, canvasW / 2, canvasH - 58);
      } else if (headerLayout === 'film_frame') {
        const barH = 44;
        ctx.fillStyle = '#111214';
        ctx.fillRect(0, 0, canvasW, barH);
        ctx.fillRect(0, canvasH - barH, canvasW, barH);
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        for (let x = 28; x < canvasW - 28; x += 62) {
          drawRoundedRect(ctx, x, 13, 28, 18, 3); ctx.fill();
          drawRoundedRect(ctx, x, canvasH - 31, 28, 18, 3); ctx.fill();
        }
        ctx.textAlign = 'left';
        ctx.fillStyle = '#F59E0B';
        ctx.font = `700 12px monospace`;
        ctx.fillText(topTag || '400TX · 24A', 36, barH + 28);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = bg === 'image' ? '#FFFFFF' : titleFill;
        ctx.font = `800 ${fontSize}px ${fontFamily}`;
        const lines = wrapLines(ctx, title, canvasW - 140);
        const lh = fontSize * 1.32;
        const startY = canvasH / 2 + 4 - ((lines.length - 1) * lh) / 2;
        lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, canvasW / 2, startY + i * lh));
        ctx.fillStyle = isDark ? 'rgba(255,255,255,0.75)' : mutedAuto;
        ctx.font = `500 14px ${fontFamily}`;
        ctx.fillText(subtitle, canvasW / 2, canvasH - barH - 22);
      } else if (headerLayout === 'oriental_scroll') {
        if (showBorder) {
          ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.3)' : '#C8B9A6';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(28, 24, canvasW - 56, canvasH - 48);
          ctx.lineWidth = 0.8;
          ctx.strokeRect(38, 34, canvasW - 76, canvasH - 68);
        }
        drawSeal(ctx, canvasW - 96, canvasH - 96, 48, stampText || '阅', accentColor, isDark ? '#18181B' : '#FAF6EE');

        if (writingDir === 'vertical') {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `700 ${Math.min(44, fontSize)}px ${fontFamily}`;
          ctx.fillStyle = titleFill;
          const cols = wrapLines(ctx, title, canvasH - 120);
          const colGap = fontSize * 1.45;
          const maxCols = Math.min(cols.length, 5);
          const startX = canvasW - 160;
          for (let ci = 0; ci < maxCols; ci++) {
            const chars = Array.from(cols[ci]);
            const charGap = Math.min(fontSize * 1.15, (canvasH - 120) / Math.max(chars.length, 1));
            const topY = canvasH / 2 - ((chars.length - 1) * charGap) / 2;
            chars.forEach((ch, idx) => ctx.fillText(ch, startX - ci * colGap, topY + idx * charGap));
          }
          ctx.textAlign = 'left';
          ctx.fillStyle = mutedAuto;
          ctx.font = `500 14px ${fontFamily}`;
          ctx.fillText(subtitle, 72, canvasH - 66);
        } else {
          ctx.textAlign = align;
          ctx.textBaseline = 'middle';
          ctx.fillStyle = titleFill;
          ctx.font = `700 ${fontSize}px ${fontFamily}`;
          const lines = wrapLines(ctx, title, canvasW - 220);
          const lh = fontSize * 1.4;
          const startY = canvasH / 2 - 6 - ((lines.length - 1) * lh) / 2;
          lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, align === 'center' ? canvasW / 2 - 20 : textX, startY + i * lh));
          ctx.fillStyle = mutedAuto;
          ctx.font = `500 15px ${fontFamily}`;
          ctx.fillText(subtitle, align === 'center' ? canvasW / 2 - 20 : textX, canvasH - 68);
        }
      } else {
        // vintage_ticket
        ctx.save();
        drawRoundedRect(ctx, 32, 26, canvasW - 64, canvasH - 52, 12);
        ctx.fillStyle = isDark ? 'rgba(255,255,255,0.08)' : '#FFFDF8';
        ctx.fill();
        ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.4)' : '#2C2A27';
        ctx.lineWidth = 2;
        ctx.stroke();

        const stubX = canvasW - 210;
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.35)' : '#B7A99A';
        ctx.beginPath(); ctx.moveTo(stubX, 46); ctx.lineTo(stubX, canvasH - 46); ctx.stroke();
        ctx.setLineDash([]);

        ctx.textAlign = 'center';
        ctx.fillStyle = accentColor;
        ctx.font = `700 13px monospace`;
        ctx.fillText('ADMIT ONE', (stubX + canvasW - 32) / 2, 108);
        ctx.fillStyle = inkAuto;
        ctx.font = `800 30px monospace`;
        ctx.fillText((topTag || 'NO.01').slice(0, 6), (stubX + canvasW - 32) / 2, 152);
        ctx.fillStyle = mutedAuto;
        ctx.font = `500 12px monospace`;
        ctx.fillText((subtitle || '2026').slice(0, 12), (stubX + canvasW - 32) / 2, 192);

        // Faux barcode
        ctx.fillStyle = isDark ? '#F8FAFC' : '#2C2A27';
        for (let bx = stubX + 36; bx < canvasW - 64; bx += 7) {
          ctx.fillRect(bx, canvasH - 118, (bx % 3 === 0 ? 4 : 2), 48);
        }

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = titleFill;
        ctx.font = `800 ${fontSize}px ${fontFamily}`;
        const lines = wrapLines(ctx, title, stubX - 96);
        const lh = fontSize * 1.32;
        const startY = canvasH / 2 - ((lines.length - 1) * lh) / 2;
        lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, 68, startY + i * lh));
        ctx.restore();
      }
      return;
    }

    // ================= 4. FOOTER BANNER (5 dedicated layouts!) =================
    if (tpl === 'footer') {
      const midY = canvasH / 2;
      if (footerLayout === 'receipt') {
        if (showBorder) {
          drawRoundedRect(ctx, 16, 16, canvasW - 32, canvasH - 32, 10);
          ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.45)' : '#18181B';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
        ctx.fillStyle = accentColor;
        ctx.textAlign = 'left';
        ctx.font = `700 12px monospace`;
        ctx.fillText((topTag || 'READER RECEIPT').toUpperCase(), 48, 52);
        ctx.textAlign = 'right';
        ctx.fillStyle = mutedAuto;
        ctx.fillText('THANK YOU', canvasW - 48, 52);
        ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.2)' : '#E4E4E7';
        ctx.beginPath(); ctx.moveTo(48, 68); ctx.lineTo(canvasW - 48, 68); ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = inkAuto;
        ctx.font = `700 ${fontSize}px ${fontFamily}`;
        ctx.fillText(title, canvasW / 2, midY + 4);
        ctx.fillStyle = isDark ? 'rgba(255,255,255,0.12)' : '#F4F4F5';
        ctx.fillRect(17, canvasH - 64, canvasW - 34, 47);
        ctx.fillStyle = accentColor;
        ctx.font = `700 14px ${fontFamily}`;
        ctx.fillText(ctaText || '点赞 · 在看 · 转发', canvasW / 2, canvasH - 35);
      } else if (footerLayout === 'minimal_rule') {
        ctx.strokeStyle = accentColor;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(96, 68); ctx.lineTo(canvasW / 2 - 46, 68);
        ctx.moveTo(canvasW / 2 + 46, 68); ctx.lineTo(canvasW - 96, 68);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.textAlign = 'center';
        ctx.fillStyle = accentColor;
        ctx.font = `700 15px Georgia, serif`;
        ctx.fillText('FIN', canvasW / 2, 74);
        ctx.fillStyle = inkAuto;
        ctx.font = `700 ${fontSize}px ${fontFamily}`;
        ctx.fillText(title, canvasW / 2, 132);
        if (subtitle) {
          ctx.fillStyle = mutedAuto;
          ctx.font = `500 15px ${fontFamily}`;
          ctx.fillText(subtitle, canvasW / 2, 174);
        }
      } else if (footerLayout === 'qr_split') {
        if (showBorder) {
          drawRoundedRect(ctx, 18, 18, canvasW - 36, canvasH - 36, 12);
          ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.35)' : '#D4D4D8';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
        const qrSize = Math.min(144, canvasH - 68);
        const qrX = canvasW - qrSize - 56;
        const qrY = (canvasH - qrSize) / 2;
        if (qrImageEl) {
          ctx.drawImage(qrImageEl, qrX, qrY, qrSize, qrSize);
        } else {
          drawRoundedRect(ctx, qrX, qrY, qrSize, qrSize, 8);
          ctx.fillStyle = isDark ? 'rgba(255,255,255,0.08)' : '#FFFFFF';
          ctx.fill();
          ctx.setLineDash([5, 5]);
          ctx.strokeStyle = accentColor;
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = mutedAuto;
          ctx.textAlign = 'center';
          ctx.font = `600 12px ${fontFamily}`;
          ctx.fillText('二维码槽位', qrX + qrSize / 2, qrY + qrSize / 2 - 4);
          ctx.font = `400 10px ${fontFamily}`;
          ctx.fillText('右侧可上传', qrX + qrSize / 2, qrY + qrSize / 2 + 16);
        }
        ctx.textAlign = 'left';
        ctx.fillStyle = accentColor;
        ctx.font = `700 12px monospace`;
        ctx.fillText((topTag || 'FOLLOW US').toUpperCase(), 58, 72);
        ctx.fillStyle = inkAuto;
        ctx.font = `800 ${fontSize}px ${fontFamily}`;
        ctx.fillText(title.slice(0, 20), 58, 122);
        ctx.fillStyle = mutedAuto;
        ctx.font = `500 15px ${fontFamily}`;
        ctx.fillText(subtitle.slice(0, 28), 58, 162);
      } else if (footerLayout === 'triple_cta') {
        drawRoundedRect(ctx, 18, 18, canvasW - 36, canvasH - 36, 14);
        ctx.fillStyle = accentColor;
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${fontSize}px ${fontFamily}`;
        ctx.fillText(title, canvasW / 2, 84);
        const pills = (ctaText || '点赞 · 在看 · 转发').split(/[·,|/]/).map((s) => s.trim()).filter(Boolean).slice(0, 3);
        const finalPills = pills.length === 3 ? pills : ['点赞', '在看', '转发'];
        const pw = 148;
        const ph = 42;
        const gap = 24;
        const startX = canvasW / 2 - (pw * 3 + gap * 2) / 2;
        finalPills.forEach((label, i) => {
          drawRoundedRect(ctx, startX + i * (pw + gap), 130, pw, ph, ph / 2);
          ctx.fillStyle = i === 1 ? '#FFFFFF' : 'rgba(255,255,255,0.2)';
          ctx.fill();
          ctx.fillStyle = i === 1 ? accentColor : '#FFFFFF';
          ctx.font = `700 15px ${fontFamily}`;
          ctx.fillText(label, startX + i * (pw + gap) + pw / 2, 156);
        });
      } else {
        // stamp_sign
        if (showBorder) {
          ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.3)' : '#D6C7B2';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(20, 20, canvasW - 40, canvasH - 40);
        }
        drawSeal(ctx, canvasW / 2, 84, 52, stampText || '完', accentColor, isDark ? '#18181B' : '#FAF6EE');
        ctx.textAlign = 'center';
        ctx.fillStyle = inkAuto;
        ctx.font = `700 ${Math.min(26, fontSize)}px ${fontFamily}`;
        ctx.fillText(title, canvasW / 2, 156);
        ctx.fillStyle = mutedAuto;
        ctx.font = `500 14px ${fontFamily}`;
        ctx.fillText(subtitle, canvasW / 2, 190);
      }
      return;
    }

    // ================= 5. QUOTE POSTER (4 dedicated layouts!) =================
    const qFill = makeTextFill(80, 160, canvasW - 80, canvasH - 160);
    if (quoteLayout === 'polaroid') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvasW, canvasH);
      ctx.fillStyle = isDark ? '#18181B' : activeTheme.palette.primarySoft;
      ctx.fillRect(42, 42, canvasW - 84, canvasH - 220);
      if (bg === 'image' && bgImageEl) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(42, 42, canvasW - 84, canvasH - 220);
        ctx.clip();
        drawCoverImage(ctx, bgImageEl, canvasW, canvasH - 180);
        ctx.fillStyle = `rgba(15,23,42,${scrimOpacity})`;
        ctx.fillRect(42, 42, canvasW - 84, canvasH - 220);
        ctx.restore();
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = bg === 'image' ? '#FFFFFF' : inkAuto;
      ctx.font = `700 ${fontSize}px ${fontFamily}`;
      const lines = wrapLines(ctx, title, canvasW - 180);
      const lh = fontSize * 1.6;
      const sy = 42 + (canvasH - 220) / 2 - ((lines.length - 1) * lh) / 2;
      lines.forEach((l, i) => ctx.fillText(l, canvasW / 2, sy + i * lh));

      ctx.fillStyle = '#18181B';
      ctx.font = `600 22px ${fontFamily}`;
      ctx.fillText(subtitle || '—— 每日一句', canvasW / 2, canvasH - 102);
      ctx.fillStyle = '#94A3B8';
      ctx.font = `500 13px monospace`;
      ctx.fillText(topTag || 'POLAROID NOTE', canvasW / 2, canvasH - 64);
    } else if (quoteLayout === 'minimal_type') {
      ctx.fillStyle = accentColor;
      ctx.fillRect(68, 92, 54, 6);
      ctx.textAlign = 'left';
      ctx.font = `700 14px monospace`;
      ctx.fillText((topTag || 'INSIGHT').toUpperCase(), 68, 128);
      ctx.fillStyle = qFill;
      ctx.font = `900 ${Math.round(fontSize * 1.18)}px ${fontFamily}`;
      const lines = wrapLines(ctx, title, canvasW - 136);
      const lh = fontSize * 1.72;
      const sy = 220;
      lines.forEach((l, i) => ctx.fillText(l, 68, sy + i * lh));
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.25)' : '#D4D4D8';
      ctx.beginPath(); ctx.moveTo(68, canvasH - 140); ctx.lineTo(canvasW - 68, canvasH - 140); ctx.stroke();
      ctx.fillStyle = mutedAuto;
      ctx.font = `600 19px ${fontFamily}`;
      ctx.fillText(subtitle, 68, canvasH - 96);
    } else if (quoteLayout === 'vertical_ink') {
      if (showBorder) {
        ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.28)' : '#D6C7B2';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(46, 46, canvasW - 92, canvasH - 92);
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = qFill;
      ctx.font = `700 ${fontSize}px ${fontFamily}`;
      const cols = wrapLines(ctx, title, canvasH - 280);
      const colGap = fontSize * 1.75;
      const startX = canvasW / 2 + ((cols.length - 1) * colGap) / 2;
      cols.forEach((col, ci) => {
        const chars = Array.from(col);
        const cg = fontSize * 1.28;
        const startY = canvasH / 2 - 20 - ((chars.length - 1) * cg) / 2;
        chars.forEach((ch, idx) => ctx.fillText(ch, startX - ci * colGap, startY + idx * cg));
      });
      drawSeal(ctx, 118, canvasH - 122, 54, stampText || '思', accentColor, isDark ? '#18181B' : '#FAF6EE');
      ctx.textAlign = 'right';
      ctx.fillStyle = mutedAuto;
      ctx.font = `500 18px ${fontFamily}`;
      ctx.fillText(subtitle, canvasW - 96, canvasH - 116);
    } else {
      // classic_frame
      if (showBorder) {
        ctx.strokeStyle = accentColor;
        ctx.globalAlpha = 0.42;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(42, 42, canvasW - 84, canvasH - 84);
        ctx.globalAlpha = 1;
      }
      ctx.textAlign = 'left';
      ctx.font = `700 72px Georgia, serif`;
      ctx.fillStyle = accentColor;
      ctx.fillText('“', 80, 176);
      ctx.font = `700 ${fontSize}px ${fontFamily}`;
      ctx.fillStyle = qFill;
      const lines = wrapLines(ctx, title, canvasW - 168);
      const lh = fontSize * 1.68;
      const startY = Math.max(250, canvasH / 2 - (lines.length * lh) / 2);
      lines.forEach((line, i) => ctx.fillText(line, 84, startY + i * lh));
      ctx.fillStyle = accentColor;
      ctx.fillRect(84, canvasH - 168, 44, 2.5);
      if (subtitle) {
        ctx.font = `500 20px ${fontFamily}`;
        ctx.fillStyle = mutedAuto;
        ctx.fillText(subtitle, 84, canvasH - 124);
      }
    }
  }, [
    tpl,
    preset,
    headerLayout,
    footerLayout,
    quoteLayout,
    stampLayout,
    canvasW,
    canvasH,
    bg,
    customBgColor,
    gradStart,
    gradEnd,
    gradAngle,
    texture,
    cornerRadius,
    showBorder,
    bgImageEl,
    scrimOpacity,
    qrImageEl,
    title,
    topTag,
    subtitle,
    stampText,
    ctaText,
    fontStyle,
    enFont,
    fontReadyTick,
    textColor,
    textFillMode,
    textGradEnd,
    accentColor,
    strokeColor,
    shadowColor,
    align,
    writingDir,
    fontSize,
    letterSpacing,
    skewDeg,
    bounce,
    strokeW,
    shadowOff,
    showShape,
    showStars,
    showOrbit,
    showRays,
    activeTheme,
  ]);

  const handleUploadBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      setBgImageSrc(dataUrl);
      setBg('image');
    } catch {
      onNotify('读取底图失败');
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadQr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      setQrImageSrc(dataUrl);
      setFooterLayout('qr_split');
    } catch {
      onNotify('读取二维码失败');
    } finally {
      e.target.value = '';
    }
  };

  const exportAndSave = async (action: 'library' | 'header' | 'footer' | 'insert') => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSaving(true);
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const shortName = (title || stampText || meta.label).replace(/[\s/\\:*?"<>|]+/g, '').slice(0, 14) || meta.label;
      const res = await api.uploadImageMaterial({
        themeId: 'common',
        name: `${meta.label} · ${shortName}`,
        category: meta.category,
        description: `创作工坊生成（${tpl}）`,
        filename: `${tpl}-${Date.now().toString(36)}.png`,
        dataUrl,
      });
      onSavedMaterial();
      const url = res.material.url || '';
      if (action === 'header' && url) {
        onSetHeaderImage(url, res.material.name);
        onClose();
      } else if (action === 'footer' && url) {
        onSetFooterImage(url, res.material.name);
        onClose();
      } else if (action === 'insert' && url) {
        const w = tpl === 'stamp' ? '26%' : tpl === 'wordart' ? '72%' : tpl === 'quote' ? '78%' : '100%';
        onInsertMarkdown(`\n\n:::img[${url}|width=${w}|align=center|mt=16|mb=16]:::\n\n`);
        onNotify('已生成 2x PNG 并插入正文');
        onClose();
      } else {
        onNotify(`已存入通用素材库「${meta.category}」`);
      }
    } catch (err) {
      onNotify('生成保存失败：' + (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `towriting-${tpl}-${Date.now().toString(36)}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <ModalShell width={1040} maxHeight="92vh" ariaLabel="创作工坊" onClose={onClose}>
      {(requestClose) => (
        <>
          <div className="tw-modal-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <Sparkles size={15} color="var(--accent)" />
              <strong style={{ fontSize: 14.5 }}>创作工坊 · 2x 高清本地导出</strong>
              <div className="tw-seg">
                {(Object.keys(TEMPLATE_META) as StudioTemplate[]).map((k) => (
                  <button key={k} className={`tw-seg-btn ${tpl === k ? 'active' : ''}`} onClick={() => handleSelectTpl(k)}>
                    {TEMPLATE_META[k].label}
                  </button>
                ))}
              </div>
            </div>
            <button className="tw-btn tw-btn-subtle tw-btn-icon" style={{ height: 28, width: 28 }} onClick={requestClose} aria-label="关闭">
              <X size={14} />
            </button>
          </div>

          <div className="tw-modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 16 }}>
            {/* 左侧画布预览区 */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
              {/* 顶部布局快选条 */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)' }}>布局方案：</span>
                {tpl === 'header' &&
                  HEADER_LAYOUTS.map((l) => (
                    <button key={l.id} className={`tw-cat-chip ${headerLayout === l.id ? 'active' : ''}`} onClick={() => setHeaderLayout(l.id)}>
                      {l.name}
                    </button>
                  ))}
                {tpl === 'footer' &&
                  FOOTER_LAYOUTS.map((l) => (
                    <button key={l.id} className={`tw-cat-chip ${footerLayout === l.id ? 'active' : ''}`} onClick={() => setFooterLayout(l.id)}>
                      {l.name}
                    </button>
                  ))}
                {tpl === 'quote' &&
                  QUOTE_LAYOUTS.map((l) => (
                    <button key={l.id} className={`tw-cat-chip ${quoteLayout === l.id ? 'active' : ''}`} onClick={() => setQuoteLayout(l.id)}>
                      {l.name}
                    </button>
                  ))}
                {tpl === 'stamp' &&
                  STAMP_LAYOUTS.map((l) => (
                    <button key={l.id} className={`tw-cat-chip ${stampLayout === l.id ? 'active' : ''}`} onClick={() => setStampLayout(l.id)}>
                      {l.name}
                    </button>
                  ))}
                {tpl === 'wordart' &&
                  ART_PRESETS.map((p) => (
                    <button key={p.id} className={`tw-cat-chip ${preset === p.id ? 'active' : ''}`} onClick={() => applyPreset(p.id)}>
                      {p.name}
                    </button>
                  ))}
              </div>

              <div
                style={{
                  border: '1px solid var(--rule)',
                  borderRadius: 8,
                  padding: 18,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: 340,
                  background:
                    bg === 'transparent'
                      ? 'repeating-conic-gradient(#E5E7EB 0% 25%, #FFFFFF 0% 50%) 50% / 16px 16px'
                      : 'var(--surface-muted)',
                }}
              >
                <canvas
                  ref={canvasRef}
                  style={{
                    maxWidth: '100%',
                    maxHeight: 430,
                    height: 'auto',
                    borderRadius: Math.min(12, cornerRadius || 4),
                    boxShadow: bg === 'transparent' ? 'none' : '0 8px 28px rgba(0,0,0,0.12)',
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, color: 'var(--ink-muted)' }}>
                <span>
                  导出尺寸：{canvasW * 2} × {canvasH * 2} px（2x Retina PNG）
                </span>
                <button className="tw-cat-chip" onClick={applyThemePalette} title="一键套用当前文章主题配色">
                  <Palette size={11} /> 跟随当前主题配色
                </button>
              </div>
            </div>

            {/* 右侧三标签参数面板 */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '66vh', overflowY: 'auto', paddingRight: 2 }}>
              <div className="tw-seg" style={{ width: '100%' }}>
                <button className={`tw-seg-btn ${paramTab === 'layout' ? 'active' : ''}`} style={{ flex: 1 }} onClick={() => setParamTab('layout')}>
                  <Layers size={11} /> 文案布局
                </button>
                <button className={`tw-seg-btn ${paramTab === 'bg' ? 'active' : ''}`} style={{ flex: 1 }} onClick={() => setParamTab('bg')}>
                  <Palette size={11} /> 背景尺寸
                </button>
                <button className={`tw-seg-btn ${paramTab === 'type' ? 'active' : ''}`} style={{ flex: 1 }} onClick={() => setParamTab('type')}>
                  <Type size={11} /> 字体装饰
                </button>
              </div>

              {paramTab === 'layout' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="tw-field" style={{ marginBottom: 0 }}>
                    <label>{tpl === 'quote' ? '金句内容' : tpl === 'stamp' ? '主文字' : '主标题 / 主文字'}</label>
                    <textarea
                      className="tw-textarea"
                      style={{ minHeight: tpl === 'quote' ? 84 : 52, fontSize: 12.5 }}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <div className="tw-field" style={{ marginBottom: 0 }}>
                      <label>顶部标签 / 刊号</label>
                      <input className="tw-input" style={{ height: 28, fontSize: 11.5 }} value={topTag} onChange={(e) => setTopTag(e.target.value)} />
                    </div>
                    <div className="tw-field" style={{ marginBottom: 0 }}>
                      <label>副标 / 落款</label>
                      <input className="tw-input" style={{ height: 28, fontSize: 11.5 }} value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
                    </div>
                  </div>
                  {(tpl === 'stamp' || (tpl === 'header' && headerLayout === 'oriental_scroll') || (tpl === 'footer' && footerLayout === 'stamp_sign') || (tpl === 'quote' && quoteLayout === 'vertical_ink')) && (
                    <div className="tw-field" style={{ marginBottom: 0 }}>
                      <label>印章单字</label>
                      <input className="tw-input" style={{ height: 28, fontSize: 12 }} value={stampText} maxLength={4} onChange={(e) => setStampText(e.target.value)} placeholder="如：阅 / 精 / 完" />
                    </div>
                  )}
                  {tpl === 'footer' && (footerLayout === 'receipt' || footerLayout === 'triple_cta') && (
                    <div className="tw-field" style={{ marginBottom: 0 }}>
                      <label>三连引导文案（· 分隔）</label>
                      <input className="tw-input" style={{ height: 28, fontSize: 11.5 }} value={ctaText} onChange={(e) => setCtaText(e.target.value)} placeholder="点赞 · 在看 · 转发" />
                    </div>
                  )}
                  {tpl === 'footer' && footerLayout === 'qr_split' && (
                    <div>
                      <button className="tw-btn tw-btn-subtle tw-btn-sm" style={{ width: '100%' }} onClick={() => qrFileRef.current?.click()}>
                        <QrCode size={12} /> {qrImageSrc ? '更换二维码图片' : '上传公众号二维码'}
                      </button>
                      <input ref={qrFileRef} type="file" accept="image/*" hidden onChange={handleUploadQr} />
                    </div>
                  )}
                  {(tpl === 'header' || tpl === 'quote') && (
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>对齐：</span>
                      <div className="tw-seg">
                        <button className={`tw-seg-btn ${align === 'left' ? 'active' : ''}`} onClick={() => setAlign('left')} aria-label="左对齐"><AlignLeft size={12} /></button>
                        <button className={`tw-seg-btn ${align === 'center' ? 'active' : ''}`} onClick={() => setAlign('center')} aria-label="居中对齐"><AlignCenter size={12} /></button>
                        <button className={`tw-seg-btn ${align === 'right' ? 'active' : ''}`} onClick={() => setAlign('right')} aria-label="右对齐"><AlignRight size={12} /></button>
                      </div>
                      {tpl === 'header' && headerLayout === 'oriental_scroll' && (
                        <button className={`tw-cat-chip ${writingDir === 'vertical' ? 'active' : ''}`} onClick={() => setWritingDir((d) => (d === 'vertical' ? 'horizontal' : 'vertical'))}>
                          {writingDir === 'vertical' ? '竖排' : '横排'}
                        </button>
                      )}
                    </div>
                  )}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <label className="tw-check-chip">
                      <input type="checkbox" checked={showBorder} onChange={(e) => setShowBorder(e.target.checked)} />
                      <span>显示装饰边框</span>
                    </label>
                    <label className="tw-check-chip">
                      <input type="checkbox" checked={showStars} onChange={(e) => setShowStars(e.target.checked)} />
                      <span>星芒点缀</span>
                    </label>
                  </div>
                </div>
              )}

              {paramTab === 'bg' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                  <div className="tw-field" style={{ marginBottom: 0 }}>
                    <label>画布底色</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {([
                        ['transparent', '透明底'],
                        ['paper', '暖纸'],
                        ['white', '纯白'],
                        ['dark', '深炭'],
                        ['soft', '主题浅'],
                        ['gradient', '渐变'],
                        ['custom', '自定义'],
                        ['image', '底图'],
                      ] as Array<[BgPreset, string]>).map(([id, label]) => (
                        <button key={id} className={`tw-cat-chip ${bg === id ? 'active' : ''}`} onClick={() => setBg(id)}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {bg === 'custom' && (
                    <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5 }}>
                      <span>自定义底色</span>
                      <input type="color" value={customBgColor} onChange={(e) => setCustomBgColor(e.target.value)} />
                    </label>
                  )}
                  {bg === 'gradient' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 11.5 }}>
                        <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span>起点色</span>
                          <input type="color" value={gradStart} onChange={(e) => setGradStart(e.target.value)} />
                        </label>
                        <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span>终点色</span>
                          <input type="color" value={gradEnd} onChange={(e) => setGradEnd(e.target.value)} />
                        </label>
                      </div>
                      <label style={{ fontSize: 11 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>渐变角度</span><span>{gradAngle}°</span></div>
                        <input type="range" min={0} max={360} step={5} value={gradAngle} onChange={(e) => setGradAngle(Number(e.target.value))} style={{ width: '100%', accentColor: 'var(--klein)' }} />
                      </label>
                    </div>
                  )}
                  {bg === 'image' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <button className="tw-btn tw-btn-subtle tw-btn-sm" onClick={() => bgFileRef.current?.click()}>
                        <Upload size={12} /> {bgImageSrc ? '更换底图' : '上传本地底图'}
                      </button>
                      <input ref={bgFileRef} type="file" accept="image/*,.svg" hidden onChange={handleUploadBg} />
                      <label style={{ fontSize: 11 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>遮罩暗度</span><span>{Math.round(scrimOpacity * 100)}%</span></div>
                        <input type="range" min={0} max={0.85} step={0.05} value={scrimOpacity} onChange={(e) => setScrimOpacity(Number(e.target.value))} style={{ width: '100%', accentColor: 'var(--klein)' }} />
                      </label>
                    </div>
                  )}
                  <div className="tw-field" style={{ marginBottom: 0 }}>
                    <label>叠加纹理</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {([
                        ['none', '无'],
                        ['dots', '点阵'],
                        ['grid', '网格'],
                        ['lines', '横纹'],
                        ['grain', '纸颗粒'],
                      ] as Array<[TexturePreset, string]>).map(([id, label]) => (
                        <button key={id} className={`tw-cat-chip ${texture === id ? 'active' : ''}`} onClick={() => setTexture(id)}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label style={{ fontSize: 11 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>画布圆角</span><span>{cornerRadius}px</span></div>
                    <input type="range" min={0} max={36} step={2} value={cornerRadius} onChange={(e) => setCornerRadius(Number(e.target.value))} style={{ width: '100%', accentColor: 'var(--klein)' }} />
                  </label>
                  <div className="tw-field" style={{ marginBottom: 0 }}>
                    <label>画布比例预设</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {RATIO_PRESETS.map((r) => (
                        <button
                          key={r.label}
                          className={`tw-cat-chip ${canvasW === r.w && canvasH === r.h ? 'active' : ''}`}
                          onClick={() => { setCanvasW(r.w); setCanvasH(r.h); }}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <label style={{ fontSize: 11 }}>宽 (px)
                      <input className="tw-input" type="number" min={200} max={1600} value={canvasW} onChange={(e) => setCanvasW(Math.max(200, Math.min(1600, Number(e.target.value) || 900)))} style={{ height: 26, marginTop: 2 }} />
                    </label>
                    <label style={{ fontSize: 11 }}>高 (px)
                      <input className="tw-input" type="number" min={120} max={1600} value={canvasH} onChange={(e) => setCanvasH(Math.max(120, Math.min(1600, Number(e.target.value) || 383)))} style={{ height: 26, marginTop: 2 }} />
                    </label>
                  </div>
                </div>
              )}

              {paramTab === 'type' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <div className="tw-field" style={{ marginBottom: 0 }}>
                      <label>中文字体</label>
                      <select className="tw-select" style={{ height: 28, fontSize: 11.5 }} value={fontStyle} onChange={(e) => setFontStyle(e.target.value as typeof fontStyle)}>
                        <option value="serif">系统衬线（宋体）</option>
                        <option value="sans">系统无衬线（黑体）</option>
                        <option value="TW-Pangmen">庞门正道标题体</option>
                        <option value="TW-Kuaile">站酷快乐体</option>
                        <option value="TW-Wenyi">站酷文艺体</option>
                        <option value="TW-Muyao">沐瑶随心手写体</option>
                        <option value="TW-Longzang">寒蝉·龙藏楷书</option>
                      </select>
                    </div>
                    <div className="tw-field" style={{ marginBottom: 0 }}>
                      <label>英文字体</label>
                      <select className="tw-select" style={{ height: 28, fontSize: 11.5 }} value={enFont} onChange={(e) => setEnFont(e.target.value as typeof enFont)}>
                        <option value="TW-SpaceGrotesk">Space Grotesk</option>
                        <option value="TW-Caveat">Caveat（手写）</option>
                        <option value="TW-Bungee">Bungee（街牌）</option>
                        <option value="TW-Basteleur">Basteleur（复古）</option>
                        <option value="TW-Tektur">Tektur（几何）</option>
                      </select>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11 }}>
                    <span style={{ color: 'var(--ink-muted)' }}>字色模式：</span>
                    <button className={`tw-cat-chip ${textFillMode === 'solid' ? 'active' : ''}`} onClick={() => setTextFillMode('solid')}>纯色</button>
                    <button className={`tw-cat-chip ${textFillMode === 'gradient' ? 'active' : ''}`} onClick={() => setTextFillMode('gradient')}>渐变字</button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 11 }}>
                    <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>主字色</span>
                      <input type="color" value={textColor} onChange={(e) => setTextColor(e.target.value)} />
                    </label>
                    <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>点缀/印章色</span>
                      <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} />
                    </label>
                    {textFillMode === 'gradient' && (
                      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>渐变尾色</span>
                        <input type="color" value={textGradEnd} onChange={(e) => setTextGradEnd(e.target.value)} />
                      </label>
                    )}
                    {tpl === 'wordart' && (
                      <>
                        <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span>描边色</span>
                          <input type="color" value={strokeColor} onChange={(e) => setStrokeColor(e.target.value)} />
                        </label>
                        <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span>投影色</span>
                          <input type="color" value={shadowColor} onChange={(e) => setShadowColor(e.target.value)} />
                        </label>
                      </>
                    )}
                  </div>
                  {[
                    { label: '字号', val: fontSize, set: setFontSize, min: 18, max: 132, step: 2, unit: 'px' },
                    ...(tpl === 'wordart'
                      ? [
                          { label: '字间距', val: letterSpacing, set: setLetterSpacing, min: -6, max: 24, step: 1, unit: 'px' },
                          { label: '动感斜切', val: skewDeg, set: setSkewDeg, min: -24, max: 24, step: 1, unit: '°' },
                          { label: '错落旋转', val: bounce, set: setBounce, min: 0, max: 100, step: 2, unit: '%' },
                          { label: '描边粗细', val: strokeW, set: setStrokeW, min: 0, max: 12, step: 1, unit: 'px' },
                          { label: '立体挤出影', val: shadowOff, set: setShadowOff, min: 0, max: 16, step: 1, unit: 'px' },
                        ]
                      : []),
                  ].map((s) => (
                    <div key={s.label}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                        <span style={{ color: 'var(--ink-soft)' }}>{s.label}</span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--ink-muted)' }}>{s.val}{s.unit}</span>
                      </div>
                      <input type="range" min={s.min} max={s.max} step={s.step} value={s.val} onChange={(e) => s.set(Number(e.target.value))} style={{ width: '100%', accentColor: 'var(--klein)' }} />
                    </div>
                  ))}
                  {tpl === 'wordart' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                      <label className="tw-check-chip"><input type="checkbox" checked={showShape} onChange={(e) => setShowShape(e.target.checked)} /><span>衬底色块/斜纹</span></label>
                      <label className="tw-check-chip"><input type="checkbox" checked={showOrbit} onChange={(e) => setShowOrbit(e.target.checked)} /><span>弧形轨道线</span></label>
                      <label className="tw-check-chip"><input type="checkbox" checked={showRays} onChange={(e) => setShowRays(e.target.checked)} /><span>放射动感线</span></label>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="tw-modal-footer" style={{ justifyContent: 'space-between' }}>
            <button className="tw-btn tw-btn-subtle" onClick={handleDownload}>
              <Download size={13} /> 下载 PNG
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="tw-btn tw-btn-subtle" disabled={saving} onClick={() => void exportAndSave('library')}>
                <Plus size={13} /> 存入通用素材
              </button>
              {tpl === 'header' && (
                <button className="tw-btn tw-btn-primary" disabled={saving} onClick={() => void exportAndSave('header')}>
                  <ImageIcon size={13} /> 存库并设为首图
                </button>
              )}
              {tpl === 'footer' && (
                <button className="tw-btn tw-btn-primary" disabled={saving} onClick={() => void exportAndSave('footer')}>
                  <ImageIcon size={13} /> 存库并设为尾图
                </button>
              )}
              <button className="tw-btn tw-btn-ink" disabled={saving} onClick={() => void exportAndSave('insert')}>
                存库并插入正文
              </button>
            </div>
          </div>
        </>
      )}
    </ModalShell>
  );
};
