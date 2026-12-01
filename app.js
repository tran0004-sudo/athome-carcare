/* 앳홈카케어 화면 기능 — prices.js 다음, supabase-integration.js 앞에 불러옵니다.
   원래 파일 순서: (세차팁 제거) → compat-fix.js → restore-classic.js → app.js → (요금표 펼침) → (주소 이동) */

/* ===== 세차팁 제거 (index.html) ===== */
try {
/* 세차팁 기능 제거 (2026-09-20)
     - 이미 저장된 #/tips 주소나 남아 있는 data-go="tips" 링크로 들어오면 홈으로 되돌립니다. */
  (function(){
    function killTips(){
      if(location.hash && location.hash.replace('#/','').replace('#','') === 'tips'){
        location.hash = '#/home';
      }
    }
    killTips();
    window.addEventListener('hashchange', killTips);
    document.addEventListener('click', function(e){
      var t = e.target && e.target.closest ? e.target.closest('[data-go="tips"]') : null;
      if(t){ e.preventDefault(); e.stopPropagation(); }
    }, true);
  })();
} catch (e) { console.error('[세차팁 제거 (index.html)]', e); }

/* ===== compat-fix.js ===== */
try {
(() => {
  try {
    const heroImage = document.querySelector('#home .hero-image');
    if (heroImage) {
      heroImage.src = 'assets/gv80-hero-final.jpg?v=20260916-6';
      heroImage.removeAttribute('srcset');
      heroImage.decoding = 'async';
      heroImage.addEventListener('error', () => { heroImage.src = 'assets/hero.svg?v=20260916-fallback'; }, { once: true });
    }

    const marker = 'athomeCompatRestore20260916v3';
    const storageKey = 'athomeCarCareDataV2';

    if (localStorage.getItem(marker) !== '1') {
      try {
        const previous = JSON.parse(localStorage.getItem(storageKey) || '{}');
        const keep = {
          settings: previous.settings || undefined,
          inquiries: Array.isArray(previous.inquiries) ? previous.inquiries : []
        };
        Object.keys(keep).forEach((key) => keep[key] === undefined && delete keep[key]);
        localStorage.setItem(storageKey, JSON.stringify(keep));
        localStorage.removeItem('athomeClassicSectionsRestore20260916');
      } catch (_) {
        localStorage.removeItem(storageKey);
        localStorage.removeItem('athomeClassicSectionsRestore20260916');
      }
      localStorage.setItem(marker, '1');
    }

    const settingsForm = document.querySelector('#settingsForm');
    if (settingsForm && !settingsForm.querySelector('[name="area"]')) {
      const area = document.createElement('input');
      area.type = 'hidden';
      area.name = 'area';
      area.value = '대구·경산 전지역';
      settingsForm.appendChild(area);
    }

    const galleryForm = document.querySelector('#galleryForm');
    if (galleryForm && !galleryForm.querySelector('[name="note"]')) {
      const note = document.createElement('input');
      note.type = 'hidden';
      note.name = 'note';
      galleryForm.appendChild(note);
      const description = galleryForm.querySelector('[name="description"]');
      if (description) {
        const sync = () => { note.value = description.value || ''; };
        description.addEventListener('input', sync);
        galleryForm.addEventListener('submit', sync, true);
      }
    }

    const ensure = (selector, tag, attrs = {}) => {
      if (document.querySelector(selector)) return;
      const el = document.createElement(tag);
      Object.entries(attrs).forEach(([key, value]) => {
        if (key === 'type') el.type = value;
        else el.setAttribute(key, value);
      });
      el.style.display = 'none';
      document.body.appendChild(el);
    };

    ensure('#adminReviewForm', 'form', { id: 'adminReviewForm' });
    ensure('#exportBtn', 'button', { id: 'exportBtn', type: 'button', 'aria-label': '데이터 내보내기', 'aria-hidden': 'true', tabindex: '-1' });
    ensure('#importInput', 'input', { id: 'importInput', type: 'file', 'aria-label': '데이터 가져오기', 'aria-hidden': 'true', tabindex: '-1' });
    ensure('#resetBtn', 'button', { id: 'resetBtn', type: 'button', 'aria-label': '초기화', 'aria-hidden': 'true', tabindex: '-1' });
  } catch (error) {
    console.warn('호환성 보정 중 오류', error);
  }
})();
} catch (e) { console.error('[compat-fix.js]', e); }

/* ===== restore-classic.js ===== */
try {
(() => {
  try {
    const marker = 'athomeForceClassicSections20260916v2';
    if (localStorage.getItem(marker) === '1') return;

    const storageKey = 'athomeCarCareDataV2';
    let keep = { inquiries: [] };

    try {
      const previous = JSON.parse(localStorage.getItem(storageKey) || '{}');
      if (previous.settings) keep.settings = previous.settings;
      if (Array.isArray(previous.inquiries)) keep.inquiries = previous.inquiries;
    } catch (_) {}

    // Remove only locally edited gallery/review/tip data. app.js will refill
    // those sections from the published data/content.json defaults.
    localStorage.setItem(storageKey, JSON.stringify(keep));
    localStorage.removeItem('athomeClassicSectionsRestore20260916');
    localStorage.setItem(marker, '1');
  } catch (error) {
    console.warn('기존 홈 콘텐츠 초기화 중 오류', error);
  }
})();
} catch (e) { console.error('[restore-classic.js]', e); }

/* ===== app.js (본체 — 전역 함수 go 등을 만들기 때문에 감싸지 않음) ===== */
const STORAGE_KEY = 'athomeCarCareDataV2';
const CONTENT_URL = './data/content.json';
const SECTION_RESTORE_KEY = 'athomeClassicSectionsRestore20260917-plate';

let publishedState = null;
let state = null;
let deferredPrompt = null;

const deepClone = (value) => JSON.parse(JSON.stringify(value));
const uid = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s = '') => String(s).replace(/[&<>'"]/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
}[c]));

const DEFAULT_PROMOS = [
  { id: 'first4', auto: 'first', text: '월세차 첫 달 ', highlight: '5,000원 할인', amount: 5000, services: ['월 2회', '월 4회', '통학·업무차 월 4회'] },
  { id: 'refer', text: '가족·지인 소개 시 ', highlight: '소개한 분께 10,000원 할인 쿠폰', amount: 0, gift: '소개받은 분 첫 결제 후 발급 · 3만 원 이상 예약 시 사용', services: [] },
  { id: 'apt5', auto: 'apt5', text: '같은 아파트 5대 이상 ', highlight: '차량당 5,000원 할인', amount: 5000, services: ['월 2회', '월 4회', '통학·업무차 월 4회'] },
  { id: 'biz2', auto: 'biz2', text: '같은 사업장 2대 이상 ', highlight: '차량당 5,000원 할인', amount: 5000, services: ['월 2회', '월 4회', '통학·업무차 월 4회'] },
  { id: 'loyal', auto: 'loyal', text: '3개월 이용하실 때마다 ', highlight: '고급 왁스코팅 또는 전면 유막제거 1회 무료', amount: 0, gift: '고급 왁스코팅 또는 전면 유리 유막제거 중 택 1 무료', services: ['월 2회', '월 4회', '통학·업무차 월 4회'] },
];

function normalize(data = {}) {
  const base = publishedState || {
    settings: { phone: '010-8391-8999', kakaoUrl: 'https://pf.kakao.com/_xbwxaaX', bankName: '', bankAccount: '', bankHolder: '', kakaopayUrl: '', tossUrl: '', area: '대구·경산 전지역' },
    promos: deepClone(DEFAULT_PROMOS),
    gallery: [], reviews: [], tips: [], inquiries: []
  };
  return {
    settings: { ...base.settings, ...(data.settings || {}) },
    promos: Array.isArray(data.promos) && data.promos.length ? data.promos : deepClone(base.promos || DEFAULT_PROMOS),
    gallery: Array.isArray(data.gallery) ? data.gallery : deepClone(base.gallery || []),
    reviews: Array.isArray(data.reviews) ? data.reviews : deepClone(base.reviews || []),
    tips: Array.isArray(data.tips) ? data.tips : deepClone(base.tips || []),
    inquiries: Array.isArray(data.inquiries) ? data.inquiries : []
  };
}

