import type {
  BudgetPersona,
  CampaignStatus,
  CartOptimizationResult,
  OptimizationMode,
  ProductCandidate,
  RecommendationResult,
  ScoredCandidate,
  WarehouseRegion,
} from '../core/types.ts';

const chatStream = document.getElementById('chat-stream') as HTMLElement;
const chatForm = document.getElementById('chat-form') as HTMLFormElement;
const chatInput = document.getElementById('chat-input') as HTMLTextAreaElement;
const sendButton = document.getElementById('send-button') as HTMLButtonElement;
const artemisToggle = document.getElementById('artemis-toggle') as HTMLInputElement;
const regionSelect = document.getElementById('region-select') as HTMLSelectElement;
const campaignPill = document.getElementById('campaign-pill') as HTMLElement;

const toolsDialog = document.getElementById('tools-dialog') as HTMLDialogElement;
const openToolsBtn = document.getElementById('open-tools-btn') as HTMLButtonElement;
const closeToolsBtn = document.getElementById('close-tools-btn') as HTMLButtonElement;
const wrapForm = document.getElementById('wrap-form') as HTMLFormElement;
const wrapUrlInput = document.getElementById('wrap-url-input') as HTMLInputElement;
const wrapOutput = document.getElementById('wrap-output') as HTMLElement;
const catalogCount = document.getElementById('catalog-count') as HTMLElement;
const catalogList = document.getElementById('catalog-list') as HTMLUListElement;

function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')}đ`;
}

function getSelectedPersona(): BudgetPersona {
  const checked = document.querySelector('input[name="persona"]:checked') as HTMLInputElement | null;
  return checked?.value === 'QUALITY_FIRST' ? 'QUALITY_FIRST' : 'VALUE_FIRST';
}

function getSelectedOptimizeMode(): OptimizationMode {
  const checked = document.querySelector('input[name="optimize"]:checked') as HTMLInputElement | null;
  const val = checked?.value;
  if (val === 'LOWEST_PRICE' || val === 'SAME_SHOP' || val === 'FASTEST_DELIVERY') {
    return val;
  }
  return 'BALANCED';
}

function getSelectedRegion(): WarehouseRegion {
  const val = regionSelect.value;
  return val === 'HN' || val === 'VN_OTHER' ? val : 'HCM';
}

function formatDeliveryEtaClient(hours: number): string {
  if (hours <= 4) return `~${hours} giờ (Hỏa Tốc)`;
  if (hours <= 24) return '~1 ngày (nội vùng)';
  return `~${Math.ceil(hours / 24)} ngày`;
}

// Modern Web Guidance: ime-safe-enter-submit (isComposing + keyCode 229 + Safari compositionend timeStamp)
let lastCompositionEndAt: number | null = null;
chatInput.addEventListener('compositionend', (event) => {
  lastCompositionEndAt = event.timeStamp;
});

chatInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();

    if (event.isComposing || event.keyCode === 229) {
      return;
    }

    if (lastCompositionEndAt !== null && Math.abs(event.timeStamp - lastCompositionEndAt) < 50) {
      return;
    }

    chatForm.requestSubmit();
  }
});

// Modern Web Guidance: light-dismiss-a-dialog fallback for browsers lacking closedby="any"
if (!('closedBy' in HTMLDialogElement.prototype)) {
  toolsDialog.addEventListener('click', (event) => {
    if (event.target !== toolsDialog) return;
    const rect = toolsDialog.getBoundingClientRect();
    const isDialogContent =
      rect.top <= event.clientY &&
      event.clientY <= rect.top + rect.height &&
      rect.left <= event.clientX &&
      event.clientX <= rect.left + rect.width;
    if (isDialogContent) return;
    toolsDialog.close();
  });
}

openToolsBtn.addEventListener('click', async () => {
  toolsDialog.showModal();
  await refreshCatalogList();
});

closeToolsBtn.addEventListener('click', () => {
  toolsDialog.close();
});

async function refreshCampaignBanner(): Promise<void> {
  try {
    const res = await fetch('/api/campaign');
    const data = (await res.json()) as CampaignStatus;
    if (data.show_pre_sale_alert) {
      campaignPill.textContent = `⚡ Sắp ${data.next_campaign_name}: Còn ${data.hours_until_next}h — Thêm giỏ ngay!`;
    } else if (data.is_sale_day_today) {
      campaignPill.textContent = `🔥 Hôm nay ${data.next_campaign_name} đang diễn ra`;
    } else {
      campaignPill.textContent = `📅 Mốc Sale kế tiếp: ${data.next_campaign_name} (còn ${data.hours_until_next}h)`;
    }
  } catch {
    campaignPill.textContent = '🛡️ Chế độ kiểm định Shopee Mall Zero-API';
  }
}

