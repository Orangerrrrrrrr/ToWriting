import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  applyGrammarSuggestion,
  applyPunctuationFixes,
  buildDistillPrompt,
  cloneThemeConfig,
  compileArticleToWechatHtml,
  findPunctuationFixes,
  KEPU_PLAIN_THEME,
  listThemes,
  locateAnnotation,
  normalizePlainTextToMarkdown,
  parseDistillResult,
  sanitizeWechatHtml,
  validateThemeConfig,
  validateWechatHtml,
  YETAN_INK_THEME,
  type AnnotationItem,
} from '../index.js';
import { FileStorage } from '../storage.js';

test('punctuation validator protects decimals, ratios, times, versions, code, URLs, and English contractions', () => {
  const md = [
    '# 测试文章',
    '',
    '转化率提升 3.5%，画幅是 16:9，发布时间 10:30，版本 v2.0，预算 1,000 元。',
    '',
    "We don't break it's flow. 访问 https://example.com/a,b?c=1 查看详情。",
    '',
    '行内代码 `const a = "hi", b = 1;` 必须原样保留。',
    '',
    '```ts',
    'const msg = "hello, world!";',
    '```',
  ].join('\n');

  const fixes = findPunctuationFixes(md);
  assert.equal(fixes.length, 0, `Unexpected punctuation fixes: ${JSON.stringify(fixes)}`);
});

test('punctuation validator flags CJK-adjacent half-width punctuation and straight quotes explicitly', () => {
  const md = '这是一个测试,结果很清晰!他说"真的很好用"对吧?';
  const fixes = findPunctuationFixes(md);
  assert.ok(fixes.length >= 4, `Expected >=4 fixes, got ${fixes.length}`);
  const fixed = applyPunctuationFixes(md, fixes);
  assert.equal(fixed, '这是一个测试，结果很清晰！他说“真的很好用”对吧？');
});

test('anchor disambiguates duplicate sentences using contextBefore and contextAfter', () => {
  const text = '第一章开头。这句话很重要。第一处结尾。\n\n第二章开头。这句话很重要。第二处结尾。';
  const range = locateAnnotation(text, {
    quote: '这句话很重要。',
    contextBefore: '第二章开头。',
    contextAfter: '第二处结尾。',
  });
  assert.ok(range);
  assert.equal(text.slice(range.start, range.end), '这句话很重要。');
  assert.ok(range.start > text.indexOf('第二章'));
});

test('compiler enforces grammar isolation, partial-sentence extraction, and flat overlapping spans', () => {
  const md = [
    '# 工程测试稿',
    '',
    '> 这是开篇导语。',
    '',
    '## 第一章 核心规则',
    '',
    '前半句是普通铺垫，真正锋利的核心洞察值得单独拎出来，后半句收束。',
    '',
    '我们必须不断持续地优化这段排版引擎代码。',
    '',
    '## 结语',
    '',
    '写完即可零失真复制。',
  ].join('\n');

  const annotations: AnnotationItem[] = [
    {
      id: 'hl-partial',
      kind: 'highlight',
      quote: '真正锋利的核心洞察值得单独拎出来',
      reason: '局部半句精彩句',
      status: 'active',
      enabledForLayout: true,
      styleVariant: 'quote_card',
      source: 'manual',
    },
    {
      id: 'kw-overlap',
      kind: 'keyword',
      quote: '核心洞察',
      reason: '嵌套关键词下划线',
      status: 'active',
      enabledForLayout: true,
      styleVariant: 'inline_underline',
      source: 'manual',
    },
    {
      id: 'gr-1',
      kind: 'grammar',
      quote: '不断持续地',
      reason: '语义重复',
      suggestion: '持续',
      status: 'active',
      enabledForLayout: true, // 即便误传 true，编译器也必须隔离 grammar
      styleVariant: 'inline_highlight',
      source: 'ai',
    },
  ];

  for (const theme of listThemes()) {
    const res = compileArticleToWechatHtml(md, annotations, {
      themeId: theme.id,
      dateLabel: '2026.12',
    });
    assert.equal(res.validation.errorCount, 0, `${theme.id} had errors: ${JSON.stringify(res.validation.issues)}`);
    assert.equal(res.validation.warningCount, 0, `${theme.id} had warnings: ${JSON.stringify(res.validation.issues)}`);
    assert.equal(res.extractedCards, 1, 'Partial sentence should be split in-place as 1 quote card');
    assert.ok(res.html.includes('前半句是普通铺垫'), 'Before text must remain');
    assert.ok(res.html.includes('后半句收束'), 'After text must remain');
    const plainRendered = res.html.replace(/<[^>]+>/g, '');
    assert.equal(
      plainRendered.split('真正锋利的核心洞察值得单独拎出来').length - 1,
      1,
      'Must replace in-place without duplicating the highlighted sentence'
    );
    assert.ok(
      plainRendered.indexOf('前半句是普通铺垫') < plainRendered.indexOf('真正锋利的核心洞察值得单独拎出来') &&
        plainRendered.indexOf('真正锋利的核心洞察值得单独拎出来') < plainRendered.indexOf('后半句收束'),
      'In-place split must preserve exact reading order'
    );
    assert.ok(!res.html.includes('<div'), 'Must never emit <div>');
    assert.ok(!res.html.includes('linear-gradient'), 'Must never emit linear-gradient');
  }

  // Test grammar apply replaces only anchored phrase
  const applied = applyGrammarSuggestion(md, annotations, 'gr-1');
  assert.equal(applied.applied, true);
  assert.ok(applied.text.includes('我们必须持续优化这段排版引擎代码。'));
  assert.ok(!applied.text.includes('不断持续地'));
});