async function loadPublished() {
  try {
    const response = await fetch(`${CONTENT_URL}?v=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    publishedState = normalize(await response.json());
  } catch (error) {
    console.warn('공개 콘텐츠 파일을 불러오지 못했습니다.', error);
    publishedState = normalize({});
  }
}

function loadLocal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalize(JSON.parse(raw)) : deepClone(publishedState);
  } catch (error) {
    return deepClone(publishedState);
  }
}

/* 새로 게시한 전후 사진이 기존 방문자 화면에도 나타나도록 병합 */
function mergePublishedGallery() {
  try {
    const published = (publishedState && publishedState.gallery) || [];
    const byId = new Map(published.filter((g) => g.id).map((g) => [g.id, g]));
    const local = state.gallery || [];
    let changed = false;
    // 이미 있는 게시 사진은 최신 내용으로 갱신 (사진 교체 반영)
    const updated = local.map((g) => {
      const pub = byId.get(g.id);
      if (pub && JSON.stringify(pub) !== JSON.stringify(g)) { changed = true; return deepClone(pub); }
      return g;
    });
    // 새로 게시된 사진은 앞에 추가
    const have = new Set(local.map((g) => g.id));
    const fresh = published.filter((g) => g.id && !have.has(g.id));
    if (fresh.length) changed = true;
    if (!changed) return;
    state.gallery = [...deepClone(fresh), ...updated];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn('전후 사진 병합 중 오류가 발생했습니다.', error);
  }
}

/* 새로 게시한 후기가 기존 방문자 화면에도 나타나도록 병합 (id 기준, 새 후기는 앞에) */
function mergePublishedReviews() {
  try {
    const published = (publishedState && publishedState.reviews) || [];
    const have = new Set((state.reviews || []).map((r) => r.id));
    const fresh = published.filter((r) => r.id && !have.has(r.id));
    if (!fresh.length) return;
    state.reviews = [...deepClone(fresh), ...(state.reviews || [])];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn('후기 병합 중 오류가 발생했습니다.', error);
  }
}

function restorePublishedSectionsOnce() {
  try {
    if (localStorage.getItem(SECTION_RESTORE_KEY) === '1') return;
    state.gallery = deepClone(publishedState.gallery || []);
    state.reviews = deepClone(publishedState.reviews || []);
    state.tips = deepClone(publishedState.tips || []);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    localStorage.setItem(SECTION_RESTORE_KEY, '1');
  } catch (error) {
    console.warn('기존 콘텐츠 복원 중 오류가 발생했습니다.', error);
  }
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function toast(message) {
  const el = document.querySelector('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2300);
}

function digits(phone = '') {
  return String(phone).replace(/\D/g, '');
}

function comparisonMarkup(item) {
  return `<article class="comparison-card" data-id="${esc(item.id)}">
    <h3>${esc(item.title)}</h3>
    <div class="compare">
      <img src="${esc(item.before)}" alt="${esc(item.title)} 세차 전" loading="lazy" decoding="async">
      <img class="after" src="${esc(item.after)}" alt="${esc(item.title)} 세차 후" loading="lazy" decoding="async">
      <div class="divider"></div>
      <span class="compare-label before">세차 전</span>
      <span class="compare-label after-label">세차 후</span>
      <input type="range" min="0" max="100" value="50" aria-label="세차 전후 비교 슬라이더">
    </div>
    <p>${esc(item.note || '')}</p>
  </article>`;
}

/* 월세차 선결제 안내 카드 — 계좌·간편송금 정보를 사장님이 입력한 것만 노출 */
function paymentInfoCard(amountText) {
  const s = state.settings || {};
  const hasBank = s.bankName && s.bankAccount;
  if (!hasBank && !s.kakaopayUrl && !s.tossUrl) return '';
  const bankLine = hasBank
    ? `<div class="pay-row"><span>${esc(s.bankName)} ${esc(s.bankAccount)}${s.bankHolder ? ' (' + esc(s.bankHolder) + ')' : ''}</span><button type="button" class="secondary-btn pay-copy-btn" data-copy="${esc(s.bankAccount)}">복사</button></div>`
    : '';
  const links = [
    s.kakaopayUrl ? `<a class="secondary-btn button-link" href="${esc(s.kakaopayUrl)}" target="_blank" rel="noopener">💛 카카오페이로 송금</a>` : '',
    s.tossUrl ? `<a class="secondary-btn button-link" href="${esc(s.tossUrl)}" target="_blank" rel="noopener">🔵 토스로 송금</a>` : '',
  ].filter(Boolean).join('');
  return `<div class="payment-card">
    <p class="payment-card-title">💳 결제 안내 ${amountText ? `<b>${esc(amountText)}</b>` : ''}</p>
    ${bankLine}
    ${links ? `<div class="payment-links">${links}</div>` : ''}
    <p class="payment-note">월세차는 첫 방문 전 선결제로 진행됩니다. 입금 확인 후 예약이 확정됩니다.</p>
  </div>`;
}

function reviewMarkup(review) {
  const stars = '★'.repeat(Math.max(1, Math.min(5, Number(review.rating) || 5)));
  return `<article class="review-card">
    <div class="stars" aria-label="별점 ${esc(review.rating)}점">${stars}</div>
    <blockquote>"${esc(review.text)}"</blockquote>
    <footer>${esc(review.author)}${review.car ? ' · ' + esc(review.car) : ''}</footer>
  </article>`;
}

function tipMarkup(tip) {
  return `<article class="tip-card">
    <div class="tip-cover">${esc(tip.icon || '✨')}</div>
    <div class="tip-body">
      <span class="tip-tag">${esc(tip.category)}</span>
      <h3>${esc(tip.title)}</h3>
      <p>${esc(tip.body)}</p>
      <button class="tip-more" data-tip="${esc(tip.id)}">자세히 보기 →</button>
    </div>
  </article>`;
}

function bindComparisons(scope = document) {
  scope.querySelectorAll('.compare input').forEach((input) => {
    input.addEventListener('input', (event) => {
      const wrap = event.target.closest('.compare');
      const value = event.target.value;
      wrap.querySelector('.after').style.clipPath = `inset(0 0 0 ${value}%)`;
      wrap.querySelector('.divider').style.left = `${value}%`;
    });
  });
}

function renderTips(category = '전체') {
  const categories = ['전체', ...new Set(state.tips.map((tip) => tip.category))];
  document.querySelector('#tipFilters').innerHTML = categories.map((name) =>
    `<button class="chip ${name === category ? 'active' : ''}" data-filter="${esc(name)}">${esc(name)}</button>`
  ).join('');

  const list = category === '전체' ? state.tips : state.tips.filter((tip) => tip.category === category);
  document.querySelector('#tipList').innerHTML = list.length
    ? list.map(tipMarkup).join('')
    : '<p class="empty-state">해당 카테고리에 글이 없습니다.</p>';
}

function renderSettings() {
  const form = document.querySelector('#settingsForm');
  if (form) {
    form.phone.value = state.settings.phone || '010-8391-8999';
    if (form.kakaoUrl) form.kakaoUrl.value = state.settings.kakaoUrl || '';
    if (form.area) form.area.value = state.settings.area || '';
    if (form.bankName) form.bankName.value = state.settings.bankName || '';
    if (form.bankAccount) form.bankAccount.value = state.settings.bankAccount || '';
    if (form.bankHolder) form.bankHolder.value = state.settings.bankHolder || '';
    if (form.kakaopayUrl) form.kakaopayUrl.value = state.settings.kakaopayUrl || '';
    if (form.tossUrl) form.tossUrl.value = state.settings.tossUrl || '';
  }
  const phone = state.settings.phone || '010-8391-8999';
  document.querySelectorAll('[data-phone-text]').forEach((el) => { el.textContent = phone; });
  document.querySelectorAll('[data-call]').forEach((el) => { el.href = `tel:${digits(phone)}`; });
  document.querySelectorAll('[data-sms]').forEach((el) => { el.href = `sms:${digits(phone)}`; });
  // 설정값은 채널 홈 기준. 문의 버튼은 채팅(/chat), '채널 추가' 버튼은 채널 홈으로 연결
  const kakaoHome = String(state.settings.kakaoUrl || '').replace(/\/chat\/?$/, '');
  const kakaoUrl = kakaoHome ? `${kakaoHome}/chat` : '';
  document.querySelectorAll('[data-kakao-link]').forEach((el) => {
    el.classList.toggle('hidden', !kakaoUrl);
    if (kakaoUrl) el.href = kakaoUrl;
  });
  document.querySelectorAll('[data-kakao-home]').forEach((el) => {
    el.classList.toggle('hidden', !kakaoHome);
    if (kakaoHome) el.href = kakaoHome;
  });
}

let autoBenefits = { first: false, apt5: false, loyal: false, biz2: false };
let myCoupons = [];
let selectedBenefit = '';

function promoLabel(promo) {
  return `${promo.text || ''}${promo.highlight || ''}`.trim();
}

function renderPromos() {
  const el = document.querySelector('#promoList');
  if (!el) return;
  const promos = state.promos || DEFAULT_PROMOS;
  el.innerHTML = promos.map((promo) =>
    `<li>${esc(promo.text || '')}<b>${esc(promo.highlight || '')}</b></li>`).join('');
}

function render() {
  const homeCmp = document.querySelector('#homeComparisons');
  if (homeCmp) homeCmp.innerHTML = state.gallery.slice(0, 3).map(comparisonMarkup).join('');
  document.querySelector('#galleryList').innerHTML = state.gallery.length
    ? state.gallery.map(comparisonMarkup).join('')
    : '<p class="empty-state">등록된 세차 전후 사진이 없습니다.</p>';

  document.querySelector('#homeReviews').innerHTML = state.reviews.slice(0, 4).map(reviewMarkup).join('');
  document.querySelector('#reviewList').innerHTML = state.reviews.length
    ? state.reviews.map(reviewMarkup).join('')
    : '<p class="empty-state">등록된 후기가 없습니다.</p>';

  document.querySelector('#homeTips').innerHTML = state.tips.slice(0, 4).map(tipMarkup).join('');
  renderTips('전체');
  renderPromos();
  renderSettings();
  bindComparisons();
}

function go(id) {
  document.querySelectorAll('.page').forEach((page) => page.classList.toggle('active', page.id === id));
  document.querySelectorAll('.bottom-nav button').forEach((button) => button.classList.toggle('active', button.dataset.go === id));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function compressFile(file) {
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const img = await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = data;
  });
  const max = 1200;
  let width = img.width;
  let height = img.height;
  if (Math.max(width, height) > max) {
    const scale = max / Math.max(width, height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.78);
}

function bindEvents() {
  document.addEventListener('click', (event) => {
    const goButton = event.target.closest('[data-go]');
    if (goButton) { go(goButton.dataset.go); return; }

    const filter = event.target.closest('[data-filter]');
    if (filter) { renderTips(filter.dataset.filter); return; }

    const tipButton = event.target.closest('.tip-more');
    if (tipButton) {
      const tip = state.tips.find((item) => item.id === tipButton.dataset.tip);
      if (tip) alert(`${tip.title}\n\n${tip.body}`);
    }
  });

  // 고객 후기 폼
  const reviewForm = document.querySelector('#reviewForm');
  if (reviewForm) reviewForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const formEl = event.currentTarget;
    const fd = new FormData(formEl);
    const review = { author: String(fd.get('author') || ''), car: String(fd.get('car') || ''),
      rating: Number(fd.get('rating')), text: String(fd.get('text') || '') };
    // 손님 후기는 DB에 '승인 대기'로 저장 → 사장님이 관리자 화면에서 공개해야 홈에 보임
    if (typeof window.submitReviewToDb !== 'function') { toast('잠시 후 다시 시도해 주세요.'); return; }
    const btn = formEl.querySelector('[type="submit"]'); if (btn) btn.disabled = true;
    window.submitReviewToDb(review).then((result) => {
      if (btn) btn.disabled = false;
      if (!result?.ok) { toast(result?.reason || '후기를 보내지 못했어요. 잠시 후 다시 시도해 주세요.'); return; }
      formEl.reset();
      toast('소중한 후기 감사합니다! 확인 후 게시해 드릴게요.');
    });
  });

  // 예약 폼 — supabase-integration.js 가 먼저 처리하므로 여기선 조용히 패스
  // (stopImmediatePropagation 으로 이미 차단됨)

  // 파트너 폼
  const partnerForm = document.querySelector('#partnerForm');
  if (partnerForm) partnerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    const message = `[집앞세차-앳홈 카케어 입점문의]\n성함: ${fd.get('name')}\n연락처: ${fd.get('phone')}\n희망 지역: ${fd.get('area')}\n세차 경력: ${fd.get('career')}\n보유 장비·차량: ${fd.get('equipment') || '없음'}\n문의사항: ${fd.get('memo') || '없음'}`;
    const box = document.querySelector('#partnerResult');
    if (box) {
      box.classList.remove('hidden');
      box.innerHTML = `<pre>${esc(message)}</pre><div class="actions">
        <button class="secondary-btn" id="copyPartner">문의내용 복사</button>
        <a class="primary-btn button-link" href="sms:${digits(state.settings.phone)}">문자 보내기</a>
        <a class="primary-btn button-link" href="${String(state.settings.kakaoUrl || 'https://pf.kakao.com/_xbwxaaX').replace(/\/chat\/?$/, '')}/chat" target="_blank" rel="noopener">카카오채널 문의</a>
      </div>`;
      document.querySelector('#copyPartner').onclick = () =>
        navigator.clipboard?.writeText(message)
          .then(() => toast('입점문의 내용을 복사했습니다.'))
          .catch(() => toast('복사 기능을 사용할 수 없습니다.'));
    }
    toast('입점문의 내용이 준비되었습니다.');
  });

  // 운영 정보 저장
  const settingsForm = document.querySelector('#settingsForm');
  if (settingsForm) settingsForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    state.settings = {
      phone: fd.get('phone'), kakaoUrl: fd.get('kakaoUrl'), area: fd.get('area'),
      bankName: fd.get('bankName'), bankAccount: fd.get('bankAccount'), bankHolder: fd.get('bankHolder'),
      kakaopayUrl: fd.get('kakaopayUrl'), tossUrl: fd.get('tossUrl'),
    };
    save(); renderSettings();
    toast('업체 설정을 저장했습니다.');
  });

  // 세차 전·후 사진 추가 (관리자 화면에 galleryForm 이 있을 때만)
  const galleryForm = document.querySelector('#galleryForm');
  if (galleryForm) galleryForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const before = form.before.files[0];
    const after = form.after.files[0];
    if (!before || !after) return;
    try {
      const [beforeData, afterData] = await Promise.all([compressFile(before), compressFile(after)]);
      state.gallery.unshift({
        id: uid('g'), title: form.title.value,
        note: form.note ? form.note.value : '', before: beforeData, after: afterData
      });
      save(); form.reset(); render();
      toast('세차 전후 사진을 등록했습니다.');
    } catch (error) {
      console.error(error);
      toast('이미지 등록 중 오류가 발생했습니다.');
    }
  });

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    const btn = document.querySelector('#installBtn');
    if (btn) btn.classList.remove('hidden');
  });

  const installBtn = document.querySelector('#installBtn');
  if (installBtn) installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    installBtn.classList.add('hidden');
  });
}


/* ── 제조사 · 모델 선택 + 차종 구분 자동 지정 ─────────────────── */
const CAR_DB = [
  ['현대', [['캐스퍼','경차'], ['아반떼','소형 세단'], ['쏘나타','중형 세단'], ['그랜저','대형 세단'], ['아이오닉5','중형 SUV'], ['아이오닉7','대형 SUV'], ['아이오닉6','중형 세단'], ['아이오닉9','대형 SUV'], ['베뉴','소형 SUV'], ['코나','소형 SUV'], ['투싼','중형 SUV'], ['싼타페','대형 SUV'], ['넥쏘','중형 SUV'], ['팰리세이드','대형 SUV'], ['스타리아 투어러 9인승','승합 9~12인승'], ['스타리아 투어러 11인승','승합 9~12인승'], ['스타리아 라운지 7인승','미니밴'], ['스타리아 라운지 9인승','승합 9~12인승'], ['스타리아 카고 3인승 (화물)','미니밴'], ['스타리아 카고 5인승 (화물)','미니밴'], ['그랜드 스타렉스 9인승','승합 9~12인승'], ['그랜드 스타렉스 11인승','승합 9~12인승'], ['그랜드 스타렉스 12인승','승합 9~12인승'], ['그랜드 스타렉스 밴 3인승 (화물)','미니밴'], ['그랜드 스타렉스 밴 5인승 (화물)','미니밴'], ]],
  ['기아', [['모닝','경차'], ['레이','소형 SUV'], ['K3','소형 세단'], ['K5','중형 세단'], ['K8','대형 세단'], ['K9','대형 세단'], ['스팅어','중형 세단'], ['EV3','소형 SUV'], ['EV4','소형 세단'], ['EV5','중형 SUV'], ['셀토스','소형 SUV'], ['니로','중형 SUV'], ['EV6','중형 SUV'], ['스포티지','중형 SUV'], ['쏘렌토','대형 SUV'], ['EV9','대형 SUV'], ['모하비','대형 SUV'], ['카니발 7인승','미니밴'], ['카니발 9인승','승합 9~12인승'], ['카니발 11인승','승합 9~12인승'], ['카니발 하이리무진 4인승','미니밴'], ['카니발 하이리무진 7인승','미니밴'], ['카니발 하이리무진 9인승','승합 9~12인승'], ]],
  ['제네시스', [['G70','소형 세단'], ['G80','대형 세단'], ['G90','대형 세단'], ['GV60','소형 SUV'], ['GV70','중형 SUV'], ['GV80','프리미엄 SUV']]],
  ['KG모빌리티(쌍용)', [['티볼리','소형 SUV'], ['코란도','소형 SUV'], ['액티언','중형 SUV'], ['토레스','중형 SUV'], ['렉스턴','프리미엄 SUV'], ['렉스턴 스포츠','대형 SUV']]],
  ['르노코리아', [['SM6','중형 세단'], ['XM3·아르카나','소형 SUV'], ['캡처','소형 SUV'], ['QM6','중형 SUV'], ['그랑 콜레오스','중형 SUV'], ['세닉 E-Tech','소형 SUV']]],
  ['쉐보레', [['스파크','경차'], ['말리부','중형 세단'], ['트랙스 크로스오버','소형 SUV'], ['트레일블레이저','소형 SUV'], ['이쿼녹스','중형 SUV'], ['트래버스','대형 SUV'], ['콜로라도','대형 SUV'], ['타호','프리미엄 SUV']]],
  ['메르세데스-벤츠', [['A클래스','소형 세단'], ['CLA','소형 세단'], ['C클래스','중형 세단'], ['E클래스','대형 세단'], ['CLS','대형 세단'], ['EQE','대형 세단'], ['S클래스','대형 세단'], ['EQS','대형 세단'], ['마이바흐','대형 세단'], ['GLA','소형 SUV'], ['GLB','중형 SUV'], ['GLC','중형 SUV'], ['EQA','소형 SUV'], ['GLE','프리미엄 SUV'], ['GLS','프리미엄 SUV'], ['V클래스','미니밴']]],
  ['BMW', [['1시리즈','소형 세단'], ['2시리즈','소형 세단'], ['3시리즈','소형 세단'], ['4시리즈','중형 세단'], ['5시리즈','대형 세단'], ['6시리즈','대형 세단'], ['i4','중형 세단'], ['i5','대형 세단'], ['7시리즈','대형 세단'], ['8시리즈','대형 세단'], ['i7','대형 세단'], ['X1','소형 SUV'], ['X2','소형 SUV'], ['X3','중형 SUV'], ['X4','중형 SUV'], ['X5','프리미엄 SUV'], ['X6','프리미엄 SUV'], ['iX','프리미엄 SUV'], ['X7','프리미엄 SUV']]],
  ['아우디', [['A3','소형 세단'], ['A4','소형 세단'], ['A5','중형 세단'], ['A6','대형 세단'], ['A7','대형 세단'], ['e-트론 GT','대형 세단'], ['A8','대형 세단'], ['Q2','소형 SUV'], ['Q3','소형 SUV'], ['Q4 e-트론','중형 SUV'], ['Q6 e-트론','중형 SUV'], ['Q5','중형 SUV'], ['Q7','프리미엄 SUV'], ['Q8','프리미엄 SUV']]],
  ['폭스바겐', [['폴로','소형 세단'], ['골프','소형 세단'], ['제타','소형 세단'], ['파사트','중형 세단'], ['아테온','중형 세단'], ['티록','소형 SUV'], ['티구안','중형 SUV'], ['ID.4','중형 SUV'], ['ID.5','중형 SUV'], ['투아렉','프리미엄 SUV']]],
  ['볼보', [['S60','중형 세단'], ['S90','대형 세단'], ['V60','중형 세단'], ['EX30','소형 SUV'], ['EX40','중형 SUV'], ['XC40','소형 SUV'], ['XC60','중형 SUV'], ['XC90','프리미엄 SUV'], ['EX90','프리미엄 SUV']]],
  ['테슬라', [['모델3','중형 세단'], ['모델Y','중형 SUV'], ['모델S','대형 세단'], ['모델X','프리미엄 SUV']]],
  ['렉서스', [['IS','소형 세단'], ['ES','대형 세단'], ['LS','대형 세단'], ['UX','소형 SUV'], ['NX','중형 SUV'], ['RX','프리미엄 SUV'], ['LM','미니밴']]],
  ['토요타', [['코롤라','소형 세단'], ['프리우스','소형 세단'], ['캠리','중형 세단'], ['크라운','중형 세단'], ['RAV4','중형 SUV'], ['하이랜더','대형 SUV'], ['시에나','미니밴'], ['알파드','미니밴']]],
  ['혼다', [['시빅','소형 세단'], ['어코드','중형 세단'], ['CR-V','중형 SUV'], ['파일럿','대형 SUV'], ['오딧세이','미니밴']]],
  ['포르쉐', [['911','중형 세단'], ['타이칸','중형 세단'], ['파나메라','대형 세단'], ['마칸','중형 SUV'], ['카이엔','프리미엄 SUV']]],
  ['MINI', [['쿠퍼','소형 세단'], ['클럽맨','소형 세단'], ['컨트리맨','소형 SUV']]],
  ['랜드로버', [['레인지로버 이보크','소형 SUV'], ['디스커버리 스포츠','중형 SUV'], ['레인지로버 벨라','중형 SUV'], ['디스커버리','프리미엄 SUV'], ['디펜더','프리미엄 SUV'], ['레인지로버 스포츠','프리미엄 SUV'], ['레인지로버','프리미엄 SUV']]],
  ['지프', [['레니게이드','소형 SUV'], ['컴패스','중형 SUV'], ['랭글러','중형 SUV'], ['체로키','중형 SUV'], ['그랜드 체로키','대형 SUV']]],
  ['포드', [['머스탱','중형 세단'], ['브롱코','대형 SUV'], ['익스플로러','대형 SUV'], ['익스페디션','프리미엄 SUV'], ['F-150','프리미엄 SUV']]],
  ['링컨', [['노틸러스','중형 SUV'], ['에비에이터','프리미엄 SUV'], ['내비게이터','프리미엄 SUV']]],
  ['캐딜락', [['CT4','소형 세단'], ['CT5','중형 세단'], ['CT6','대형 세단'], ['XT4','소형 SUV'], ['XT5','중형 SUV'], ['XT6','프리미엄 SUV'], ['에스컬레이드','프리미엄 SUV']]],
  ['마세라티', [['기블리','대형 세단'], ['콰트로포르테','대형 세단'], ['그레칼레','중형 SUV'], ['르반떼','프리미엄 SUV']]],
  ['푸조', [['208','소형 세단'], ['308','소형 세단'], ['2008','소형 SUV'], ['3008','중형 SUV'], ['5008','대형 SUV']]],
  ['BYD', [['돌핀','소형 세단'], ['아토3','소형 SUV'], ['씨라이언7','중형 SUV'], ['씰','중형 세단']]],
  ['폴스타', [['폴스타2','중형 세단'], ['폴스타4','중형 SUV'], ['폴스타3','대형 SUV']]],
];


/* ── 예상 금액 계산 ───────────────────────────────────────────── */
/* 요금은 prices.js 한 곳에서만 관리합니다 (index.html에서 app.js보다 먼저 불러옴) */
const PRICE_TABLE   = window.AHC_PRICES.TABLE;
const OPTION_PRICES = window.AHC_PRICES.OPTIONS;
const SIZE_OF_CLASS = window.AHC_PRICES.SIZE_OF_CLASS;
const SIZE_LABEL    = window.AHC_PRICES.SIZE_LABEL;
function optionSize(name, cls) {
  return SIZE_OF_CLASS[cls] ?? 0;
}
/* 옵션 요금 — 상품(svc)을 주면 상위 상품 할인까지 반영 (prices.js OPTION_DISCOUNT) */
function optionPrice(name, cls, svc) {
  const tiers = OPTION_PRICES[name];
  if (!tiers) return 0;
  if (svc && window.AHC_PRICES.optionFor) return window.AHC_PRICES.optionFor(name, cls, svc);
  return tiers[optionSize(name, cls)];
}
function optionRatePct(name, svc) {
  const r = window.AHC_PRICES.optionRate ? window.AHC_PRICES.optionRate(name, svc) : 0;
  return r ? Math.round(r * 100) : 0;
}
const won = (n) => `${n.toLocaleString('ko-KR')}원`;

function buildQuote(form) {
  const cls = form.querySelector('#carClassHidden')?.value || form.querySelector('#carClassSelect')?.value || '';
  const svc = form.querySelector('[name="service"]')?.value || '';
  const car = form.querySelector('#carHidden')?.value || '';
  const options = Array.from(form.querySelectorAll('[name="options"]:checked')).map((el) => el.value);

  const picked = form.querySelector('[name="promo"]:checked');
  const key = picked ? picked.value : '';
  const promos = [];
  if (key.startsWith('promo:')) {
    const promo = (state.promos || DEFAULT_PROMOS).find((item) => item.id === key.slice(6));
    if (promo) promos.push({ label: promoLabel(promo), amount: promo.amount || 0, gift: promo.gift || '' });
  } else if (key.startsWith('coupon:')) {
    const coupon = (window.__myCoupons || []).find((item) => item.code === key.slice(7));
    if (coupon) {
      // 소개 쿠폰(10,000원)은 3만 원 이상 예약에만 사용
      const baseNow = PRICE_TABLE[cls] ? PRICE_TABLE[cls][svc] : 0;
      const tooSmall = /소개/.test(coupon.label || '') && (baseNow || 0) < 30000;
      promos.push(tooSmall
        ? { label: `${coupon.label} (${coupon.code})`, amount: 0, gift: '3만 원 이상 예약 시 사용할 수 있어요' }
        : { label: `${coupon.label} (${coupon.code})`, amount: coupon.amount || 0, gift: coupon.gift || '' });
    }
  }

  const base = PRICE_TABLE[cls] ? PRICE_TABLE[cls][svc] : undefined;
  const lines = [];
  if (base) lines.push([`${svc} (${cls})`, base]);
  // 지역별 출장비 — 월세차는 방문 횟수만큼 (prices.js TRAVEL_ZONES)
  const travel = window.AHC_PRICES.travelInfo(form.querySelector('[name="travelArea"]')?.value || '');
  if (base && travel) {
    if (travel.etc) {
      lines.push(['출장비 (그 밖의 지역)', 0, '카톡으로 협의']);
    } else if (travel.fee) {
      const visits = window.AHC_PRICES.travelVisits(svc);
      lines.push([visits > 1 ? `출장비 (${travel.name} · ${visits}회 방문)` : `출장비 (${travel.name})`, travel.fee * visits]);
    }
  }
  // 전체 유리 유막제거 + 발수코팅을 함께 고르면 묶음가 한 줄로
  const glassFull = window.AHC_PRICES.GLASS_FULL || [];
  const bundled = glassFull.length && glassFull.every((n) => options.includes(n));
  if (bundled) {
    lines.push(['전체 유리 유막제거+발수코팅 묶음가', window.AHC_PRICES.glassBundleFor(cls, svc)]);
  }
  // 글라스루프(지붕 통유리) 유막제거 + 발수코팅을 함께 고르면 묶음가 한 줄로
  const roofGlass = window.AHC_PRICES.ROOF_GLASS || [];
  const roofBundled = roofGlass.length && roofGlass.every((n) => options.includes(n));
  if (roofBundled) {
    lines.push(['글라스루프 유막제거+발수코팅 묶음가', window.AHC_PRICES.roofBundleFor(cls)]);
  }
  options.forEach((name) => {
    if (bundled && glassFull.includes(name)) return;
    if (roofBundled && roofGlass.includes(name)) return;
    const pct = optionRatePct(name, svc);
    let shown = (window.AHC_PRICES.PREMIUM_ADDS || []).includes(name) ? `${name}(전면)` : name;
    if (window.AHC_PRICES.isLeatherUpgrade && window.AHC_PRICES.isLeatherUpgrade(name, svc)) shown = `${name} 업그레이드 (포함된 코팅 차감)`;
    lines.push([pct ? `${shown} (${svc} ${pct}% 할인)` : shown, optionPrice(name, cls, svc)]);
  });
  promos.forEach((promo) => lines.push([promo.label, -(promo.amount || 0), promo.gift || (promo.amount ? '' : '혜택 제공')]));

  const monthly = window.AHC_PRICES.isMonthly(svc);
  const total = Math.max(0, lines.reduce((sum, [, price]) => sum + price, 0));
  const ready = Boolean(base);
  const discount = promos.reduce((sum, promo) => sum + (promo.amount || 0), 0);
  return { car, cls, svc, lines, total, monthly, ready, options, promos, discount };
}

/* 전면 ↔ 전체 유리 옵션은 둘 중 하나만: 방금 체크한 쪽을 남기고 짝을 해제 */
let lastOptionChanged = '';
document.addEventListener('change', (e) => {
  if (e.target && e.target.name === 'options') lastOptionChanged = e.target.value;
}, true);
function enforceGlassPairs(form) {
  const pairs = window.AHC_PRICES.GLASS_PAIRS || {};
  Object.keys(pairs).forEach((front) => {
    const a = form.querySelector(`[name="options"][value="${front}"]`);
    const b = form.querySelector(`[name="options"][value="${pairs[front]}"]`);
    if (!a || !b || !a.checked || !b.checked) return;
    if (lastOptionChanged === front) b.checked = false; else a.checked = false;
  });
}

function refreshOptionChips(form) {
  enforceGlassPairs(form);
  const cls = form.querySelector('#carClassHidden')?.value || form.querySelector('#carClassSelect')?.value || '';
  const known = cls in SIZE_OF_CLASS;
  form.querySelectorAll('[name="options"]').forEach((box) => {
    const chip = box.closest('label');
    // 전기차·수소차는 고전압 부품 보호를 위해 엔진룸 클리닝 불가
    const svcNow = form.querySelector('[name="service"]')?.value || '';
    const monthlyNow = window.AHC_PRICES.isMonthly(svcNow);
    const hide = (box.value === '엔진룸 클리닝' && isEvModel(currentModelName(form)))
      || (box.value === '월세차 고급 업그레이드' && !monthlyNow)
      || ((window.AHC_PRICES.PLUS_ADDS || ['고급 왁스코팅']).includes(box.value) && (svcNow === '고급 세차' || svcNow === '프리미엄 세차'))
      // 실내 단독 세차에는 가죽시트 코팅 포함
      || (box.value === '가죽시트 코팅' && svcNow === '실내 단독 세차')
      // 가죽시트 집중세정에는 코팅이 포함 — 둘 중 하나만
      || (box.value === '가죽시트 코팅' && form.querySelector('[name="options"][value="가죽시트 집중세정"]:checked'))
      // 프리미엄 세차에 이미 포함된 옵션(유막제거·발수코팅)은 중복 선택 막기
      || (svcNow === '프리미엄 세차' && (window.AHC_PRICES.PREMIUM_ADDS || []).includes(box.value))
      // 프리미엄은 전체 유리를 '프리미엄 전체 유리 업그레이드'로만 받음
      || (svcNow === '프리미엄 세차' && (window.AHC_PRICES.GLASS_FULL || []).includes(box.value))
      || (box.value === '프리미엄 전체 유리 업그레이드' && svcNow !== '프리미엄 세차');
    if (chip) chip.classList.toggle('hidden', hide);
    if (hide) box.checked = false;
    const small = chip?.querySelector('small');
    if (!small || !OPTION_PRICES[box.value]) return;
    if (box.value === '송진 제거') { small.textContent = `+${won(window.AHC_PRICES.RESIN['가벼움'])}~ (상태별)`; return; }
    if (window.AHC_PRICES.isLeatherUpgrade && window.AHC_PRICES.isLeatherUpgrade(box.value, svcNow)) {
      const up = optionPrice(box.value, known ? cls : '경차', svcNow);
      small.textContent = `+${won(up)}${known ? '' : '~'} (코팅 포함 상품 업그레이드)`;
      chip?.classList.remove('opt-sale');
      return;
    }
    const pct = optionRatePct(box.value, svcNow);
    const regular = known ? optionPrice(box.value, cls) : OPTION_PRICES[box.value][0];
    const now = known ? optionPrice(box.value, cls, svcNow) : optionPrice(box.value, '경차', svcNow);
    if (pct) {
      small.innerHTML = `<s class="opt-was">${won(regular)}</s> <b class="opt-now">+${won(now)}${known ? '' : '~'}</b> <em class="opt-off">${pct}%↓</em>`;
      chip?.classList.add('opt-sale');
    } else {
      small.textContent = known ? `+${won(regular)} (${cls} 기준)` : `+${won(regular)}~`;
      chip?.classList.remove('opt-sale');
    }
  });
  renderOptionNotice(form);
}

/* 전기차·수소차 판별 (엔진룸 클리닝 제외용) */
function currentModelName(form) {
  const sel = form.querySelector('#carModelSelect');
  const typed = form.querySelector('[name="carModelCustom"], #carModelCustom');
  const brand = form.querySelector('#carBrandSelect')?.value || '';
  return `${brand} ${sel?.value || ''} ${typed?.value || ''}`;
}
function isEvModel(name) {
  return /아이오닉|EV\d|봉고 EV|일렉트릭|넥쏘|EQ[A-Z]|\bi[4-7]\b|\biX\b|e-트론|ID\.\d|EX\d0|테슬라|모델[3SXY]|사이버트럭|타이칸|폴스타|BYD|돌핀|아토3|씨라이언|전기|수소/i.test(name || '');
}

/* 옵션 선택에 따른 안내 문구 */
function renderOptionNotice(form) {
  const box = form.querySelector('#optionNotice');
  if (!box) return;
  const msgs = [];
  if (isEvModel(currentModelName(form))) msgs.push('🔌 전기차·수소차는 고전압 부품 보호를 위해 엔진룸 클리닝을 진행하지 않습니다.');
  if (form.querySelector('[name="options"][value="월세차 고급 업그레이드"]:checked')) {
    msgs.push('✨ 월세차 고급 업그레이드: 매달 1회 프리미엄 가죽시트 코팅과 프리미엄 왁스 시공이 포함된 고급 세차로 진행합니다.');
  }
  const svcSel = form.querySelector('[name="service"]')?.value || '';
  const salePct = Math.round(((window.AHC_PRICES.OPTION_DISCOUNT || {})[svcSel] || 0) * 100);
  if (salePct) {
    msgs.push(`🏷️ ${svcSel}를 고르셔서 추가 옵션이 ${salePct}% 할인돼요. (송진 제거·전체 유리 묶음가 제외)`);
  }
  // 기본 세차 + 왁스·가죽시트 코팅을 따로 고르면 고급 세차가 더 싼지 알려 줌
  const clsSel = form.querySelector('#carClassHidden')?.value || form.querySelector('#carClassSelect')?.value || '';
  const plusAdds = window.AHC_PRICES.PLUS_ADDS || [];
  const pickedPlus = plusAdds.filter((n) => form.querySelector(`[name="options"][value="${n}"]:checked`));
  let toldUpgrade = false;
  if (svcSel === '외부+내부세차' && pickedPlus.length && PRICE_TABLE[clsSel]) {
    const now = PRICE_TABLE[clsSel]['외부+내부세차'] + pickedPlus.reduce((sum, n) => sum + optionPrice(n, clsSel), 0);
    const plus = PRICE_TABLE[clsSel]['고급 세차'];
    if (now >= plus) {
      msgs.push(`💡 고급 세차로 바꾸면 ${now > plus ? won(now - plus) + ' 더 싸고' : '같은 금액에'} 고급 왁스와 가죽시트 코팅이 모두 들어가요. 다른 옵션도 할인돼요.`);
      toldUpgrade = true;
    }
  }
  if (salePct || toldUpgrade) {
    /* 위에서 안내함 */
  } else if ((svcSel === '외부+내부세차' || svcSel === '일일 외부세차') && form.querySelector('[name="options"]:checked:not([value="송진 제거"])')) {
    const up = Math.round(((window.AHC_PRICES.OPTION_DISCOUNT || {})['고급 세차'] || 0) * 100);
    if (up) msgs.push(`💡 고급 세차로 올리면 가죽시트 코팅·프리미엄 왁스가 더해지고, 고른 옵션도 ${up}% 할인돼요.`);
  }
  if (window.AHC_PRICES.isMonthly(svcSel) && form.querySelector('[name="options"][value="유리 유막제거"]:checked, [name="options"][value="발수코팅"]:checked')) {
    msgs.push('💧 유막제거·발수코팅은 3개월에 한 번이면 충분해요. 월세차는 3개월 이용 시 전면 유막제거 1회가 무료예요 (고급 왁스코팅과 택 1).');
  }
  const fullGlass = (window.AHC_PRICES.GLASS_FULL || []).filter((n) => form.querySelector(`[name="options"][value="${n}"]:checked`));
  const fullUpgrade = form.querySelector('[name="options"][value="프리미엄 전체 유리 업그레이드"]:checked');
  if (fullGlass.length === 2) {
    msgs.push('💧 전체 유리 유막제거와 발수코팅을 함께 고르셔서 묶음가로 계산했어요.');
  }
  const roofPicked = (window.AHC_PRICES.ROOF_GLASS || []).filter((n) => form.querySelector(`[name="options"][value="${n}"]:checked`));
  if (roofPicked.length === 2) {
    msgs.push('💧 글라스루프 유막제거와 발수코팅을 함께 고르셔서 묶음가로 계산했어요.');
  }
  if (roofPicked.length) {
    msgs.push('🪟 글라스루프는 테슬라처럼 지붕이 통유리인 차량의 지붕 유리 작업이에요. 전면·전체 유리 요금에 추가되는 금액이고, 일반 개폐식 선루프는 해당되지 않아요. 지붕은 시야용이 아니라 오염 방지·세차 편의용이에요. 시야가 목적이면 앞유리 발수코팅이 먼저예요.');
  }
  if (fullGlass.length || fullUpgrade) {
    msgs.push('🚪 전체 유리는 앞·옆·뒷유리를 작업해요 (선루프 제외). 옆유리는 창문을 조금 내려야 윗부분까지 작업돼요. 비대면으로 창문을 내릴 수 없으면 문틀 안쪽 윗부분은 제외될 수 있어요.');
  }
  if (svcSel === '프리미엄 세차') {
    msgs.push(`💎 프리미엄 세차: 고급 세차(프리미엄 가죽시트 코팅 + 프리미엄 왁스 시공)에 전면 유리 유막제거와 발수코팅까지 포함돼 있어요.${fullUpgrade ? '' : " 옆·뒷유리까지 원하시면 '프리미엄 전체 유리 업그레이드'를 골라 주세요."}`);
  }
  if (form.querySelector('[name="options"][value="송진 제거"]:checked')) {
    msgs.push(`🌲 송진 제거는 가벼움 ${won(window.AHC_PRICES.RESIN['가벼움'])} 기준이며, 현장에서 상태(가벼움·보통·심함)를 확인한 뒤 요금이 추가될 수 있어요. 보통 ${won(window.AHC_PRICES.RESIN['보통'])} · 심함은 현장 견적이며, 작업 전에 금액을 먼저 안내드립니다.`);
  }
  if (svcSel === '실내 단독 세차' && PRICE_TABLE[clsSel]) {
    const both = PRICE_TABLE[clsSel]['실내 단독 세차'] + PRICE_TABLE[clsSel]['일일 외부세차'];
    const plus = PRICE_TABLE[clsSel]['고급 세차'];
    msgs.push(`🧽 실내 단독 세차는 고급 세차 수준 실내 관리에 가죽시트 세정·코팅(더클래스 가죽 전용 용품)까지 포함이에요.${both > plus ? ` 외부까지 원하시면 고급 세차(${won(plus)})가 따로 하는 것보다 ${won(both - plus)} 이득이에요.` : ''}`);
  }
  if (form.querySelector('[name="options"][value="가죽시트 집중세정"]:checked')) {
    msgs.push('🧴 가죽시트 집중세정: 마프라 가죽 전용 세제로 시트를 한 자리씩 집중 세정한 뒤 보호 코팅까지 해 드려요. 깊게 밴 이염은 한 번에 다 빠지지 않을 수 있어요. 가죽(인조가죽 포함) 시트 전용이에요.');
  }
  if (form.querySelector('[name="options"][value="페인트 클렌징"]:checked')) {
    const waxIncluded = svcSel === '고급 세차' || svcSel === '프리미엄 세차';
    const waxPicked = form.querySelector('[name="options"][value="고급 왁스코팅"]:checked');
    msgs.push(waxIncluded || waxPicked
      ? '✨ 페인트 클렌징으로 묵은 왁스·산화막을 벗긴 뒤 왁스로 보호막을 입혀 마무리해요.'
      : '✨ 페인트 클렌징은 기존 왁스 막까지 벗겨내요. 도장 보호를 위해 고급 왁스코팅을 함께 고르시는 걸 추천해요.');
  }
  if (form.querySelector('[name="options"][value="엔진룸 클리닝"]:checked')) {
    msgs.push('🔧 엔진룸 클리닝은 엔진이 식은 상태에서 진행하며, 누유가 심한 경우 정비가 먼저 필요할 수 있어요.');
  }
  box.innerHTML = msgs.map((m) => `<p>${m}</p>`).join('');
  box.classList.toggle('hidden', !msgs.length);
}

function renderQuote(form) {
  refreshOptionChips(form);
  renderTravelNote(form);
  const linesEl = form.querySelector('#quoteLines');
  const totalEl = form.querySelector('#quoteTotal');
  const labelEl = form.querySelector('#quoteTotalLabel');
  const carEl   = form.querySelector('#quoteCar');
  if (!linesEl || !totalEl) return;

  const q = buildQuote(form);
  carEl.textContent = q.car ? `${q.car}${q.cls ? ` · ${q.cls}` : ''}` : '차량을 선택해주세요';
  labelEl.textContent = q.monthly ? '합계 (월 기준)' : '합계';

  if (!q.lines.length) {
    linesEl.innerHTML = '<li class="quote-empty">차종 구분과 희망 서비스를 선택하면 금액이 계산됩니다.</li>';
    totalEl.textContent = '-';
    return;
  }
  linesEl.innerHTML = q.lines
    .map(([name, price, gift]) => {
      const value = gift && !price ? gift : `${price < 0 ? '-' : ''}${won(Math.abs(price))}`;
      return `<li class="${price < 0 || gift ? 'quote-discount' : ''}"><span>${esc(name)}</span><b>${esc(value)}</b></li>`;
    })
    .join('');
  totalEl.textContent = q.ready ? won(q.total) : `${won(q.total)} + 세차 요금 상담`;
  renderDirtyNote(form, q.cls);
}

/* 방문 지역 선택 칸 — 동네 목록은 prices.js TRAVEL_ZONES 에서 읽음 */
function fillTravelAreas(form) {
  const sel = form.querySelector('#travelAreaSelect');
  const P = window.AHC_PRICES;
  if (!sel || !P.TRAVEL_ZONES || sel.options.length > 1) return;
  P.TRAVEL_ZONES.forEach((z) => {
    const group = document.createElement('optgroup');
    group.label = `${z.name} · ${z.fee ? `출장비 +${won(z.fee)}` : '출장비 무료'}`;
    z.areas.forEach((area) => group.append(new Option(area, area)));
    sel.append(group);
  });
  const etc = document.createElement('optgroup');
  etc.label = '권외';
  etc.append(new Option(P.TRAVEL_ETC, P.TRAVEL_ETC));
  sel.append(etc);
}

/* 방문 지역 아래 안내 한 줄 */
function renderTravelNote(form) {
  const note = form.querySelector('#travelNote');
  if (!note) return;
  const P = window.AHC_PRICES;
  const svc = form.querySelector('[name="service"]')?.value || '';
  const t = P.travelInfo(form.querySelector('[name="travelArea"]')?.value || '');
  if (!t) { note.textContent = '중산·시지 일대는 출장비가 없고, 멀수록 지역별 출장비가 붙어요.'; return; }
  if (form.dataset.bookingMode === 'existing') { note.textContent = '기존 월세차 회원님은 계약 때 안내드린 대로 진행돼요. 방문 지역만 골라 주세요.'; return; }
  if (t.etc) { note.textContent = '목록에 없는 지역은 카카오톡으로 출장비를 먼저 협의한 뒤 확정해요.'; return; }
  if (!t.fee) { note.textContent = `✅ ${t.name}: 출장비 무료예요.`; return; }
  const visits = P.travelVisits(svc);
  note.textContent = visits > 1
    ? `${t.name} 출장비는 방문 1회당 ${won(t.fee)} · 월 ${visits}회 방문 ${won(t.fee * visits)}이 예상 금액에 더해져요.`
    : `${t.name} 출장비 ${won(t.fee)}이 예상 금액에 더해져요.`;
}

/* 오염이 심한 차량 추가요금 안내 — 금액은 실내 집중세차 요금과 같음 */
function renderDirtyNote(form, cls) {
  const note = form.querySelector('#quoteNote');
  if (!note) return;
  if (form.querySelector('[name="options"][value="실내 집중세차"]:checked')) {
    note.innerHTML = '실내 집중세차를 고르셨어요. 오염이 심한 실내도 이 옵션으로 꼼꼼히 진행하며, 그 밖에 추가 작업이 필요하면 작업 전에 사진과 금액을 먼저 안내드려요.';
    return;
  }
  const amount = cls in SIZE_OF_CLASS
    ? `+${won(optionPrice('실내 집중세차', cls))}`
    : esc(window.AHC_PRICES.text('opt:실내 집중세차', 'sizes'));
  note.innerHTML = `⚠️ 반려동물 털·흙모래·음식물 얼룩·장기간 미세차 등 <b>오염이 심한 차량은 현장 확인 후 실내 집중세차 요금(${amount})이 추가될 수 있어요.</b> 작업 전에 사진과 금액을 먼저 안내드리고 동의하실 때만 진행해요. 동의하지 않으시면 기본 범위로 세차해 드려요.`;
}

function bindBookingExtras() {
  const form = document.querySelector('#bookingForm');
  if (!form || form.dataset.extrasReady) return;
  form.dataset.extrasReady = '1';

  const brandSel  = form.querySelector('#carBrandSelect');
  const modelSel  = form.querySelector('#carModelSelect');
  const customWrap = form.querySelector('#carCustomWrap');
  const customInput = form.querySelector('#carCustomInput');
  const hiddenCar = form.querySelector('#carHidden');
  const classSel  = form.querySelector('#carClassSelect');
  const hint      = form.querySelector('#carClassHint');
  if (!brandSel || !modelSel || !hiddenCar || !classSel) return;
  fillTravelAreas(form);

  brandSel.innerHTML = '<option value="">제조사를 선택하세요</option>'
    + CAR_DB.map(([brand]) => `<option value="${brand}">${brand}</option>`).join('')
    + '<option value="기타">기타 (직접 입력)</option>';

  const ETC = '기타 (직접 입력)';

  function fillModels() {
    const entry = CAR_DB.find(([brand]) => brand === brandSel.value);
    if (!brandSel.value) {
      modelSel.innerHTML = '<option value="">제조사를 먼저 선택하세요</option>';
    } else if (!entry) {
      modelSel.innerHTML = `<option value="${ETC}">${ETC}</option>`;
      modelSel.value = ETC;
    } else {
      modelSel.innerHTML = '<option value="">모델을 선택하세요</option>'
        + entry[1].map(([model, cls]) => `<option value="${model}" data-class="${cls}">${model}</option>`).join('')
        + `<option value="${ETC}">${ETC}</option>`;
    }
    syncCar();
  }

  const classHidden = form.querySelector('#carClassHidden');

  function setCarClass(value, locked) {
    classSel.value = value;
    classSel.disabled = locked;
    if (classHidden) classHidden.value = value;
  }

  function syncCar() {
    const brand = brandSel.value;
    const model = modelSel.value;
    const isEtc = !brand || model === ETC || (brand === '기타');
    customWrap.classList.toggle('hidden', !isEtc || !brand);
    form.querySelector('#carCustomNote')?.classList.toggle('hidden', !isEtc || !brand);
    customInput.required = isEtc && !!brand;

    if (isEtc) {
      const typed = (customInput.value || '').trim();
      hiddenCar.value = typed ? (brand && brand !== '기타' ? `${brand} ${typed}` : typed) : '';
      setCarClass(classSel.value, false);
      if (hint) hint.textContent = '직접 선택해 주세요 · 모르면 카톡으로 사진 보내 주세요';
      return;
    }
    hiddenCar.value = model ? `${brand} ${model}` : '';

    const picked = modelSel.selectedOptions[0];
    const cls = picked ? picked.dataset.class || '' : '';
    setCarClass(cls, Boolean(cls));
    if (hint) hint.textContent = cls ? `자동 선택: ${cls}` : '모델을 고르면 자동으로 선택됩니다';
  }

  classSel.addEventListener('change', () => {
    if (classHidden) classHidden.value = classSel.value;
  });
  brandSel.addEventListener('change', fillModels);
  modelSel.addEventListener('change', syncCar);
  customInput.addEventListener('input', syncCar);

  const svcSel = form.querySelector('[name="service"]');
  const promoField = form.querySelector('#promoField');
  const promoGrid = form.querySelector('#promoGrid');

  function benefitChoices() {
    const svc = svcSel ? svcSel.value : '';
    const list = (state.promos || DEFAULT_PROMOS)
      .filter((promo) => promo.auto && autoBenefits[promo.auto])
      .filter((promo) => !promo.services || !promo.services.length || promo.services.includes(svc))
      .map((promo) => ({
        key: `promo:${promo.id}`,
        label: promoLabel(promo),
        amount: promo.amount || 0,
        gift: promo.gift || '',
        auto: true,
      }));
    const coupons = myCoupons
      .filter((coupon) => !Array.isArray(coupon.services) || !coupon.services.length || coupon.services.includes(svc))
      .map((coupon) => ({
      key: `coupon:${coupon.code}`,
      label: `${coupon.label} (${coupon.code})`,
      amount: coupon.amount || 0,
      gift: coupon.gift || '',
      auto: false,
    }));
    return [...list, ...coupons];
  }

  function renderPromoOptions() {
    if (!promoGrid) return;
    const choices = benefitChoices();
    if (!choices.some((choice) => choice.key === selectedBenefit)) selectedBenefit = '';
    const rows = [{ key: '', label: '혜택 사용 안 함', amount: 0, gift: '', auto: false }, ...choices];
    promoGrid.innerHTML = rows.map((row) => {
      const badge = row.key === ''
        ? ''
        : `<small>${row.amount ? `-${row.amount.toLocaleString('ko-KR')}원` : (row.gift || '혜택 제공')}${row.auto ? ' <em class="auto-mark">자동 확인</em>' : ''}</small>`;
      return `<label class="opt-chip promo-chip"><input type="radio" name="promo" value="${esc(row.key)}"${row.key === selectedBenefit ? ' checked' : ''}><span>${esc(row.label)}${badge}</span></label>`;
    }).join('');
  }

  promoGrid?.addEventListener('change', (event) => {
    const picked = event.target.closest('[name="promo"]');
    if (picked) { selectedBenefit = picked.value; renderQuote(form); }
  });

  form.querySelector('#couponCode')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      form.querySelector('#couponCheck')?.click();
    }
  });

  form.querySelector('#couponCheck')?.addEventListener('click', async () => {
    const input = form.querySelector('#couponCode');
    const msg = form.querySelector('#couponMsg');
    const code = (input.value || '').trim().toUpperCase();
    if (!code) return;
    msg.textContent = '확인 중…';
    msg.className = 'coupon-msg';
    const result = await (window.checkCoupon ? window.checkCoupon(code) : Promise.resolve(null));
    if (!result) { msg.textContent = '쿠폰 확인 기능을 사용할 수 없습니다. 문자나 카카오채널로 문의해주세요.'; return; }
    if (!result.valid) { msg.textContent = result.reason || '사용할 수 없는 쿠폰입니다.'; msg.className = 'coupon-msg bad'; return; }
    if (!myCoupons.some((coupon) => coupon.code === result.code)) myCoupons.push(result);
    window.__myCoupons = myCoupons;
    const svcNow = svcSel ? svcSel.value : '';
    const usable = !Array.isArray(result.services) || !result.services.length || result.services.includes(svcNow);
    if (!usable) {
      msg.textContent = `이 쿠폰은 ${result.services.join(' · ')}에만 사용할 수 있습니다. 희망 서비스를 바꿔주세요.`;
      msg.className = 'coupon-msg bad';
      renderPromoOptions();
      return;
    }
    selectedBenefit = `coupon:${result.code}`;
    msg.textContent = `${result.label} 쿠폰이 적용되었습니다.`;
    msg.className = 'coupon-msg good';
    input.value = '';
    renderPromoOptions();
    renderQuote(form);
  });

  window.addEventListener('coupons:update', (event) => {
    myCoupons = Array.isArray(event.detail) ? event.detail : [];
    window.__myCoupons = myCoupons;
    renderPromoOptions();
    renderQuote(form);
  });

  window.addEventListener('benefits:update', (event) => {
    autoBenefits = { ...autoBenefits, ...(event.detail || {}) };
    renderPromoOptions();
    renderQuote(form);
  });

  const refreshQuote = () => renderQuote(form);
  if (svcSel) svcSel.addEventListener('change', () => { renderPromoOptions(); renderQuote(form); });
  form.addEventListener('change', refreshQuote);
  form.addEventListener('input', refreshQuote);

  form.addEventListener('reset', () => setTimeout(() => {
    fillModels();
    if (hint) hint.textContent = '모델을 고르면 자동으로 선택됩니다';
  }, 0));

  fillModels();
  renderPromoOptions();
  renderQuote(form);
}

/* 관리자가 지운 전후 사진은 모든 화면에서 숨김 */
const HIDDEN_GALLERY_KEY = 'athomeHiddenGallery';
function hiddenGalleryIds() {
  try { return new Set(JSON.parse(localStorage.getItem(HIDDEN_GALLERY_KEY) || '[]')); }
  catch { return new Set(); }
}
function applyHiddenGallery(ids) {
  if (ids) localStorage.setItem(HIDDEN_GALLERY_KEY, JSON.stringify([...ids]));
  if (!state || !Array.isArray(state.gallery)) return false;
  const hidden = hiddenGalleryIds();
  const before = state.gallery.length;
  state.gallery = state.gallery.filter((g) => !hidden.has(g.id));
  if (state.gallery.length !== before) { save(); return true; }
  return false;
}
window.applyHiddenGallery = applyHiddenGallery;

async function init() {
  await loadPublished();
  state = loadLocal();
  restorePublishedSectionsOnce();
  mergePublishedGallery();
  mergePublishedReviews();
  if (publishedState && Array.isArray(publishedState.promos) && publishedState.promos.length) {
    state.promos = deepClone(publishedState.promos);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }
  applyHiddenGallery();
  renderBlogPosts();
  bindEvents();
  render();
  bindBookingExtras();

  if ('serviceWorker' in navigator) {
    // init은 content.json을 기다린 뒤 실행되므로 load가 이미 지났을 수 있음 → 그땐 바로 등록
    const regSW = () => navigator.serviceWorker.register('./service-worker.js').catch(console.warn);
    if (document.readyState === 'complete') regSW();
    else window.addEventListener('load', regSW);
  }
}

init();

/* 네이버 블로그 작업 일지 (GitHub Actions가 data/blog.json 갱신)
   - 홈: 최신 3개 / 일지 탭: 전체 */
async function renderBlogPosts() {
  const homeBox = document.querySelector('#blogPosts');
  const pageBox = document.querySelector('#worklogPosts');
  const tipsBox = document.querySelector('#tipsPosts');
  if (!homeBox && !pageBox && !tipsBox) return;
  const esc2 = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const card = (p) => `
      <a class="blog-post${p.thumb ? '' : ' no-thumb'}" href="${esc2(p.link)}" target="_blank" rel="noopener">
        ${p.thumb ? `<img class="blog-thumb" src="${esc2(p.thumb)}" alt="${esc2(p.title || '출장세차 작업 일지')} 사진" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('no-thumb');this.remove()">` : ''}
        <div>
          <p class="blog-meta">${esc2(p.date)}${p.category ? ' · ' + esc2(p.category) : ''}</p>
          <p class="blog-title">${esc2(p.title)}</p>
          ${p.summary ? `<p class="blog-sum">${esc2(p.summary)}</p>` : ''}
        </div>
      </a>`;
  const empty = '<div class="blog-empty">아직 올라온 작업 일지가 없습니다.</div>';
  const emptyTips = '<div class="blog-empty">아직 올라온 차관리 상식이 없습니다.</div>';
  // 탭 전환 (작업일지 / 차관리 상식)
  document.querySelectorAll('[data-blog-tab]').forEach((btn) => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => {
      const key = btn.dataset.blogTab;
      document.querySelectorAll('[data-blog-tab]').forEach((b) => {
        const on = b === btn;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      document.querySelectorAll('[data-blog-panel]').forEach((p) => p.classList.toggle('hidden', p.dataset.blogPanel !== key));
    });
  });
  try {
    const res = await fetch(`data/blog.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    const posts = data.posts || [];
    if (homeBox) homeBox.innerHTML = posts.length ? posts.slice(0, 3).map(card).join('') : empty;
    if (pageBox) pageBox.innerHTML = posts.length ? posts.map(card).join('') : empty;
    const tips = data.tips || [];
    if (tipsBox) tipsBox.innerHTML = tips.length ? tips.map(card).join('') : emptyTips;
  } catch (err) {
    document.querySelector('#blogSection')?.classList.add('hidden');
    const fail = '<div class="blog-empty">글을 불러오지 못했습니다. 아래 버튼으로 블로그에서 확인해 주세요.</div>';
    if (pageBox) pageBox.innerHTML = fail;
    if (tipsBox) tipsBox.innerHTML = fail;
  }
}

/* ── 월세차 라운지 ── */
function renderVip() {
  const sel = document.querySelector('#vipClass');
  const out = document.querySelector('#vipCalcResult');
  if (!sel || !out || typeof PRICE_TABLE === 'undefined') return;
  if (!sel.options.length) {
    sel.innerHTML = Object.keys(PRICE_TABLE).map((c) => `<option${c === '대형 SUV' ? ' selected' : ''}>${c}</option>`).join('');
    sel.addEventListener('change', renderVip);
  }
  const p = PRICE_TABLE[sel.value];
  const won = (n) => `${Number(n).toLocaleString('ko-KR')}원`;
  const plans = [
    ['월 2회', p['일일 외부세차'] + p['외부+내부세차'], p['월 2회']],
    ['월 4회', p['일일 외부세차'] * 3 + p['외부+내부세차'], p['월 4회']],
  ];
  out.innerHTML = plans.map(([name, daily, monthly]) => {
    const save = daily - monthly;
    const pct = Math.round(save / daily * 100);
    return `<div class="vip-plan"><h5>${name}</h5>
      <div class="row"><span>일일세차로 받으면</span><s>${won(daily)}</s></div>
      <div class="row"><span>월세차</span><b>${won(monthly)}</b></div>
      <div class="save">${save > 0 ? `매달 ${won(save)} 절약 (${pct}%)` : '같은 금액으로 정기 관리'}</div></div>`;
  }).join('');
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-vip-start]');
  if (!btn) return;
  if (!document.querySelector('#booking.active')) go('booking');
  const svc = document.querySelector('#bookingForm [name="service"]');
  if (svc) {
    svc.value = btn.dataset.vipStart;
    svc.dispatchEvent(new Event('change', { bubbles: true }));
  }
});
document.addEventListener('click', (e) => { if (e.target.closest('[data-go="vip"]')) setTimeout(renderVip, 0); });
/* 어떤 경로로 들어와도 바로 금액이 보이도록 — 앱이 열릴 때 중형 SUV 기준으로 미리 계산 */
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderVip);
else renderVip();
window.addEventListener('hashchange', () => { if (/vip/.test(location.hash)) renderVip(); });