async function refreshCatalogList(): Promise<void> {
  try {
    const res = await fetch('/api/catalog');
    const data = (await res.json()) as { products: ProductCandidate[] };
    catalogCount.textContent = String(data.products.length);
    catalogList.replaceChildren();
    for (const item of data.products) {
      const li = document.createElement('li');
      li.textContent = `${item.name} — ${formatVnd(item.current_price)} (${item.shop_name})`;
      catalogList.appendChild(li);
    }
  } catch {
    catalogCount.textContent = '0';
  }
}

function buildProductCard(pick: ScoredCandidate, isTop1: boolean, fallbackMallUrl: string): HTMLElement {
  const article = document.createElement('article');
  article.className = isTop1 ? 'product-card product-card--top1' : 'product-card';

  const header = document.createElement('header');
  const badges = document.createElement('div');
  badges.className = 'card-badges';

  const rankPill = document.createElement('span');
  rankPill.className = 'rank-pill';
  rankPill.textContent = isTop1 ? '🏆 TOP 1 — LỰA CHỌN TỐT NHẤT' : '🥈 TOP 2 — PHƯƠNG ÁN THAY THẾ';

  const scorePill = document.createElement('span');
  scorePill.className = 'score-pill';
  scorePill.textContent = `${Math.round(pick.score)}/100`;

  badges.append(rankPill, scorePill);

  const title = document.createElement('h3');
  const titleLink = document.createElement('a');
  titleLink.href = pick.affiliate_url;
  titleLink.target = '_blank';
  titleLink.rel = 'noopener noreferrer';
  titleLink.title = 'Xem thông số & tồn kho thực tế';
  titleLink.textContent = pick.name;
  title.appendChild(titleLink);

  const shopMeta = document.createElement('div');
  shopMeta.className = 'shop-meta';
  const shopLink = document.createElement('a');
  shopLink.href = fallbackMallUrl || pick.affiliate_url;
  shopLink.target = '_blank';
  shopLink.rel = 'noopener noreferrer';
  shopLink.title = 'Mở trang gian hàng chính thức';
  shopLink.textContent = pick.shop_name;
  const etaStr =
    pick.effective_delivery_hours !== undefined
      ? ` • Giao ${formatDeliveryEtaClient(pick.effective_delivery_hours)}`
      : '';
  shopMeta.append(
    shopLink,
    ` • ${pick.rating.toFixed(1)}⭐ • Đã bán ${pick.sold_count.toLocaleString('vi-VN')}${etaStr}`,
  );

  header.append(badges, title, shopMeta);

  const content = document.createElement('div');
  content.className = 'card-content';

  const leftCol = document.createElement('div');
  const priceBlock = document.createElement('div');
  priceBlock.className = 'price-block';

  const finalPrice = document.createElement('span');
  finalPrice.className = 'price-final';
  finalPrice.textContent = `~${formatVnd(pick.current_price)}`;

  const listPrice = document.createElement('span');
  listPrice.className = 'price-list';
  listPrice.textContent = formatVnd(pick.official_list_price);

  priceBlock.append(finalPrice, listPrice);

  const prosList = document.createElement('ul');
  prosList.className = 'pros-list';
  for (const pro of pick.pros) {
    const li = document.createElement('li');
    li.textContent = pro;
    prosList.appendChild(li);
  }
  leftCol.append(priceBlock, prosList);

  const rightCol = document.createElement('div');
  rightCol.style.display = 'grid';
  rightCol.style.gap = '0.5rem';

  const caveat = document.createElement('div');
  caveat.className = 'caveat-box';
  caveat.textContent = `Điểm cần lưu ý: ${pick.cons}`;

  const voucher = document.createElement('div');
  voucher.className = 'voucher-box';
  voucher.textContent = `Mẹo giảm sâu: ${pick.voucher_tip}`;

  rightCol.append(caveat, voucher);
  content.append(leftCol, rightCol);

  const footer = document.createElement('footer');
  const ctaLink = document.createElement('a');
  ctaLink.className = isTop1 ? 'cta-link' : 'cta-link cta-link--secondary';
  ctaLink.href = pick.affiliate_url;
  ctaLink.target = '_blank';
  ctaLink.rel = 'noopener noreferrer';
  ctaLink.title = 'Xem phân loại & giá thực tế';
  ctaLink.textContent = isTop1 ? 'Xem phân loại & tồn kho thực tế' : 'Đối chiếu bản thay thế';
  footer.appendChild(ctaLink);

  article.append(header, content, footer);
  return article;
}