test('compiler expands theme material snippet and preserves 0-error validation', () => {
  const md = '# 素材测试\n\n:::material[kepu-plain/tip]:::';
  const res = compileArticleToWechatHtml(md, [], {
    themeId: 'kepu-plain',
    resolveMaterial: (ref) =>
      ref === 'kepu-plain/tip'
        ? {
            id: 'tip',
            themeId: 'kepu-plain',
            kind: 'snippet',
            name: '提示块',
            category: '提示',
            html: '<section style="padding:12px;background:#F0FDFA;"><p style="margin:0;"><span leaf="">自定义素材块</span></p></section>',
            createdAt: '',
            updatedAt: '',
          }
        : undefined,
  });
  assert.ok(res.html.includes('自定义素材块'));
  assert.equal(res.validation.errorCount, 0);
  const check = validateWechatHtml(res.html);
  assert.equal(check.ok, true);
});

test('removed legacy themeId falls back smoothly to kepu-plain without throwing', () => {
  const md = '# 旧主题兼容回退测试\n\n这是一段仍引用已移除旧主题 ID 的文章正文。';
  const fallback = compileArticleToWechatHtml(md, [], { themeId: 'moyu-green' });
  const baseline = compileArticleToWechatHtml(md, [], { themeId: 'kepu-plain' });
  assert.equal(fallback.validation.errorCount, 0);
  assert.equal(fallback.html, baseline.html);
});

test('plain text normalizer infers headings without altering sentence wording', () => {
  const raw = '为什么工具应该克制\n\n这是一段正文原话。\n\n一、不要堆砌特效\n\n保持清晰是最重要的。';
  const normalized = normalizePlainTextToMarkdown(raw);
  assert.ok(normalized.startsWith('# 为什么工具应该克制'));
  assert.ok(normalized.includes('## 一、不要堆砌特效'));
  assert.ok(normalized.includes('这是一段正文原话。'));
  assert.ok(normalized.includes('保持清晰是最重要的。'));
});