/* 예약 화면 — 일일세차를 고르면 월세차 절약 금액 안내 */
function renderVipNudge() {
  const form = document.querySelector('#bookingForm');
  const box = document.querySelector('#vipNudge');
  if (!form || !box || typeof PRICE_TABLE === 'undefined') return;
  const svc = form.querySelector('[name="service"]')?.value || '';
  const cls = form.querySelector('#carClassHidden')?.value || form.querySelector('#carClassSelect')?.value || '';
  const p = PRICE_TABLE[cls];
  if (!p || !/일일|외부\+내부/.test(svc)) { box.classList.add('hidden'); return; }
  const won = (n) => `${Math.round(n).toLocaleString('ko-KR')}원`;
  const daily4 = p['일일 외부세차'] * 3 + p['외부+내부세차'];
  const save = daily4 - p['월 4회'];
  box.innerHTML = `<p>💡 같은 차를 <b>월 4회</b>로 맡기시면 1회 약 <b>${won(p['월 4회'] / 4)}</b> (일일 외부 ${won(p['일일 외부세차'])}).<br>매달 <b>${won(save)}</b> 아끼고, 첫 달 5,000원 할인까지 받으실 수 있어요.</p>
    <div class="vip-nudge-btns"><button type="button" class="primary-btn" data-vip-start="월 4회">월 4회로 바꾸기</button><button type="button" class="secondary-btn" data-go="vip">월세차 혜택 보기</button></div>`;
  box.classList.remove('hidden');
}
document.addEventListener('change', (e) => { if (e.target.closest('#bookingForm')) setTimeout(renderVipNudge, 0); });
document.addEventListener('click', (e) => { if (e.target.closest('[data-vip-start]')) setTimeout(renderVipNudge, 50); });