function appendRecommendationResult(result: RecommendationResult): void {
  const turn = document.createElement('section');
  turn.className = 'assistant-turn';

  if (result.status === 'UNSAFE_DEMAND_BLOCKED') {
    const danger = document.createElement('div');
    danger.className = 'danger-banner';
    danger.textContent = result.markdown;
    turn.appendChild(danger);
    chatStream.appendChild(turn);
    return;
  }

  if (result.status === 'CLARIFICATION_NEEDED' || result.status === 'NO_SAFE_MATCH') {
    const info = document.createElement('div');
    info.className = 'criteria-card';
    info.textContent = result.markdown;
    turn.appendChild(info);
    if (result.fallback_mall_url) {
      const strip = document.createElement('div');
      strip.className = 'fallback-mall-strip';
      const link = document.createElement('a');
      link.href = result.fallback_mall_url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Mở Gian hàng Shopee Mall Chính Hãng';
      strip.append('Xem danh mục chính hãng: ', link);
      turn.appendChild(strip);
    }
    chatStream.appendChild(turn);
    return;
  }

  const criteria = document.createElement('div');
  criteria.className = 'criteria-card';
  const modeText =
    result.budget_persona === 'QUALITY_FIRST'
      ? 'Chế độ: Dư dả - Chất lượng đỉnh'
      : 'Chế độ: Tối ưu tiền - Hiệu năng trên giá';
  const riskText =
    result.structured_query.risk_tier === 'A'
      ? 'Nhóm A - Chỉ Mall/Chính hãng, đã quét sạch phốt hàng giả & bẫy giá ảo >35%'
      : result.structured_query.risk_tier === 'B'
        ? 'Nhóm B - Mall/Yêu Thích ≥ 4.7⭐, ≥ 100 lượt bán'
        : 'Nhóm C - Lượt bán ≥ 500, đánh giá ≥ 4.6⭐';

  const row1 = document.createElement('div');
  row1.textContent = `🎯 ${modeText}`;
  const row2 = document.createElement('div');
  row2.textContent = `🛡️ ${riskText} • ${result.cache_hit ? 'Cache Hit' : 'Live Verify'}`;
  criteria.append(row1, row2);
  turn.appendChild(criteria);

  if (result.campaign.show_pre_sale_alert) {
    const alert = document.createElement('div');
    alert.className = 'alert-banner';
    alert.textContent = `⏰ Chỉ còn ${result.campaign.hours_until_next} giờ nữa tới ${result.campaign.next_campaign_name}. Hãy thêm sẵn vào giỏ ngay để khóa đúng shop chuẩn!`;
    turn.appendChild(alert);
  }

  result.top_picks.slice(0, 2).forEach((pick, idx) => {
    turn.appendChild(buildProductCard(pick, idx === 0, result.fallback_mall_url));
  });

  if (result.fallback_mall_url) {
    const fallbackStrip = document.createElement('div');
    fallbackStrip.className = 'fallback-mall-strip';
    const label = document.createElement('span');
    label.textContent = 'Ghi chú tồn kho:';
    const link = document.createElement('a');
    link.href = result.fallback_mall_url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Xem danh mục tại gian hàng chính hãng Shopee Mall';
    fallbackStrip.append(label, link);
    turn.appendChild(fallbackStrip);
  }

  if (result.artemis_json) {
    const details = document.createElement('details');
    details.className = 'artemis-details';
    const summary = document.createElement('summary');
    summary.textContent = '⚡ Kịch bản Artemis Mobile Checkout Assist (stop_before_payment: true)';
    const pre = document.createElement('pre');
    pre.textContent = JSON.stringify(result.artemis_json, null, 2);
    details.append(summary, pre);
    turn.appendChild(details);
  }

  chatStream.appendChild(turn);
}

