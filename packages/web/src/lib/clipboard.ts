/**
 * 零失真公众号富文本剪贴板写入方案：
 * 通过监听 copy 事件直接写入原始 text/html 与 text/plain，避免浏览器序列化器注入脏样式。
 */
export function copyWechatRichHtml(html: string): boolean {
  const temp = document.createElement('div');
  temp.innerHTML = html;
  const plainText = temp.innerText || temp.textContent || '';

  const ta = document.createElement('textarea');
  let ok = false;
  const handler = (e: ClipboardEvent) => {
    if (!e.clipboardData) return;
    e.clipboardData.setData('text/html', html);
    e.clipboardData.setData('text/plain', plainText);
    e.preventDefault();
  };

  try {
    document.addEventListener('copy', handler, { once: true });
    ta.value = plainText;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  } finally {
    if (ta.parentNode) ta.parentNode.removeChild(ta);
    document.removeEventListener('copy', handler);
  }
  return ok;
}

export async function copyPlainText(text: string): Promise<boolean> {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fallback below
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  } finally {
    if (ta.parentNode) ta.parentNode.removeChild(ta);
  }
  return ok;
}