/* 케어 팁 → 해당 옵션이 체크된 예약 화면으로 */
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-care-option]');
  if (!btn) return;
  go('booking');
  const form = document.querySelector('#bookingForm');
  const svc = form?.querySelector('[name="service"]');
  if (svc && !svc.value) { svc.value = '일일 외부세차'; svc.dispatchEvent(new Event('change', { bubbles: true })); }
  const box = form?.querySelector(`[name="options"][value="${btn.dataset.careOption}"]`);
  if (box && !box.checked) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); }
  setTimeout(() => box?.closest('label')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300);
});

/* ===== 요금 탭 차종 펼침 (index.html) ===== */
try {
(function(){
          var root = document.getElementById('priceAccordion');
          if(!root) return;
          root.addEventListener('click', function(e){
            var btn = e.target && e.target.closest ? e.target.closest('.pw-row') : null;
            if(!btn || !root.contains(btn)) return;
            var item = btn.parentNode;
            var open = item.classList.contains('is-open');
            var items = root.querySelectorAll('.pw-item');
            for(var i=0;i<items.length;i++){
              items[i].classList.remove('is-open');
              items[i].querySelector('.pw-row').setAttribute('aria-expanded','false');
            }
            if(!open){
              item.classList.add('is-open');
              btn.setAttribute('aria-expanded','true');
            }
          });
        })();
} catch (e) { console.error('[요금 탭 차종 펼침 (index.html)]', e); }