function appendCartResult(cart: CartOptimizationResult): void {
  const turn = document.createElement('section');
  turn.className = 'assistant-turn';

  const summary = document.createElement('div');
  summary.className = 'criteria-card';
  const optMap: Record<OptimizationMode, string> = {
    BALANCED: 'Cân bằng tổng thể',
    LOWEST_PRICE: 'Giá cuối thấp nhất',
    SAME_SHOP: 'Gom chung ít shop nhất',
    FASTEST_DELIVERY: 'Nhận hàng sớm nhất',
  };
  const r1 = document.createElement('div');
  r1.textContent = `🎯 Tối ưu giỏ ${cart.shop_groups.reduce((a, g) => a + g.items.length, 0)} món (${optMap[cart.optimization_mode]} • ${cart.buyer_region})`;
  const r2 = document.createElement('div');
  r2.textContent = `📦 ${cart.distinct_shop_count} gian hàng | Tổng trả: ${formatVnd(cart.total_payable_vnd)} (Ship ${formatVnd(cart.total_shipping_vnd)}${cart.total_discount_vnd > 0 ? `, Giảm gộp -${formatVnd(cart.total_discount_vnd)}` : ''}) | Đủ đồ sau ${formatDeliveryEtaClient(cart.estimated_full_arrival_hours)}`;
  summary.append(r1, r2);
  turn.appendChild(summary);

  cart.shop_groups.forEach((grp, idx) => {
    const card = document.createElement('article');
    card.className = idx === 0 ? 'product-card product-card--top1' : 'product-card';

    const header = document.createElement('header');
    const badges = document.createElement('div');
    badges.className = 'card-badges';
    const rankPill = document.createElement('span');
    rankPill.className = 'rank-pill';
    rankPill.textContent = `KIỆN ${idx + 1} • ${grp.shop_name}`;
    const etaPill = document.createElement('span');
    etaPill.className = 'score-pill';
    etaPill.textContent = formatDeliveryEtaClient(grp.max_delivery_hours);
    badges.append(rankPill, etaPill);

    const h3 = document.createElement('h3');
    h3.textContent = `Tạm tính ${formatVnd(grp.subtotal_vnd)} • Ship ${grp.shipping_fee_vnd === 0 ? '0đ (Freeship)' : formatVnd(grp.shipping_fee_vnd)}`;
    header.append(badges, h3);

    const ul = document.createElement('ul');
    ul.className = 'pros-list';
    for (const item of grp.items) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = item.selected.affiliate_url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.title = 'Xem thông số & tồn kho thực tế';
      a.textContent = `${item.selected.name} (×${item.quantity})`;
      li.append(a, ` — ${formatVnd(item.selected.current_price)}`);
      ul.appendChild(li);
    }

    card.append(header, ul);
    turn.appendChild(card);
  });

  if (cart.fallback_mall_url) {
    const strip = document.createElement('div');
    strip.className = 'fallback-mall-strip';
    const label = document.createElement('span');
    label.textContent = 'Ghi chú tồn kho:';
    const link = document.createElement('a');
    link.href = cart.fallback_mall_url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Xem danh mục tại gian hàng chính hãng Shopee Mall';
    strip.append(label, link);
    turn.appendChild(strip);
  }

  chatStream.appendChild(turn);
}

async function submitQuery(rawQuery: string): Promise<void> {
  const query = rawQuery.trim();
  if (!query) return;

  const userBubble = document.createElement('div');
  userBubble.className = 'user-bubble';
  userBubble.textContent = query;
  chatStream.appendChild(userBubble);

  sendButton.disabled = true;
  sendButton.textContent = 'Đang lọc...';

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query,
        budget_persona: getSelectedPersona(),
        optimization_mode: getSelectedOptimizeMode(),
        buyer_region: getSelectedRegion(),
        use_artemis: artemisToggle.checked,
      }),
    });
    const data = (await res.json()) as RecommendationResult | CartOptimizationResult;
    if ('shop_groups' in data) {
      appendCartResult(data);
    } else {
      appendRecommendationResult(data);
    }
  } catch (err) {
    const errDiv = document.createElement('div');
    errDiv.className = 'danger-banner';
    errDiv.textContent = `Lỗi kết nối máy chủ nội bộ: ${err instanceof Error ? err.message : 'Unknown error'}`;
    chatStream.appendChild(errDiv);
  } finally {
    sendButton.disabled = false;
    sendButton.textContent = 'Phân tích';
    chatInput.value = '';
    chatStream.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }
}

chatForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  await submitQuery(chatInput.value);
});

document.querySelectorAll<HTMLButtonElement>('.chip-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const prompt = btn.dataset.prompt ?? '';
    chatInput.value = prompt;
    void submitQuery(prompt);
  });
});

wrapForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const url = wrapUrlInput.value.trim();
  if (!url) return;
  try {
    const res = await fetch('/api/wrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, budget_persona: getSelectedPersona(), use_artemis: artemisToggle.checked }),
    });
    const data = (await res.json()) as { cleanUrl?: string; finalUrl?: string; subId?: string; error?: string };
    wrapOutput.hidden = false;
    if (data.error) {
      wrapOutput.textContent = data.error;
    } else {
      wrapOutput.replaceChildren();
      const p1 = document.createElement('div');
      p1.textContent = `Đường dẫn sạch: ${data.cleanUrl}`;
      const a = document.createElement('a');
      a.href = data.finalUrl ?? '#';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = data.finalUrl ?? '';
      wrapOutput.append(p1, a);
    }
  } catch (err) {
    wrapOutput.hidden = false;
    wrapOutput.textContent = err instanceof Error ? err.message : 'Wrap failed';
  }
});

void refreshCampaignBanner();