test('original zero-box themes compile cleanly with header/footer images and no unwanted boilerplate', () => {
  const md = [
    '# 为什么天是蓝色的',
    '',
    '> 这一段在零底色板主题中应作为普通引用，不自动加刊首按语底框。',
    '',
    '## 瑞利散射的直觉解释',
    '',
    '短波长的蓝光更容易在大气分子之间被四面八方散射开来。',
    '',
    '## 晚霞为什么偏红',
    '',
    '太阳贴近地平线时，光线穿过更厚的大气层，蓝光散射殆尽。',
  ].join('\n');

  for (const cfg of [KEPU_PLAIN_THEME, YETAN_INK_THEME]) {
    const res = compileArticleToWechatHtml(md, [], {
      themeId: cfg.id,
      headerImage: '/media/materials/kepu-plain/images/header.png',
      footerImage: 'https://example.com/footer.png',
    });
    assert.equal(res.validation.errorCount, 0, `${cfg.id} errors: ${JSON.stringify(res.validation.issues)}`);
    assert.equal(res.validation.warningCount, 0, `${cfg.id} warnings: ${JSON.stringify(res.validation.issues)}`);
    assert.ok(res.html.includes('header.png'), `${cfg.id} should render headerImage`);
    assert.ok(res.html.includes('footer.png'), `${cfg.id} should render footerImage`);
    assert.ok(res.localImages.includes('/media/materials/kepu-plain/images/header.png'));
    assert.ok(!res.html.includes('核心导读'), 'Must not render intro label');
    assert.ok(!res.html.includes('感谢阅读'), 'Must not render closing thank-you');
    assert.ok(!res.html.includes('ISSUE '), 'Must not render issue number');
  }

  // Test live override without saving
  const override = cloneThemeConfig(KEPU_PLAIN_THEME, {
    palette: { ...KEPU_PLAIN_THEME.palette, primary: '#1D4ED8' },
  });
  const checked = validateThemeConfig(override);
  assert.equal(checked.ok, true);
  const live = compileArticleToWechatHtml(md, [], {
    themeId: 'kepu-plain',
    themeConfigOverride: override,
    showSignature: true,
    author: '测试作者',
    authorBio: '测试简介',
  });
  assert.ok(live.html.includes('#1D4ED8'));
  assert.ok(live.html.includes('测试作者'));
});

test('external HTML sanitizer converts divs, strips forbidden attrs/CSS, flattens gradients, and wraps leaf spans', () => {
  const dirty = `
    <style>.foo { color: red; }</style>
    <script>alert(1)</script>
    <div class="box" id="x1" onclick="evil()" style="position:fixed;display:grid;background:linear-gradient(90deg, #ff6600, #ffcc00);padding:12px;">
      <p style="color:var(--brand);font-size:14px;">你好，这是一段来自外部的模板文字。</p>
    </div>
  `;
  const res = sanitizeWechatHtml(dirty, { mapToThemePalette: KEPU_PLAIN_THEME.palette });
  assert.equal(res.validation.errorCount, 0, `Sanitizer errors: ${JSON.stringify(res.validation.issues)}`);
  assert.ok(!res.html.includes('<div'), 'Must convert div to section');
  assert.ok(!res.html.includes('<style'), 'Must strip style tag');
  assert.ok(!res.html.includes('<script'), 'Must strip script tag');
  assert.ok(!res.html.includes('class='), 'Must strip class attr');
  assert.ok(!res.html.includes('onclick='), 'Must strip event handler');
  assert.ok(!res.html.includes('position:fixed'), 'Must strip fixed positioning');
  assert.ok(!res.html.includes('var(--'), 'Must strip CSS vars');
  assert.ok(!res.html.includes('linear-gradient'), 'Must flatten gradients');
  assert.ok(res.html.includes('<span leaf="">'), 'Must wrap text with span leaf');
  assert.ok(res.html.includes(KEPU_PLAIN_THEME.palette.primary), 'Must map accent color to theme primary');
  assert.ok(res.changes.length >= 4);
});