/* ===== 주소로 화면 이동 (index.html #hash-go) ===== */
try {
window.addEventListener('load',function(){try{var h=(location.hash||'').replace(/^#\/?/,'');if(h&&h!=='home'&&document.getElementById(h)&&typeof go==='function'){setTimeout(function(){go(h)},50)}}catch(e){}});
/* 앱이 열린 상태에서 주소(#/booking 등)만 바뀌어도 그 화면으로 이동 */
window.addEventListener('hashchange',function(){try{var h=(location.hash||'').replace(/^#\/?/,'');var el=h&&document.getElementById(h);if(el&&el.classList.contains('page')&&!el.classList.contains('active')&&typeof go==='function'){go(h)}}catch(e){}});
} catch (e) { console.error('[주소로 화면 이동 (index.html #hash-go)]', e); }

/* ===== 세차 3단계(계단식) — 요금 탭에 같은 블록 복사 · 계단 막대를 누르면 해당 카드로 이동 ===== */
(function () {
  function init() {
    const src = document.querySelector('#washGuideSection [data-stairs]');
    document.querySelectorAll('[data-stairs-slot]').forEach((slot) => {
      if (!src) return;
      const copy = src.cloneNode(true);
      copy.hidden = false;   // 홈에서는 숨겨 둔 원본, 요금 탭에서는 보이게
      slot.replaceWith(copy);
    });
    document.addEventListener('click', (e) => {
      const bar = e.target.closest('.st-bar[data-stair]');
      if (!bar) return;
      const card = bar.closest('[data-stairs]')?.querySelector('.' + bar.dataset.stair);
      if (!card) return;
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.remove('st-flash'); void card.offsetWidth; card.classList.add('st-flash');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/* ===== 요금 탭 · 내 차 요금만 보기 ===== */
(function () {
  const KEY = 'ahcMyCarClass';
  function init() {
    const sel = document.getElementById('myCarClass');
    const out = document.getElementById('myCarResult');
    if (!sel || !out || !window.AHC_PRICES) return;
    const P = window.AHC_PRICES;
    // 아코디언의 예시 모델 글자를 가져와 선택지에 같이 표시
    const models = {};
    document.querySelectorAll('#priceAccordion .pw-name').forEach((el) => {
      const name = (el.firstChild && el.firstChild.textContent || '').trim();
      const m = el.querySelector('.pw-models');
      if (name) models[name] = m ? m.textContent.trim() : '';
    });
    Object.keys(P.TABLE).forEach((cls) => {
      const o = document.createElement('option'); o.value = cls;
      o.textContent = models[cls] ? `${cls} (${models[cls].replace(/ 등$/, '')})` : cls;
      sel.append(o);
    });
    const won = (n) => `${Math.round(n).toLocaleString('ko-KR')}원`;
    function show(cls) {
      const t = P.TABLE[cls];
      if (!t) { out.innerHTML = '<p class="mcp-empty">차종을 고르면 그 차의 요금만 바로 보여 드려요.</p>'; return; }
      const row = (label, svc, sub) => `<li><span>${label}${sub ? `<small>${sub}</small>` : ''}</span><b>${won(t[svc])}</b><button type="button" class="mcp-book" data-go="booking" data-pick-service="${svc}" data-pick-class="${cls}">예약</button></li>`;
      out.innerHTML = `
        <p class="mcp-cls">${cls}${models[cls] ? `<small>${models[cls]}</small>` : ''}</p>
        <p class="mcp-g">일일세차</p>
        <ul class="mcp-list">
          ${row('외부세차', '일일 외부세차', '도장·유리·휠·타이어')}
          ${row('기본 세차', '외부+내부세차', '외부 + 내부')}
          ${row('고급 세차', '고급 세차', '+ 가죽시트 코팅·프리미엄 왁스')}
          ${row('프리미엄 세차', '프리미엄 세차', '+ 전면 유리 유막제거·발수')}
        </ul>
        <p class="mcp-g">월세차 <small>실내관리 월 1회 포함</small></p>
        <ul class="mcp-list">
          ${row('월 2회', '월 2회', `1회 약 ${won(t['월 2회'] / 2)}`)}
          ${row('월 4회', '월 4회', `1회 약 ${won(t['월 4회'] / 4)} · 실내 1회`)}
          ${t['통학·업무차 월 4회'] ? row('통학·업무차 월 4회', '통학·업무차 월 4회', `실내 2회 · 1회 약 ${won(t['통학·업무차 월 4회'] / 4)}`) : ''}
        </ul>
        <p class="mcp-note">추가 옵션은 아래 '추가 옵션'에서 확인하세요 · 고급·월세차 고르면 옵션 할인</p>`;
    }
    let saved = '';
    try { saved = localStorage.getItem(KEY) || ''; } catch (_) {}
    if (saved && P.TABLE[saved]) sel.value = saved;
    show(sel.value);
    sel.addEventListener('change', () => {
      try { localStorage.setItem(KEY, sel.value); } catch (_) {}
      show(sel.value);
    });
    // 예약 버튼: 차종도 미리 넣어 줌
    out.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick-class]');
      if (!b) return;
      setTimeout(() => {
        const f = document.getElementById('bookingForm'); if (!f) return;
        const cs = f.querySelector('#carClassSelect'); const ch = f.querySelector('#carClassHidden');
        if (cs && !cs.disabled) { cs.value = b.dataset.pickClass; cs.dispatchEvent(new Event('change', { bubbles: true })); }
        if (ch && !ch.value) ch.value = b.dataset.pickClass;
      }, 60);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

/* ===== 통학·업무차 월 4회: 미니밴·승합만 선택 가능 / 같은 사업장 2대 이상 할인 표시 ===== */
(function () {
  function init() {
    const f = document.getElementById('bookingForm'); if (!f || !window.AHC_PRICES) return;
    const P = window.AHC_PRICES;
    const svc = f.querySelector('[name="service"]');
    const opt = svc && [...svc.options].find((o) => o.value === P.BIZ_PLAN);
    const cls = () => f.querySelector('#carClassHidden')?.value || f.querySelector('#carClassSelect')?.value || '';
    const bizNote = f.querySelector('#bizPlanNote');
    function sync() {
      const ok = P.BIZ_PLAN_CLASSES.includes(cls());
      if (opt) { opt.hidden = !ok; opt.disabled = !ok; }
      if (svc && svc.value === P.BIZ_PLAN && !ok && cls()) { svc.value = '월 4회'; svc.dispatchEvent(new Event('change', { bubbles: true })); }
      if (bizNote) bizNote.classList.toggle('hidden', svc?.value !== P.BIZ_PLAN);
      const n = Number(f.querySelector('[name="bizCount"]')?.value || 1);
      const name = (f.querySelector('[name="bizName"]')?.value || '').trim();
      const on = n >= 2 && name.length >= 2;
      if (autoBenefits.biz2 !== on) window.dispatchEvent(new CustomEvent('benefits:update', { detail: { biz2: on } }));
    }
    f.addEventListener('change', () => setTimeout(sync, 0));
    f.addEventListener('input', (e) => { if (e.target.name === 'bizName') setTimeout(sync, 0); });
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
