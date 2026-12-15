import { getProductConditionLabel, PublicCatalogPayload } from '../types/inventory';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function shrinkPhotoForEmbed(src: string, maxWidth = 420, quality = 0.65): Promise<string> {
  if (!src) return '';
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch {
        resolve(src);
      }
    };
    img.onerror = () => resolve('');
    img.src = src;
  });
}

function extractPrimaryPhoneDigits(phoneStr: string): string {
  const firstSegment = phoneStr.split('-')[0] || phoneStr;
  return firstSegment.replace(/\D/g, '');
}

export function buildGoogleSiteEmbedHtml(
  payload: PublicCatalogPayload,
  options: { includeImages: boolean }
): string {
  const primaryDigits = extractPrimaryPhoneDigits(payload.storePhone);
  const categories = Array.from(new Set(payload.items.map((i) => i.category).filter(Boolean)));
  const itemsJson = JSON.stringify(
    payload.items.map((it) => ({
      id: it.id,
      category: it.category,
      model: it.model,
      description: it.description,
      photo: options.includeImages ? it.photos[0] || '' : '',
      intendedPrice: it.intendedPrice,
      warrantyMonths: it.warrantyMonths,
      conditionLabel: getProductConditionLabel(it.condition),
      quantity: it.quantity,
    }))
  ).replace(/</g, '\\u003c');

  const safeTitle = escapeHtml(payload.headline || payload.storeName);
  const safeStore = escapeHtml(payload.storeName);
  const safePhone = escapeHtml(payload.storePhone);
  const safeAddress = escapeHtml(payload.storeAddress);
  const safeIntro = escapeHtml(payload.introText || '');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safeTitle} — ${safeStore}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; line-height: 1.5; }
  .wrap { max-width: 1120px; margin: 0 auto; padding: 20px 16px 40px; }
  .hero { background: #09090b; color: #f8fafc; border-radius: 16px; padding: 22px 20px; margin-bottom: 18px; border: 1px solid #27272a; }
  .hero-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; }
  .brand { font-size: 13px; font-weight: 700; color: #facc15; letter-spacing: 0.02em; }
  .hero h1 { font-size: 22px; font-weight: 800; margin-top: 4px; color: #ffffff; }
  .hero p { font-size: 13px; color: #a1a1aa; margin-top: 6px; max-width: 700px; }
  .hero-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
  .btn-call { display: inline-block; background: #facc15; color: #09090b; text-decoration: none; font-weight: 800; font-size: 13px; padding: 10px 16px; border-radius: 10px; }
  .btn-zalo { display: inline-block; background: #18181b; color: #f4f4f5; border: 1px solid #3f3f46; text-decoration: none; font-weight: 700; font-size: 13px; padding: 10px 16px; border-radius: 10px; }
  .controls { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 16px; align-items: center; }
  .search { flex: 1; min-width: 220px; padding: 10px 14px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 14px; background: #fff; outline: none; }
  .search:focus { border-color: #eab308; }
  .cats { display: flex; flex-wrap: wrap; gap: 6px; }
  .cat-btn { border: 1px solid #cbd5e1; background: #fff; color: #334155; padding: 8px 12px; border-radius: 8px; font-size: 12px; font-weight: 700; cursor: pointer; }
  .cat-btn.active { background: #09090b; color: #facc15; border-color: #09090b; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 14px; }
  .card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; }
  .thumb { width: 100%; aspect-ratio: 4 / 3; background: #f1f5f9; display: flex; align-items: center; justify-content: center; overflow: hidden; }
  .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .thumb-empty { font-size: 12px; font-weight: 700; color: #64748b; padding: 12px; text-align: center; }
  .body { padding: 14px; display: flex; flex-direction: column; flex: 1; gap: 6px; }
  .meta { font-size: 12px; color: #64748b; font-weight: 600; }
  .title { font-size: 15px; font-weight: 800; color: #0f172a; line-height: 1.35; }
  .desc { font-size: 12px; color: #475569; white-space: pre-line; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .foot { margin-top: auto; padding-top: 10px; border-top: 1px solid #f1f5f9; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .price { font-size: 16px; font-weight: 800; color: #b45309; font-variant-numeric: tabular-nums; }
  .order-link { font-size: 12px; font-weight: 700; color: #09090b; background: #fef08a; padding: 6px 10px; border-radius: 8px; text-decoration: none; white-space: nowrap; }
  .empty { text-align: center; padding: 40px 16px; color: #64748b; font-size: 14px; background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; }
  .footer { margin-top: 24px; text-align: center; font-size: 12px; color: #64748b; }
</style>
</head>
<body>
<div class="wrap">
  <div class="hero">
    <div class="hero-top">
      <div>
        <div class="brand">${safeStore}</div>
        <h1>${safeTitle}</h1>
      </div>
    </div>
    ${safeIntro ? `<p>${safeIntro}</p>` : ''}
    <div class="hero-actions">
      ${primaryDigits ? `<a class="btn-call" href="tel:${primaryDigits}">Gọi đặt hàng: ${safePhone}</a>` : ''}
      ${primaryDigits ? `<a class="btn-zalo" href="https://zalo.me/${primaryDigits}" target="_blank" rel="noopener noreferrer">Nhắn Zalo tư vấn</a>` : ''}
    </div>
  </div>

  <div class="controls">
    <input id="q" class="search" type="text" placeholder="Tìm theo tên máy, hãng, công suất..." />
    <div id="cats" class="cats">
      <button type="button" class="cat-btn active" data-cat="ALL">Tất cả (${payload.items.length})</button>
      ${categories.map((c) => `<button type="button" class="cat-btn" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}
    </div>
  </div>

  <div id="grid" class="grid"></div>
  <div id="empty" class="empty" style="display:none;">Không tìm thấy sản phẩm phù hợp. Vui lòng liên hệ ${safePhone} để được báo giá trực tiếp.</div>

  <div class="footer">
    <strong>${safeStore}</strong> · ${safeAddress} · Hotline: ${safePhone}
  </div>
</div>

<script>
(function(){
  var ITEMS = ${itemsJson};
  var SHOW_PRICES = ${payload.showPrices ? 'true' : 'false'};
  var PHONE = ${JSON.stringify(primaryDigits)};
  var activeCat = 'ALL';
  var qEl = document.getElementById('q');
  var gridEl = document.getElementById('grid');
  var emptyEl = document.getElementById('empty');
  var catBtns = document.querySelectorAll('.cat-btn');

  function fmt(n){
    if (!n || n <= 0) return 'Liên hệ báo giá';
    return Number(n).toLocaleString('vi-VN') + 'đ';
  }
  function esc(s){
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function render(){
    var q = (qEl.value || '').trim().toLowerCase();
    var filtered = ITEMS.filter(function(it){
      if (activeCat !== 'ALL' && it.category !== activeCat) return false;
      if (!q) return true;
      return (it.model + ' ' + it.category + ' ' + it.description).toLowerCase().indexOf(q) !== -1;
    });
    if (!filtered.length){
      gridEl.innerHTML = '';
      emptyEl.style.display = 'block';
      return;
    }
    emptyEl.style.display = 'none';
    gridEl.innerHTML = filtered.map(function(it){
      var imgHtml = it.photo
        ? '<img src="' + esc(it.photo) + '" alt="' + esc(it.model) + '" />'
        : '<div class="thumb-empty">' + esc(it.category) + '</div>';
      var priceText = SHOW_PRICES ? fmt(it.intendedPrice) : 'Liên hệ báo giá';
      var cta = PHONE ? '<a class="order-link" href="https://zalo.me/' + PHONE + '" target="_blank" rel="noopener noreferrer">Hỏi mua</a>' : '';
      return '<div class="card">' +
        '<div class="thumb">' + imgHtml + '</div>' +
        '<div class="body">' +
          '<div class="meta">' + esc(it.category) + ' · ' + esc(it.conditionLabel) + ' · BH ' + it.warrantyMonths + ' tháng</div>' +
          '<div class="title">' + esc(it.model) + '</div>' +
          (it.description ? '<div class="desc">' + esc(it.description) + '</div>' : '') +
          '<div class="foot"><span class="price">' + esc(priceText) + '</span>' + cta + '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }
  qEl.addEventListener('input', render);
  catBtns.forEach(function(btn){
    btn.addEventListener('click', function(){
      activeCat = btn.getAttribute('data-cat') || 'ALL';
      catBtns.forEach(function(b){ b.classList.remove('active'); });
      btn.classList.add('active');
      render();
    });
  });
  render();
})();
</script>
</body>
</html>`;
}