test('storage supports JSON theme CRUD and custom material categories lifecycle', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'towriting-p2-'));
  try {
    const store = new FileStorage(tmpRoot);
    const themes = store.listThemeConfigs();
    assert.ok(themes.some((t) => t.id === 'kepu-plain'));
    assert.ok(themes.some((t) => t.id === 'yetan-ink'));
    assert.ok(!themes.some((t) => t.id === 'moyu-green'));

    // Create custom theme
    const created = store.saveThemeConfig(
      cloneThemeConfig(KEPU_PLAIN_THEME, { id: 'test-night', name: '夜读测试', readonly: false })
    );
    assert.equal(created.id, 'test-night');
    assert.ok(store.getThemeConfig('test-night'));

    // Custom material categories
    const cats = store.saveMaterialCategories('test-night', ['首图', '尾图', '科普配图']);
    assert.deepEqual(cats, ['首图', '尾图', '科普配图']);
    store.upsertSnippetMaterial({
      themeId: 'test-night',
      name: '测试片段',
      category: '科普配图',
      html: '<section><p><span leaf="">片段</span></p></section>',
    });
    const renamed = store.renameMaterialCategory('test-night', '科普配图', '科学图示');
    assert.equal(renamed.updatedCount, 1);
    assert.ok(renamed.categories.includes('科学图示'));
    const deleted = store.deleteMaterialCategory('test-night', '科学图示');
    assert.equal(deleted.reassignedCount, 1);
    assert.equal(store.listMaterials('test-night')[0].category, '未分类');

    assert.equal(store.deleteThemeConfig('test-night'), true);
    assert.equal(store.getThemeConfig('test-night'), undefined);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('custom sized image and WeChat-safe surround directives compile with 0 errors and no forbidden CSS', () => {
  const md = [
    '# 透明线条与包围排版测试',
    '',
    ':::img[/media/materials/common/images/line-hair-fade.svg|width=68%|align=center|mt=14|mb=14]:::',
    '',
    ':::surround[top=/media/materials/common/images/line-teal-accent.svg|bottom=/media/materials/common/images/line-teal-accent.svg|w=74%|align=center]',
    '上下夹击文字保持居中留白与克制点缀。',
    ':::',
    '',
    ':::surround[left=/media/materials/common/images/bracket-left-ink.svg|right=/media/materials/common/images/bracket-right-ink.svg|w=26px|align=center]',
    '左右包围采用微信原生 flex 三栏，绝不使用绝对定位。',
    ':::',
  ].join('\n');

  const res = compileArticleToWechatHtml(md, [], { themeId: 'kepu-plain' });
  assert.equal(res.validation.errorCount, 0, JSON.stringify(res.validation.issues));
  assert.equal(res.validation.warningCount, 0, JSON.stringify(res.validation.issues));
  assert.ok(res.html.includes('width:68%'));
  assert.ok(res.html.includes('display:flex'));
  assert.ok(res.html.includes('width:26px'));
  assert.ok(!res.html.includes('position:absolute'));
  assert.ok(!res.html.includes('float:'));
  assert.ok(!res.html.includes('<div'));
  assert.ok(res.localImages.length >= 3);
});

test('normalizer and compiler handle parenthesized Chinese headings and single-newline paragraphs', () => {
  const raw = '第一段话在这里结束。\n第二段话紧跟着换行。\n（二）理论背景\n第三段是理论解释。';
  const normalized = normalizePlainTextToMarkdown(raw);
  assert.ok(normalized.includes('## （二）理论背景'));
  assert.ok(normalized.includes('第一段话在这里结束。\n\n第二段话紧跟着换行。'));

  const res = compileArticleToWechatHtml(raw, [], { themeId: 'kepu-plain' });
  const pCount = (res.html.match(/<p\b/g) || []).length;
  assert.ok(pCount >= 4, `Expected >=4 separate <p> blocks, got ${pCount}`);
  assert.equal(res.validation.errorCount, 0);
});

test('inline customBg highlight and :::bg block compile cleanly with 0 errors', () => {
  const md = [
    '# 背景色测试',
    '',
    '这一句里有个需要强调的重点词组。',
    '',
    ':::bg[#FAF3E3|p=16|r=8]',
    '这里是整块暖米底色区域。',
    ':::',
  ].join('\n');

  const anns: AnnotationItem[] = [
    {
      id: 'bg-1',
      kind: 'highlight',
      quote: '需要强调的重点词组',
      reason: '自定义底色',
      status: 'active',
      enabledForLayout: true,
      styleVariant: 'inline_highlight',
      customBg: '#CCFBF1',
      source: 'manual',
    },
  ];

  const res = compileArticleToWechatHtml(md, anns, { themeId: 'kepu-plain' });
  assert.equal(res.validation.errorCount, 0, JSON.stringify(res.validation.issues));
  assert.equal(res.validation.warningCount, 0, JSON.stringify(res.validation.issues));
  assert.ok(res.html.includes('background:#CCFBF1'), 'Should apply custom inline bg color');
  assert.ok(res.html.includes('background:#FAF3E3'), 'Should apply block bg color');
  assert.ok(!res.html.includes('<div'));
});

test('surround block applies inline annotations and custom sentence typography with 0 errors', () => {
  const md = [
    '# 测试',
    '',
    ':::surround[left=/media/materials/common/images/bracket-left-ink.svg|right=/media/materials/common/images/bracket-right-ink.svg|w=28px|align=center]',
    '被包围的这句金句也可以单独放大变色加粗',
    ':::',
    '',
    '普通段落里的一句独立样式测试文字。',
  ].join('\n');

  const anns: AnnotationItem[] = [
    {
      id: 'sur-style',
      kind: 'highlight',
      quote: '被包围的这句金句也可以单独放大变色加粗',
      reason: '单句样式',
      status: 'active',
      enabledForLayout: true,
      styleVariant: 'inline_highlight',
      customFontSize: 19,
      customColor: '#2D6E56',
      customBold: true,
      customItalic: true,
      customLetterSpacing: 1,
      customBg: '#E3EFE9',
      source: 'manual',
    },
    {
      id: 'plain-style',
      kind: 'highlight',
      quote: '独立样式测试文字',
      reason: '仅调字号颜色',
      status: 'active',
      enabledForLayout: true,
      styleVariant: 'none',
      customFontSize: 20,
      customColor: '#9F1239',
      customUnderline: true,
      source: 'manual',
    },
  ];

  const res = compileArticleToWechatHtml(md, anns, { themeId: 'kepu-plain' });
  assert.equal(res.validation.errorCount, 0);
  assert.ok(res.html.includes('font-size:19px'), 'Surrounded sentence should receive custom font-size');
  assert.ok(res.html.includes('color:#2D6E56'), 'Surrounded sentence should receive custom color');
  assert.ok(res.html.includes('font-style:italic'), 'Surrounded sentence should receive italic');
  assert.ok(res.html.includes('letter-spacing:1px'), 'Surrounded sentence should receive letter-spacing');
  assert.ok(res.html.includes('background:#E3EFE9'), 'Surrounded sentence should receive custom bg');
  assert.ok(res.html.includes('font-size:20px'), 'styleVariant none with custom styles must still compile');
  assert.ok(res.html.includes('color:#9F1239'), 'styleVariant none with custom color must still compile');
  assert.ok(res.html.includes('text-decoration:underline'), 'customUnderline must compile');
});

test('quote_card and conflict_callout apply unified card tinting (color, bg, fontSize) with 0 errors', () => {
  const md = [
    '# 卡片联动改色测试',
    '',
    '这是一整段作为金句卡渲染的核心结论。',
    '',
    '前面铺垫一句，但是真正颠覆认知的转折句在这里，后面收尾。',
  ].join('\n');

  const anns: AnnotationItem[] = [
    {
      id: 'qc-tint',
      kind: 'highlight',
      quote: '这是一整段作为金句卡渲染的核心结论。',
      reason: '金句改色',
      status: 'active',
      enabledForLayout: true,
      styleVariant: 'quote_card',
      customColor: '#9F1239',
      customBg: '#FFF1F2',
      customFontSize: 18,
      customItalic: true,
      source: 'manual',
    },
    {
      id: 'cf-tint',
      kind: 'conflict',
      quote: '但是真正颠覆认知的转折句在这里',
      reason: '冲突句改色',
      status: 'active',
      enabledForLayout: true,
      styleVariant: 'conflict_callout',
      customColor: '#1E3A8A',
      customBg: '#DBEAFE',
      customFontSize: 17,
      source: 'manual',
    },
  ];

  for (const theme of listThemes()) {
    const res = compileArticleToWechatHtml(md, anns, { themeId: theme.id });
    assert.equal(res.validation.errorCount, 0, `${theme.id} errors: ${JSON.stringify(res.validation.issues)}`);
    assert.equal(res.validation.warningCount, 0, `${theme.id} warnings: ${JSON.stringify(res.validation.issues)}`);
    assert.ok(res.html.includes('#9F1239'), `${theme.id} quote_card must apply customColor`);
    assert.ok(res.html.includes('#FFF1F2'), `${theme.id} quote_card must apply customBg`);
    assert.ok(res.html.includes('font-size:18px'), `${theme.id} quote_card must apply customFontSize`);
    assert.ok(res.html.includes('font-style:italic'), `${theme.id} quote_card must apply customItalic`);
    assert.ok(res.html.includes('#1E3A8A'), `${theme.id} conflict_callout must apply customColor`);
    assert.ok(res.html.includes('#DBEAFE'), `${theme.id} conflict_callout must apply customBg`);
    assert.ok(res.html.includes('font-size:17px'), `${theme.id} conflict_callout must apply customFontSize`);
  }
});

test('all themes compile cleanly across plain, editorial, and rich densities and auto-upgrade starter JSON', () => {
  const md = [
    '# 排版力度全档位验证',
    '',
    '> 这是导语摘要。',
    '',
    '## 第一章 开头',
    '',
    '正文一段话。',
    '',
    '- 第一条列表',
    '- 第二条列表',
    '',
    '---',
    '',
    '## 结语',
    '',
    '收尾一句。',
  ].join('\n');

  for (const theme of listThemes()) {
    for (const density of ['plain', 'editorial', 'rich'] as const) {
      const res = compileArticleToWechatHtml(md, [], { themeId: theme.id, density });
      assert.equal(res.validation.errorCount, 0, `${theme.id}/${density} errors: ${JSON.stringify(res.validation.issues)}`);
      assert.equal(res.validation.warningCount, 0, `${theme.id}/${density} warnings: ${JSON.stringify(res.validation.issues)}`);
      assert.ok(!res.html.includes('<div'), `${theme.id}/${density} must not emit div`);
      assert.ok(!res.html.includes('linear-gradient'), `${theme.id}/${density} must not emit gradients`);
    }
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'towriting-v2-'));
  try {
    const themesDir = path.join(tmpRoot, 'data', 'themes');
    fs.mkdirSync(themesDir, { recursive: true });
    fs.writeFileSync(
      path.join(themesDir, 'kepu-plain.json'),
      JSON.stringify({ ...KEPU_PLAIN_THEME, schemaVersion: 1, defaults: { ...KEPU_PLAIN_THEME.defaults, showIntroQuote: false } }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(themesDir, 'custom-user.json'),
      JSON.stringify({ ...KEPU_PLAIN_THEME, id: 'custom-user', name: '我的自定义', schemaVersion: 1 }),
      'utf8'
    );
    const store = new FileStorage(tmpRoot);
    const kepu = store.getThemeConfig('kepu-plain');
    assert.equal(kepu?.schemaVersion, 2);
    assert.equal(kepu?.defaults.showIntroQuote, true);
    const custom = store.getThemeConfig('custom-user');
    assert.equal(custom?.name, '我的自定义');
    assert.equal(custom?.schemaVersion, 1);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('customLabel edits and hides quote_card and conflict_callout labels cleanly', () => {
  const md = [
    '# 标签编辑测试',
    '',
    '第一段金句测试文字内容在这里。',
    '',
    '第二段冲突测试文字内容在这里。',
    '',
    '第三段隐藏标签的金句文字在这里。',
  ].join('\n');

  const anns: AnnotationItem[] = [
    {
      id: 'lb-1',
      kind: 'highlight',
      quote: '第一段金句测试文字内容在这里。',
      reason: '自定义标签',
      status: 'active',
      enabledForLayout: true,
      styleVariant: 'quote_card',
      customLabel: '核心洞见',
      source: 'manual',
    },
    {
      id: 'lb-2',
      kind: 'conflict',
      quote: '第二段冲突测试文字内容在这里。',
      reason: '自定义冲突标签',
      status: 'active',
      enabledForLayout: true,
      styleVariant: 'conflict_callout',
      customLabel: '反常识提醒',
      source: 'manual',
    },
    {
      id: 'lb-3',
      kind: 'highlight',
      quote: '第三段隐藏标签的金句文字在这里。',
      reason: '隐藏标签',
      status: 'active',
      enabledForLayout: true,
      styleVariant: 'quote_card',
      customLabel: '',
      source: 'manual',
    },
  ];

  const res = compileArticleToWechatHtml(md, anns, { themeId: 'kepu-plain' });
  assert.equal(res.validation.errorCount, 0);
  assert.equal(res.validation.warningCount, 0);
  assert.ok(res.html.includes('核心洞见'), 'Should render custom quote_card label');
  assert.ok(res.html.includes('反常识提醒'), 'Should render custom conflict_callout label');
  assert.ok(!res.html.includes('HIGHLIGHT · 金句'), 'Hidden/custom labels should replace default');
});

test('distill prompt builder and JSON parser handle both themes and snippets cleanly', () => {
  const themePrompt = buildDistillPrompt('theme');
  assert.ok(themePrompt.includes('slotTemplates'));
  assert.ok(themePrompt.includes('editorial_bar'));
  const snippetPrompt = buildDistillPrompt('snippet');
  assert.ok(snippetPrompt.includes('span leaf'));

  const agentThemeOutput = [
    '好的，已为你蒸馏完成：',
    '```json',
    JSON.stringify({
      id: 'warm-weekly',
      name: '暖陶 · 周刊',
      englishName: 'Warm Weekly',
      description: '温和陶土橙周刊风',
      palette: { primary: '#C2410C' },
      variants: { cover: 'editorial_bar', quoteCard: 'corner_quote' },
      slotTemplates: {
        divider: '<div class="bad" style="background:linear-gradient(#f90,#fc0);text-align:center;">分隔</div>',
      },
    }),
    '```',
  ].join('\n');

  const parsedTheme = parseDistillResult(agentThemeOutput);
  assert.equal(parsedTheme.error, undefined);
  assert.equal(parsedTheme.kind, 'theme');
  assert.equal(parsedTheme.theme?.name, '暖陶 · 周刊');
  assert.equal(parsedTheme.theme?.schemaVersion, 2);
  assert.ok(!parsedTheme.theme?.slotTemplates?.divider?.includes('<div'));
  assert.ok(!parsedTheme.theme?.slotTemplates?.divider?.includes('linear-gradient'));
  assert.ok(parsedTheme.theme?.slotTemplates?.divider?.includes('<span leaf="">'));

  const parsedSnippet = parseDistillResult(
    JSON.stringify({
      name: '蒸馏分割线',
      category: '线条片段',
      description: '简洁细线',
      html: '<div class="line"><p>分隔文字</p></div>',
    })
  );
  assert.equal(parsedSnippet.kind, 'snippet');
  assert.equal(parsedSnippet.validation.errorCount, 0);
  assert.ok(!parsedSnippet.snippet?.html.includes('<div'));
});

test('interactive gallery directives (swipe, carousel, expand) compile with 0 errors and valid SMIL SVG', () => {
  const md = [
    '# 互动图集测试',
    '',
    ':::swipe[https://example.com/1.jpg|/media/materials/common/images/2.jpg|w=80%|gap=12|ratio=4:3|r=8]:::',
    '',
    ':::carousel[https://example.com/a.jpg|https://example.com/b.jpg|interval=3|ratio=16:9|r=8]:::',
    '',
    ':::expand[https://example.com/cover.jpg|https://example.com/detail.jpg|label=点击展开长图|ratio=16:9|eratio=3:4|r=8]:::',
  ].join('\n');

  const res = compileArticleToWechatHtml(md, [], { themeId: 'kepu-plain' });
  assert.equal(res.validation.errorCount, 0, JSON.stringify(res.validation.issues));
  assert.equal(res.validation.warningCount, 0, JSON.stringify(res.validation.issues));
  assert.ok(res.html.includes('overflow-x:auto'), 'swipe must emit horizontal scroll flex');
  assert.ok(res.html.includes('<svg'), 'carousel and expand must emit inline SVG');
  assert.ok(res.html.includes('repeatCount="indefinite"'), 'carousel must animate indefinitely');
  assert.ok(res.html.includes('begin="click"'), 'expand must trigger on click');
  assert.ok(!res.html.includes(' id='), 'SVG SMIL must not use id attributes');
  assert.ok(!res.html.includes('<script'), 'Must never emit script tags');
  assert.ok(res.localImages.includes('/media/materials/common/images/2.jpg'), 'Must collect local images');
  assert.ok(res.html.includes('margin:18px 0px 22px;'), 'Gallery directives must include px unit on padX');
});

test('all default themes use pure black body text and 0px horizontal margin', () => {
  for (const theme of listThemes()) {
    assert.equal(theme.palette.body.toLowerCase(), '#000000', `${theme.id} body text must be #000000`);
    const compiled = compileArticleToWechatHtml('# 标题\n\n正文段落。', [], { themeId: theme.id });
    assert.ok(compiled.html.includes('color:#000000'), `${theme.id} compiled HTML must use black body color`);
    assert.ok(compiled.html.includes('margin:0 0px 1') || compiled.html.includes('margin:0 0 '), `${theme.id} paragraph must have 0 horizontal margin`);
  }
});
