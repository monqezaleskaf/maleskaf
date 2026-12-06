/* ============================================================
   main.js
   منطق الصفحة الرئيسية للمتجر
   ============================================================ */

const API_BASE = '/api';
const CART_KEY = 'store_cart';
let storeCurrency = (typeof window.STORE_CURRENCY === 'string')
  ? window.STORE_CURRENCY
  : (localStorage.getItem('store_currency') ?? 'ج.م');

function formatCurrency(amount) {
  const num = Number(amount || 0).toFixed(2);
  const cur = String(storeCurrency ?? '').trim();
  return cur ? `${num} ${cur}` : num;
}

let storeTimezone = (typeof window.STORE_TIMEZONE === 'string')
  ? window.STORE_TIMEZONE
  : (localStorage.getItem('store_timezone') ?? '');

async function loadStoreCurrency() {
  try {
    const res = await fetch(`${API_BASE}/settings`);
    const data = await res.json();
    const val =
      data?.settings?.store_currency ??
      data?.store_currency ??
      '';
    storeCurrency = String(val).trim();
    window.STORE_CURRENCY = storeCurrency;
    localStorage.setItem('store_currency', storeCurrency);

    const tzVal =
      data?.settings?.store_timezone ??
      data?.store_timezone ??
      '';
    storeTimezone = String(tzVal).trim();
    window.STORE_TIMEZONE = storeTimezone;
    localStorage.setItem('store_timezone', storeTimezone);

    const restVal =
      data?.settings?.restaurant_mode_enabled ??
      data?.restaurant_mode_enabled ??
      '0';
    const nextRestaurantMode = String(restVal).trim() === '1';
    const nextTablesCount = Math.max(
      1,
      parseInt(
        data?.settings?.restaurant_tables_count ??
        data?.restaurant_tables_count ??
        state.restaurantTablesCount ??
        '10',
        10
      ) || 10
    );
    state.restaurantModeEnabled = nextRestaurantMode;
    state.restaurantTablesCount = nextTablesCount;
    window.RESTAURANT_MODE_ENABLED = nextRestaurantMode;
    window.RESTAURANT_TABLES_COUNT = nextTablesCount;
    localStorage.setItem('restaurant_mode_enabled', nextRestaurantMode ? '1' : '0');
    localStorage.setItem('restaurant_tables_count', String(nextTablesCount));
    syncHallNavTabVisibility();

    if (nextRestaurantMode) {
      state.selectedBrand = null;
    }

    renderBrands();
    renderCategories();

    if (state.products.length > 0) {
      renderProducts();
      if (typeof pmCurrentProduct !== 'undefined' && pmCurrentProduct) {
        renderProductModal(pmCurrentProduct);
      }
    }
  } catch (e) {
    // في حال فشل الجلب نكتفي بالقيمة الحالية المخزنة
  }
}

// ---------- State ----------
const state = {
  products: [],
  filtered: [],
  selectedBrand: null,   // null = كل الماركات
  selectedCategory: null,
  brands: [],
  categories: [],
  restaurantModeEnabled: localStorage.getItem('restaurant_mode_enabled') === '1',
  restaurantTablesCount: Math.max(
    1,
    parseInt(localStorage.getItem('restaurant_tables_count') || '10', 10) || 10
  ),
  hallSelectedTable: null,
  hallSelectedCategory: null,
  hallQuantities: {}
};

// ---------- DOM refs ----------
const $ = (sel) => document.querySelector(sel);
const productsGrid = $('#productsGrid');
const brandButtons = $('#brandButtons');
const categoryChips = $('#categoryChips');
const loadingState = $('#loadingState');
const emptyState = $('#emptyState');
const cartBadge = $('#cartBadge');

// ============================================================
// 1) CART (localStorage)
// ============================================================
function loadCart() {
  try { return JSON.parse(localStorage.getItem(CART_KEY) || '[]'); }
  catch { return []; }
}
function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  updateCartBadge();
}
function updateCartBadge() {
  const cart = loadCart();
  const totalQty = cart.reduce((s, i) => s + i.quantity, 0);
  cartBadge.textContent = totalQty;
  cartBadge.style.display = totalQty > 0 ? 'inline-block' : 'none';
}
function addToCart(product, quantity) {
  const cart = loadCart();
  
  // تحويل الـ id إلى رقم لضمان المقارنة الصحيحة
  const productId = Number(product.id);
  
  // البحث عن المنتج في السلة
  const existing = cart.find(i => Number(i.id) === productId);
  
  if (existing) {
    // إذا كان موجوداً، نزيد الكمية فقط
    existing.quantity = Math.min(existing.quantity + quantity, product.stock);
  } else {
    // إذا لم يكن موجوداً، نضيفه كمنتج جديد مع بياناته الصحيحة
    cart.push({
      id: productId,
      name: product.name,
      price: Number(product.price),
      image_url: product.image_url || '',
      stock: Number(product.stock),
      quantity: quantity
    });
  }
  
  saveCart(cart);
  showToast(`✅ تمت إضافة ${quantity} × ${product.name} للسلة`);
}

// ============================================================
// 2) TOAST (إشعار بسيط)
// ============================================================
function showToast(msg) {
  const t = document.createElement('div');
  t.textContent = msg;
  t.style.cssText = `
    position:fixed; bottom:100px; left:50%; transform:translateX(-50%);
    background:#0A2472; color:#fff; padding:12px 24px; border-radius:8px;
    z-index:999; font-weight:600; box-shadow:0 4px 12px rgba(0,0,0,0.3);
    direction:rtl; font-size:0.9rem; max-width:90vw; text-align:center;
  `;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2500);
}

// ============================================================
// 3) FETCH PRODUCTS
// ============================================================
async function fetchProducts() {
  try {
    const res = await fetch(`${API_BASE}/products`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'فشل الجلب');
    state.products = data.products || [];
    state.filtered = [...state.products];

    const sortAlpha = (arr) => [...arr].sort((a, b) =>
      String(a).localeCompare(String(b), ['ar', 'en'], { sensitivity: 'base' })
    );

    // استخراج الماركات والأقسام وترتيبها أبجدياً
    state.brands = sortAlpha([...new Set(state.products.map(p => p.brand).filter(Boolean))]);
    state.categories = sortAlpha([...new Set(state.products.map(p => p.category).filter(Boolean))]);

    renderBrands();
    renderCategories();
    renderProducts();

    loadingState.classList.add('hidden');
  } catch (err) {
    loadingState.textContent = '❌ حدث خطأ في تحميل المنتجات: ' + err.message;
    console.error(err);
  }
}

function getAvailableCategories() {
  const sourceProducts = (!state.restaurantModeEnabled && state.selectedBrand)
    ? state.products.filter(p => p.brand === state.selectedBrand)
    : state.products;

  const uniqueCats = [...new Set(sourceProducts.map(p => p.category).filter(Boolean))];
  return uniqueCats.sort((a, b) =>
    String(a).localeCompare(String(b), ['ar', 'en'], { sensitivity: 'base' })
  );
}

// ============================================================
// 4) RENDER BRANDS
// ============================================================
function renderBrands() {
  const brandSelector = document.getElementById('brandSelector');
  if (state.restaurantModeEnabled) {
    state.selectedBrand = null;
    brandButtons.innerHTML = '';
    if (brandSelector) brandSelector.classList.add('hidden');
    return;
  }

  if (brandSelector) brandSelector.classList.remove('hidden');
  brandButtons.innerHTML = '';

  const isAllSelected = state.selectedBrand === null;

  // 1. إضافة زر "جميع الماركات" في البداية
  const allBtn = document.createElement('button');
  allBtn.className = 'category-chip' + (isAllSelected ? ' active' : '');
  allBtn.id = 'showAllBtn';
  allBtn.style.flexShrink = '0';
  allBtn.innerHTML = 'جميع الماركات';
  allBtn.onclick = () => {
    state.selectedBrand = null;
    state.selectedCategory = null;
    renderBrands();
    renderCategories();
    applyFilters();
  };
  brandButtons.appendChild(allBtn);

  // 2. إضافة باقي أزرار الماركات
  state.brands.forEach(brand => {
    const chip = document.createElement('button');
    chip.className = 'brand-chip' + (state.selectedBrand === brand ? ' active' : '');
    chip.textContent = brand;
    chip.onclick = () => {
      state.selectedBrand = brand;

      const availableCats = getAvailableCategories();
      if (state.selectedCategory && !availableCats.includes(state.selectedCategory)) {
        state.selectedCategory = null;
      }

      renderBrands();
      renderCategories();
      applyFilters();
    };
    brandButtons.appendChild(chip);
  });
}

// ============================================================
// 5) RENDER CATEGORIES
// ============================================================
function renderCategories() {
  const categoryBar = document.getElementById('categoryBar');
  categoryChips.innerHTML = '';

  const availableCats = getAvailableCategories();
  if (state.selectedCategory && !availableCats.includes(state.selectedCategory)) {
    state.selectedCategory = null;
  }

  if (availableCats.length === 0) {
    state.selectedCategory = null;
    if (categoryBar) categoryBar.classList.add('hidden');
    return;
  }

  if (categoryBar) categoryBar.classList.remove('hidden');

  const allChip = document.createElement('button');
  allChip.className = 'category-chip' + (state.selectedCategory === null ? ' active' : '');
  allChip.textContent = 'الكل';
  allChip.onclick = () => {
    state.selectedCategory = null;
    renderCategories();
    applyFilters();
  };
  categoryChips.appendChild(allChip);

  availableCats.forEach(cat => {
    const chip = document.createElement('button');
    chip.className = 'category-chip' + (state.selectedCategory === cat ? ' active' : '');
    chip.textContent = cat;
    chip.onclick = () => {
      state.selectedCategory = cat;
      renderCategories();
      applyFilters();
    };
    categoryChips.appendChild(chip);
  });
}

// ============================================================
// 6) APPLY FILTERS
// ============================================================
function applyFilters() {
  const q = (typeof searchInput !== 'undefined' && searchInput)
    ? searchInput.value.trim().toLowerCase()
    : '';

  state.filtered = state.products.filter(p => {
    if (!state.restaurantModeEnabled && state.selectedBrand && p.brand !== state.selectedBrand) return false;
    if (state.selectedCategory && p.category !== state.selectedCategory) return false;

    if (q) {
      const nameMatch = (p.name || '').toLowerCase().includes(q);
      const descMatch = (p.description || '').toLowerCase().includes(q);
      const brandMatch = (p.brand || '').toLowerCase().includes(q);
      const idMatch = String(p.id || '').toLowerCase().includes(q);
      return nameMatch || descMatch || brandMatch || idMatch;
    }

    return true;
  });
  renderProducts();
}

// ============================================================
// 7) RENDER PRODUCTS
// ============================================================
function renderProducts() {
  productsGrid.innerHTML = '';

  if (state.filtered.length === 0) {
    emptyState.classList.remove('hidden');
    return;
  }
  emptyState.classList.add('hidden');

  state.filtered.forEach(p => {
    productsGrid.appendChild(buildProductCard(p));
  });
}

// ============================================================
// 8) BUILD PRODUCT CARD
// ============================================================
function buildProductCard(p) {
  const card = document.createElement('div');
  card.className = 'product-card';
  card.dataset.id = p.id;

  const maxQty = Math.max(1, p.stock || 1);
  const outOfStock = (p.stock || 0) <= 0;

  card.innerHTML = `
    ${p.created_at && (new Date() - new Date(p.created_at)) < 7 * 24 * 60 * 60 * 1000 ? '<span style="position:absolute; top:10px; left:10px; background:#10b981; color:#fff; padding:3px 10px; border-radius:999px; font-size:0.7rem; font-weight:700; z-index:2;">جديد</span>' : ''}
    <span class="product-id-badge">#${p.id}</span>
    <div class="product-img-wrap">
      <img src="/api/image/products/${p.id}.webp" alt="${escapeHtml(p.name)}" loading="lazy" onerror="this.outerHTML='<div class=&quot;product-placeholder&quot;>🛍️</div>';">
    </div>
    <div class="product-info">
      <div class="product-name" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</div>
      <div class="product-meta">
        <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
          <span class="product-price">${formatCurrency(p.price)}</span>
          <span class="qty-total" style="display:none; font-size:0.85rem; color:var(--success); font-weight:700;"></span>
        </div>
        <span class="product-stock ${p.stock <= 5 ? 'low' : ''}">${outOfStock ? 'نفد' : `مخزون: ${p.stock}`}</span>
      </div>
      <div class="qty-control">
        <button class="qty-btn" data-act="minus" ${outOfStock ? 'disabled' : ''}>−</button>
        <input type="range" class="qty-slider" min="1" max="${maxQty}" value="1" ${outOfStock ? 'disabled' : ''}>
        <span class="qty-value">1</span>
        <button class="qty-btn" data-act="plus" ${outOfStock ? 'disabled' : ''}>+</button>
      </div>
      <div class="card-actions">
        <button class="btn-add-cart" ${outOfStock ? 'disabled' : ''}>${outOfStock ? 'نفد المخزون' : '🛒 أضف للسلة'}</button>
        <button class="btn-icon-small share" title="مشاركة">🔗</button>
        <button class="btn-icon-small trash" title="حذف من السلة">🗑️</button>
      </div>
    </div>
  `;

  // ---------- Wire up quantity controls ----------
  const slider = card.querySelector('.qty-slider');
  const qtyVal = card.querySelector('.qty-value');
  const btnMinus = card.querySelector('[data-act="minus"]');
  const btnPlus  = card.querySelector('[data-act="plus"]');
  const addBtn   = card.querySelector('.btn-add-cart');
  const shareBtn = card.querySelector('.share');
  const trashBtn = card.querySelector('.trash');

  function setQty(v) {
    v = Math.max(1, Math.min(maxQty, v));
    slider.value = v;
    qtyVal.textContent = v;
    
    // تحديث السعر الإجمالي
    const totalEl = card.querySelector('.qty-total');
    if (totalEl) {
      if (v > 1) {
        const total = formatCurrency(v * Number(p.price));
        totalEl.textContent = ` ${total}`;
        totalEl.style.display = 'inline';
      } else {
        totalEl.style.display = 'none';
      }
    }
  }
  slider.addEventListener('input', () => setQty(+slider.value));
  btnMinus.onclick = () => setQty(+slider.value - 1);
  btnPlus.onclick  = () => setQty(+slider.value + 1);

  // ---------- Add to cart ----------
  addBtn.onclick = () => {
    // جلب المنتج الصحيح بناءً على الـ id الخاص بالبطاقة
    const currentProduct = state.products.find(prod => prod.id == p.id) || p;
    addToCart(currentProduct, +slider.value);
    setQty(1);
  };

  // ---------- Share ----------
  shareBtn.onclick = () => {
    const arEl = document.querySelector('.brand-text .ar');
    const enEl = document.querySelector('.brand-text .en');
    const storeName = (arEl && arEl.textContent.trim()) || (enEl && enEl.textContent.trim()) || 'متجرنا';
    const url = `${location.origin}/share?id=${p.id}`;
    const text = `شاهد ${p.name} على ${storeName}`;

    document.getElementById('shareWa').href = `https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}`;
    document.getElementById('shareFb').href = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
    document.getElementById('shareTg').href = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;

    document.getElementById('shareCopy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(url);
        showToast('📋 تم نسخ رابط المنتج');
        document.getElementById('shareModal').classList.add('hidden');
      } catch (e) {
        showToast('❌ فشل النسخ');
      }
    };

    const closeMenu = () => document.getElementById('shareModal').classList.add('hidden');
    document.getElementById('shareWa').onclick = closeMenu;
    document.getElementById('shareFb').onclick = closeMenu;
    document.getElementById('shareTg').onclick = closeMenu;

    document.getElementById('shareModal').classList.remove('hidden');
  };

  // ---------- Trash (remove from cart) ----------
  trashBtn.onclick = () => {
    const cart = loadCart().filter(i => i.id !== p.id);
    saveCart(cart);
    showToast('🗑️ تم حذف المنتج من السلة');
  };

  return card;
}

// ============================================================
// 9) HELPERS
// ============================================================
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));
}

// ============================================================
// 10) EVENT LISTENERS (header buttons)
// ============================================================
// تم حذف زر تغيير الماركة

// تم حذف الكود القديم (الزر أصبح يُولد ديناميكياً)

// 11) INIT
// ============================================================
updateCartBadge();
loadStoreCurrency();
fetchProducts();

// ============================================================
// 11-B) HALL DINE-IN FLOW (طاولات فارغة ← أقسام وأصناف وعدد ← إتمام الطلب)
// ============================================================
function syncHallNavTabVisibility() {
  const hallTab = document.getElementById('hallNavTab');
  if (!hallTab) return;
  hallTab.style.display = state.restaurantModeEnabled ? '' : 'none';
}

function getOccupiedHallTables() {
  const occupied = new Set();
  try {
    const localHall = JSON.parse(localStorage.getItem('hall_occupied_tables') || '[]');
    if (Array.isArray(localHall)) {
      localHall.forEach(t => {
        const n = parseInt(t, 10);
        if (!Number.isNaN(n) && n >= 1) occupied.add(n);
      });
    }
  } catch (e) {}
  return occupied;
}

function markHallTableOccupied(tableNumber) {
  const occupied = getOccupiedHallTables();
  occupied.add(Number(tableNumber));
  localStorage.setItem('hall_occupied_tables', JSON.stringify([...occupied]));
}

async function renderHallFreeTables() {
  const grid = document.getElementById('hallFreeTablesGrid');
  const noFreeMsg = document.getElementById('hallNoFreeTablesMsg');
  const tablesStep = document.getElementById('hallTablesStep');
  const menuStep = document.getElementById('hallMenuStep');
  const successBox = document.getElementById('hallOrderSuccess');
  const hint = document.getElementById('hallStepHint');
  if (!grid) return;

  if (tablesStep) tablesStep.classList.remove('hidden');
  if (menuStep) menuStep.classList.add('hidden');
  if (successBox) successBox.classList.add('hidden');
  if (hint) hint.textContent = 'اختر رقم طاولتك الفارغة للبدء باختيار الأقسام والأصناف.';

  grid.innerHTML = '';

  const occupied = getOccupiedHallTables();
  const serverOccupiedTables = new Set();

  try {
    const res = await fetch(`${API_BASE}/orders?hall_occupied=1`, { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    const rawList = Array.isArray(data?.occupied_tables)
      ? data.occupied_tables
      : (Array.isArray(data?.tables) ? data.tables : []);
    rawList.forEach(t => {
      const num = parseInt(t, 10);
      if (!Number.isNaN(num) && num >= 1) {
        serverOccupiedTables.add(num);
        occupied.add(num);
      }
    });
  } catch (_) {}

  let mySession = null;
  try {
    mySession = JSON.parse(localStorage.getItem('hall_my_table_session') || 'null');
  } catch (e) {}

  if (mySession && mySession.table) {
    const myTableNum = Number(mySession.table);
    const maxAgeMs = 4 * 60 * 60 * 1000;
    const isExpired = !mySession.openedAt || (Date.now() - Number(mySession.openedAt)) > maxAgeMs;
    const isClosedByAdmin = !occupied.has(myTableNum) && !serverOccupiedTables.has(myTableNum);

    if (isExpired || isClosedByAdmin) {
      localStorage.removeItem('hall_my_table_session');
      localStorage.removeItem(`hall_my_orders_${myTableNum}`);
      localStorage.removeItem(`hall_table_draft_items_${myTableNum}`);
      mySession = null;
    } else {
      const myWrap = document.createElement('div');
      myWrap.style.cssText = 'grid-column: 1 / -1; background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; padding:12px; margin-bottom:6px;';

      let myOrders = [];
      try {
        myOrders = JSON.parse(localStorage.getItem(`hall_my_orders_${myTableNum}`) || '[]');
      } catch (e) {}

      const ordersSummaryHtml = myOrders.length
        ? myOrders.map(ord => `
            <div style="display:flex; justify-content:space-between; gap:8px; font-size:0.82rem; padding:6px 8px; background:#fff; border-radius:8px; margin-top:6px;">
              <span>${escapeHtml((ord.items || []).map(i => `${i.name} ×${i.quantity}`).join('، '))}</span>
              <strong style="color:var(--primary);">${formatCurrency(ord.total)}</strong>
            </div>
          `).join('')
        : '<div style="font-size:0.82rem; color:var(--text-muted); margin-top:6px;">تم إرسال طلبك وجارٍ تجهيزه وتوجيه النادل.</div>';

      myWrap.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
          <strong style="color:var(--primary);">📋 متابعة طلبات طاولتي (#${myTableNum})</strong>
          <button type="button" class="category-chip active" id="hallAddMoreBtn" style="padding:6px 12px;">➕ زيادة طلب على طاولتي</button>
        </div>
        ${ordersSummaryHtml}
      `;
      grid.appendChild(myWrap);

      setTimeout(() => {
        document.getElementById('hallAddMoreBtn')?.addEventListener('click', () => selectHallTable(myTableNum));
      }, 0);
    }
  }

  if (noFreeMsg) noFreeMsg.classList.add('hidden');

  for (let tableNum = 1; tableNum <= state.restaurantTablesCount; tableNum++) {
    const isBusyInitially = occupied.has(tableNum);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'category-chip';
    btn.style.cssText = isBusyInitially
      ? 'padding: 14px 10px; font-weight: 800; border-radius: 10px; text-align: center; background: #f97316; color: #fff; border-color: #ea580c;'
      : 'padding: 14px 10px; font-weight: 800; border-radius: 10px; text-align: center;';
    btn.textContent = `🪑 طاولة ${tableNum}`;
    btn.onclick = async () => {
      const currentOccupied = getOccupiedHallTables();
      try {
        const res = await fetch(`${API_BASE}/orders?hall_occupied=1`, { cache: 'no-store' });
        const data = await res.json().catch(() => null);
        const rawList = Array.isArray(data?.occupied_tables)
          ? data.occupied_tables
          : (Array.isArray(data?.tables) ? data.tables : []);
        rawList.forEach(t => {
          const n = parseInt(t, 10);
          if (!Number.isNaN(n)) currentOccupied.add(n);
        });
      } catch (_) {}

      let activeSession = null;
      try {
        activeSession = JSON.parse(localStorage.getItem('hall_my_table_session') || 'null');
      } catch (_) {}

      const isMyOwnTable = activeSession && Number(activeSession.table) === tableNum;
      if (currentOccupied.has(tableNum) && !isMyOwnTable) {
        alert('هذه الطاولة مفتوحة لزبون آخر');
        showToast('هذه الطاولة مفتوحة لزبون آخر');
        renderHallFreeTables();
        return;
      }

      selectHallTable(tableNum);
    };
    grid.appendChild(btn);
  }
}

const total = chosenItems.reduce((sum, it) => sum + it.price * it.quantity, 0);
  const tableNum = state.hallSelectedTable;

  let activeSession = null;
  try {
    activeSession = JSON.parse(localStorage.getItem('hall_my_table_session') || 'null');
  } catch (_) {}

  const currentOccupied = getOccupiedHallTables();
  try {
    const res = await fetch(`${API_BASE}/orders?hall_occupied=1`, { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    const rawList = Array.isArray(data?.occupied_tables)
      ? data.occupied_tables
      : (Array.isArray(data?.tables) ? data.tables : []);
    rawList.forEach(t => {
      const n = parseInt(t, 10);
      if (!Number.isNaN(n)) currentOccupied.add(n);
    });
  } catch (_) {}

  const isMyOwnTable = activeSession && Number(activeSession.table) === Number(tableNum);
  if (currentOccupied.has(Number(tableNum)) && !isMyOwnTable) {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = '✅ إتمام الطلب';
    }
    alert('هذه الطاولة مفتوحة لزبون آخر');
    showToast('هذه الطاولة مفتوحة لزبون آخر');
    renderHallFreeTables();
    return;
  }

  try {
    await fetch(`${API_BASE}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer_name: `زبون طاولة #${tableNum}`,
        customer_phone: 'صالة',
        customer_address: `طاولة #${tableNum}`,
        total,
        items: chosenItems
      })
    }).catch(() => {});

    const sessionToken = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const nowTs = Date.now();
    localStorage.setItem('hall_my_table_session', JSON.stringify({
      table: Number(tableNum),
      token: sessionToken,
      openedAt: nowTs
    }));

    try {
      const existingList = JSON.parse(localStorage.getItem(`hall_my_orders_${Number(tableNum)}`) || '[]');
      existingList.push({
        items: chosenItems,
        total,
        at: nowTs
      });
      localStorage.setItem(`hall_my_orders_${Number(tableNum)}`, JSON.stringify(existingList));
    } catch (e) {}

    markHallTableOccupied(tableNum);
    localStorage.setItem('hall_new_order_alert', JSON.stringify({
      table: tableNum,
      total,
      sessionToken,
      at: Date.now()
    }));

    const tablesStep = document.getElementById('hallTablesStep');
    const menuStep = document.getElementById('hallMenuStep');
    const successBox = document.getElementById('hallOrderSuccess');
    const detailsEl = document.getElementById('hallOrderSuccessDetails');

    if (tablesStep) tablesStep.classList.add('hidden');
    if (menuStep) menuStep.classList.add('hidden');
    if (successBox) successBox.classList.remove('hidden');
    if (detailsEl) {
      detailsEl.textContent = `تم فتح الطاولة #${tableNum} وإرسال طلبك (${formatCurrency(total)}) للكاشير ليتم توجيه النادل إليك.`;
    }
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = '✅ إتمام الطلب';
    }
  }

function renderHallCategoriesAndProducts() {
  const catBar = document.getElementById('hallCategoriesBar');
  const prodList = document.getElementById('hallProductsList');
  if (!catBar || !prodList) return;

  const cats = [...new Set(state.products.map(p => p.category).filter(Boolean))];
  catBar.innerHTML = '';

  const allCatBtn = document.createElement('button');
  allCatBtn.type = 'button';
  allCatBtn.className = 'category-chip' + (state.hallSelectedCategory === null ? ' active' : '');
  allCatBtn.textContent = 'الكل';
  allCatBtn.onclick = () => {
    state.hallSelectedCategory = null;
    renderHallCategoriesAndProducts();
  };
  catBar.appendChild(allCatBtn);

  cats.forEach(cat => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'category-chip' + (state.hallSelectedCategory === cat ? ' active' : '');
    btn.textContent = cat;
    btn.onclick = () => {
      state.hallSelectedCategory = cat;
      renderHallCategoriesAndProducts();
    };
    catBar.appendChild(btn);
  });

  const visibleProducts = state.products.filter(p => {
    if ((p.stock || 0) <= 0) return false;
    if (state.hallSelectedCategory && p.category !== state.hallSelectedCategory) return false;
    return true;
  });

  prodList.innerHTML = '';
  if (visibleProducts.length === 0) {
    prodList.innerHTML = '<p style="text-align:center; color:var(--text-muted); padding:16px;">لا توجد أصناف متاحة في هذا القسم</p>';
    return;
  }

  visibleProducts.forEach(p => {
    const pid = Number(p.id);
    const maxQty = Math.max(1, Number(p.stock || 1));
    const currentQty = Number(state.hallQuantities[pid] || 0);

    const row = document.createElement('div');
    row.style.cssText = 'display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; background:#f9fafb; border:1px solid var(--border); border-radius:10px; padding:10px 12px;';
    row.innerHTML = `
      <div style="min-width:150px; flex:1;">
        <div style="font-weight:700; color:#0f172a;">${escapeHtml(p.name)}</div>
        <div style="font-size:0.82rem; color:var(--primary); font-weight:700;">${formatCurrency(p.price)} ${p.category ? `• ${escapeHtml(p.category)}` : ''}</div>
      </div>
      <div class="qty-control" style="gap:8px; margin:0;">
        <button type="button" class="qty-btn hall-minus">−</button>
        <span class="qty-value hall-qty-val">${currentQty}</span>
        <button type="button" class="qty-btn hall-plus">+</button>
      </div>
    `;

    const setRowQty = (nextQ) => {
      const clamped = Math.max(0, Math.min(maxQty, nextQ));
      if (clamped === 0) {
        delete state.hallQuantities[pid];
      } else {
        state.hallQuantities[pid] = clamped;
      }
      row.querySelector('.hall-qty-val').textContent = clamped;
      updateHallOrderTotal();
    };

    row.querySelector('.hall-minus').onclick = () => setRowQty((state.hallQuantities[pid] || 0) - 1);
    row.querySelector('.hall-plus').onclick = () => setRowQty((state.hallQuantities[pid] || 0) + 1);

    prodList.appendChild(row);
  });
}

function updateHallOrderTotal() {
  const totalEl = document.getElementById('hallOrderTotal');
  if (!totalEl) return;

  let total = 0;
  Object.entries(state.hallQuantities).forEach(([pid, qty]) => {
    const prod = state.products.find(p => Number(p.id) === Number(pid));
    if (prod && qty > 0) {
      total += Number(prod.price || 0) * Number(qty);
    }
  });
  totalEl.textContent = formatCurrency(total);
}

async function submitHallOrder() {
  if (!state.hallSelectedTable) {
    showToast('اختر رقم الطاولة أولاً');
    return;
  }

  const chosenItems = Object.entries(state.hallQuantities)
    .filter(([, qty]) => Number(qty) > 0)
    .map(([pid, qty]) => {
      const prod = state.products.find(p => Number(p.id) === Number(pid));
      return {
        product_id: Number(pid),
        name: prod ? prod.name : `صنف #${pid}`,
        price: prod ? Number(prod.price || 0) : 0,
        quantity: Number(qty)
      };
    });

  if (chosenItems.length === 0) {
    showToast('اختر صنفاً واحداً على الأقل وحدد عدده');
    return;
  }

  const submitBtn = document.getElementById('hallSubmitOrderBtn');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = '⏳ جاري إرسال الطلب...';
  }

  const total = chosenItems.reduce((sum, it) => sum + it.price * it.quantity, 0);
  const tableNum = state.hallSelectedTable;

  let activeSession = null;
  try {
    activeSession = JSON.parse(localStorage.getItem('hall_my_table_session') || 'null');
  } catch (_) {}

  const currentOccupied = getOccupiedHallTables();
  try {
    const res = await fetch(`${API_BASE}/orders?hall_occupied=1`, { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    const rawList = Array.isArray(data?.occupied_tables)
      ? data.occupied_tables
      : (Array.isArray(data?.tables) ? data.tables : []);
    rawList.forEach(t => {
      const n = parseInt(t, 10);
      if (!Number.isNaN(n)) currentOccupied.add(n);
    });
  } catch (_) {}

  const isMyOwnTable = activeSession && Number(activeSession.table) === Number(tableNum);
  if (currentOccupied.has(Number(tableNum)) && !isMyOwnTable) {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = '✅ إتمام الطلب';
    }
    alert('هذه الطاولة مفتوحة لزبون آخر');
    showToast('هذه الطاولة مفتوحة لزبون آخر');
    renderHallFreeTables();
    return;
  }

  try {
    await fetch(`${API_BASE}/orders`, {

      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer_name: `زبون طاولة #${tableNum}`,
        customer_phone: 'صالة',
        customer_address: `طاولة #${tableNum}`,
        total,
        items: chosenItems
      })
    }).catch(() => {});

    const sessionToken = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const nowTs = Date.now();
    localStorage.setItem('hall_my_table_session', JSON.stringify({
      table: Number(tableNum),
      token: sessionToken,
      openedAt: nowTs
    }));

    try {
      const existingList = JSON.parse(localStorage.getItem(`hall_my_orders_${Number(tableNum)}`) || '[]');
      existingList.push({
        items: chosenItems,
        total,
        at: nowTs
      });
      localStorage.setItem(`hall_my_orders_${Number(tableNum)}`, JSON.stringify(existingList));
    } catch (e) {}

    markHallTableOccupied(tableNum);
    localStorage.setItem('hall_new_order_alert', JSON.stringify({
      table: tableNum,
      total,
      sessionToken,
      at: Date.now()
    }));

    const tablesStep = document.getElementById('hallTablesStep');
    const menuStep = document.getElementById('hallMenuStep');
    const successBox = document.getElementById('hallOrderSuccess');
    const detailsEl = document.getElementById('hallOrderSuccessDetails');

    if (tablesStep) tablesStep.classList.add('hidden');
    if (menuStep) menuStep.classList.add('hidden');
    if (successBox) successBox.classList.remove('hidden');
    if (detailsEl) {
      detailsEl.textContent = `تم فتح الطاولة #${tableNum} وإرسال طلبك (${formatCurrency(total)}) للكاشير ليتم توجيه النادل إليك.`;
    }
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = '✅ إتمام الطلب';
    }
  }
}

function openHallModal() {
  if (!state.restaurantModeEnabled) return;
  const modal = document.getElementById('hallModal');
  if (!modal) return;
  modal.style.zIndex = '1200';
  modal.classList.remove('hidden');
  document.body.classList.add('modal-open');
  renderHallFreeTables();
}
window.openHallModal = openHallModal;

function closeHallModal() {
  const modal = document.getElementById('hallModal');
  if (!modal) return;
  modal.classList.add('hidden');
  document.body.classList.remove('modal-open');
}

(function bindHallEvents() {
  syncHallNavTabVisibility();

  const hallTab = document.getElementById('hallNavTab');
  if (hallTab) {
    hallTab.addEventListener('click', (e) => {
      e.preventDefault();
      openHallModal();
    });
  }

  document.getElementById('closeHallModal')?.addEventListener('click', closeHallModal);
  document.getElementById('hallModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'hallModal') closeHallModal();
  });
  document.getElementById('hallChangeTableBtn')?.addEventListener('click', () => {
    state.hallSelectedTable = null;
    renderHallFreeTables();
  });
  document.getElementById('hallSubmitOrderBtn')?.addEventListener('click', submitHallOrder);
  document.getElementById('hallDoneBtn')?.addEventListener('click', closeHallModal);

  if (location.hash === '#hall') {
    const waitReady = setInterval(() => {
      if (state.products.length > 0) {
        clearInterval(waitReady);
        openHallModal();
      }
    }, 200);
    setTimeout(() => clearInterval(waitReady), 8000);
  }
})();

// ============================================================
// 12) PRODUCT MODAL (نافذة المنتج المنبثقة)
// ============================================================
const productModal = document.getElementById('productModal');
const pmCloseBtn   = document.getElementById('closeProductModal');
const pmLoading    = document.getElementById('pmLoading');
const pmError      = document.getElementById('pmError');
const pmContent    = document.getElementById('pmContent');

let pmCurrentProduct = null;

// فتح النافذة بمنتج معيّن
async function openProductModal(productId) {
  if (!productModal) return;
  productModal.classList.remove('hidden');
  pmContent.classList.add('hidden');
  pmError.classList.add('hidden');
  pmLoading.classList.remove('hidden');
  pmLoading.textContent = '⏳ جاري تحميل المنتج...';
  pmCurrentProduct = null;

  // تحديث الرابط (بدون إعادة تحميل)
  const newUrl = `${location.pathname}?id=${productId}`;
  history.pushState({ productId }, '', newUrl);

  try {
    const res = await fetch(`${API_BASE}/products?id=${productId}`);
    const data = await res.json();
    if (!data.ok || !data.product) throw new Error('غير موجود');
    pmCurrentProduct = data.product;
    renderProductModal(pmCurrentProduct);
  } catch (e) {
    pmLoading.classList.add('hidden');
    pmError.classList.remove('hidden');
  }
}

// إغلاق النافذة
function closeProductModal(pushHistory = true) {
  if (!productModal) return;
  productModal.classList.add('hidden');
  document.body.classList.remove('modal-open');

  if (pushHistory) {
    history.pushState({}, '', location.pathname);
  }

  pmCurrentProduct = null;
}

// رسم محتوى النافذة
function renderProductModal(p) {
  // تصفير السعر الإجمالي عند فتح منتج جديد
  const totalEl = document.getElementById('pmTotalPrice');
  if (totalEl) {
    totalEl.textContent = '';
    totalEl.style.display = 'none';
  }
  pmLoading.classList.add('hidden');
  pmError.classList.add('hidden');
  pmContent.classList.remove('hidden');

  // تنسيق محتوى النافذة بشكل متناسق وملموم
  if (pmContent) {
    pmContent.style.display = 'flex';
    pmContent.style.flexDirection = 'column';
    pmContent.style.gap = '6px';
    pmContent.style.textAlign = 'right';
  }

  const maxQty = Math.max(1, p.stock || 1);
  const outOfStock = (p.stock || 0) <= 0;

  const pmIdEl = document.getElementById('pmId');
  if (pmIdEl) pmIdEl.textContent = `#${p.id}`;
  document.getElementById('pmName').textContent = p.name;
  const pmDesc = document.getElementById('pmDesc');
  if (p.description && p.description.trim() !== '') { pmDesc.textContent = p.description; pmDesc.style.display = 'block'; } else { pmDesc.style.display = 'none'; }
  const pmBrandEl = document.getElementById('pmBrand');
  if (pmBrandEl) {
    if (state.restaurantModeEnabled || !p.brand) {
      pmBrandEl.textContent = '';
      pmBrandEl.style.display = 'none';
    } else {
      pmBrandEl.textContent = p.brand;
      pmBrandEl.style.display = '';
    }
  }
  document.getElementById('pmCategory').textContent = p.category || '';
  document.getElementById('pmPrice').textContent = formatCurrency(p.price);
  document.getElementById('pmStock').textContent = outOfStock ? 'نفد' : p.stock;

  const img = document.getElementById('pmImg');
  if (img) {
    img.onerror = () => {
      img.outerHTML = '<div class="product-placeholder">🛍️</div>';
    };
    img.src = `/api/image/products/${p.id}.webp`;
  }

// --- تكبير وتحريك الصورة يمين ويسار وفوق وتحت (كمبيوتر وموبايل) ---
  try {
    const imgWrap = document.querySelector('.pm-image-wrap');
    if (imgWrap && img) {
      const freshWrap = imgWrap.cloneNode(true);
      freshWrap.style.height = '52vh';
      freshWrap.style.minHeight = '220px';
      freshWrap.style.width = '100%';
      imgWrap.parentNode.replaceChild(freshWrap, imgWrap);
      const freshImg = freshWrap.querySelector('img');
      if (freshImg) {
        freshImg.style.width = '100%';
        freshImg.style.height = '100%';
        freshImg.style.maxHeight = '100%';
        freshImg.style.objectFit = 'contain';
        freshImg.onerror = () => {
          freshImg.outerHTML = '<div class="product-placeholder">🛍️</div>';
        };
        freshImg.src = `/api/image/products/${p.id}.webp`;
      }

      let scale = 1;
      let panX = 0;
      let panY = 0;
      let isDragging = false;
      let startX = 0;
      let startY = 0;
      let pinchStartDist = 0;
      let pinchStartScale = 1;

      const clampPan = () => {
        if (!freshImg || scale <= 1) {
          scale = 1;
          panX = 0;
          panY = 0;
          return;
        }
        const wrapRect = freshWrap.getBoundingClientRect();
        const baseW = freshImg.clientWidth || wrapRect.width;
        const baseH = freshImg.clientHeight || wrapRect.height;
        const maxX = Math.max(0, (baseW * scale - wrapRect.width) / 2);
        const maxY = Math.max(0, (baseH * scale - wrapRect.height) / 2);
        panX = Math.max(-maxX, Math.min(maxX, panX));
        panY = Math.max(-maxY, Math.min(maxY, panY));
      };

      const renderZoom = () => {
        if (!freshImg) return;
        clampPan();
        freshImg.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
        freshWrap.classList.toggle('is-zoomed', scale > 1);
      };

      const resetZoom = () => {
        scale = 1;
        panX = 0;
        panY = 0;
        isDragging = false;
        pinchStartDist = 0;
        freshWrap.classList.remove('is-dragging');
        renderZoom();
      };

      resetZoom();

      freshWrap.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (!freshImg) return;

        const prevScale = scale;
        const nextScale = e.deltaY < 0
          ? Math.min(3.5, +(prevScale + 0.25).toFixed(2))
          : Math.max(1, +(prevScale - 0.25).toFixed(2));

        if (nextScale === prevScale) return;
        if (nextScale <= 1) {
          resetZoom();
          return;
        }

        const wrapRect = freshWrap.getBoundingClientRect();
        const imgCenterX = wrapRect.left + wrapRect.width / 2 + panX;
        const imgCenterY = wrapRect.top + wrapRect.height / 2 + panY;
        const dx = e.clientX - imgCenterX;
        const dy = e.clientY - imgCenterY;
        const ratio = nextScale / prevScale;

        panX = panX - dx * (ratio - 1);
        panY = panY - dy * (ratio - 1);
        scale = nextScale;
        renderZoom();
      }, { passive: false });

      freshWrap.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || scale <= 1) return;
        e.preventDefault();
        isDragging = true;
        startX = e.clientX - panX;
        startY = e.clientY - panY;
        freshWrap.classList.add('is-dragging');
      });

      const onWindowMouseMove = (e) => {
        if (!isDragging || scale <= 1) return;
        panX = e.clientX - startX;
        panY = e.clientY - startY;
        renderZoom();
      };

      const onWindowMouseUp = () => {
        if (!isDragging) return;
        isDragging = false;
        freshWrap.classList.remove('is-dragging');
      };

      window.addEventListener('mousemove', onWindowMouseMove);
      window.addEventListener('mouseup', onWindowMouseUp);

      const getTouchDist = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

      freshWrap.addEventListener('touchstart', (e) => {
        if (e.touches.length === 2) {
          isDragging = false;
          freshWrap.classList.remove('is-dragging');
          pinchStartDist = getTouchDist(e.touches[0], e.touches[1]);
          pinchStartScale = scale;
        } else if (e.touches.length === 1 && scale > 1) {
          isDragging = true;
          startX = e.touches[0].clientX - panX;
          startY = e.touches[0].clientY - panY;
          freshWrap.classList.add('is-dragging');
        }
      }, { passive: false });

      freshWrap.addEventListener('touchmove', (e) => {
        if (e.touches.length === 2 && pinchStartDist > 0) {
          e.preventDefault();
          const dist = getTouchDist(e.touches[0], e.touches[1]);
          scale = Math.max(1, Math.min(3.5, +(pinchStartScale * (dist / pinchStartDist)).toFixed(2)));
          if (scale <= 1) {
            panX = 0;
            panY = 0;
          }
          renderZoom();
        } else if (e.touches.length === 1 && isDragging && scale > 1) {
          e.preventDefault();
          panX = e.touches[0].clientX - startX;
          panY = e.touches[0].clientY - startY;
          renderZoom();
        }
      }, { passive: false });

      const onTouchEnd = (e) => {
        if (e.touches.length < 2) pinchStartDist = 0;
        if (e.touches.length === 0) {
          isDragging = false;
          freshWrap.classList.remove('is-dragging');
        }
      };

      freshWrap.addEventListener('touchend', onTouchEnd);
      freshWrap.addEventListener('touchcancel', onTouchEnd);

      freshWrap.addEventListener('dblclick', () => {
        if (scale > 1) {
          resetZoom();
        } else {
          scale = 2;
          renderZoom();
        }
      });

      const closeBtn = document.getElementById('closeProductModal');
      if (closeBtn) {
        const originalClose = closeBtn.onclick;
        closeBtn.onclick = (e) => {
          resetZoom();
          window.removeEventListener('mousemove', onWindowMouseMove);
          window.removeEventListener('mouseup', onWindowMouseUp);
          if (originalClose) originalClose(e);
        };
      }
    }
  } catch (err) {
    console.log('خطأ في تكبير وتحريك الصورة:', err);
  }

  // شريط الكمية
  const slider = document.getElementById('pmQtySlider');
  const qtyVal = document.getElementById('pmQtyVal');
  const btnMinus = document.getElementById('pmBtnMinus');
  const btnPlus  = document.getElementById('pmBtnPlus');
  const addBtn   = document.getElementById('pmAddToCart');
  const shareBtn = document.getElementById('pmShareBtn');

  slider.max = maxQty;
  slider.value = 1;
  qtyVal.textContent = 1;
  slider.disabled = outOfStock;
  btnMinus.disabled = outOfStock;
  btnPlus.disabled = outOfStock;
  addBtn.disabled = outOfStock;
  addBtn.textContent = outOfStock ? 'نفد المخزون' : '🛒 أضف للسلة';

  const setQty = (v) => {
    v = Math.max(1, Math.min(maxQty, v));
    slider.value = v;
    qtyVal.textContent = v;
    
    // تحديث السعر الإجمالي
    const totalEl = document.getElementById('pmTotalPrice');
    if (totalEl) {
      if (v > 1) {
        const total = formatCurrency(v * Number(p.price));
        totalEl.textContent = ` ${total}`;
        totalEl.style.display = 'block';
      } else {
        totalEl.style.display = 'none';
      }
    }
  };
  slider.oninput = () => setQty(+slider.value);
  btnMinus.onclick = () => setQty(+slider.value - 1);
  btnPlus.onclick  = () => setQty(+slider.value + 1);

  // إضافة للسلة من النافذة
  addBtn.onclick = () => {
    // جلب المنتج الصحيح بناءً على الـ id الخاص بالبطاقة
    const currentProduct = state.products.find(prod => prod.id == p.id) || p;
    addToCart(currentProduct, +slider.value);
    setQty(1);
  };



  // حذف من السلة
  const trashBtn = document.getElementById('pmTrashBtn');
  if (trashBtn) {
    trashBtn.onclick = () => {
      const cart = loadCart().filter(i => i.id !== p.id);
      saveCart(cart);
      showToast('🗑️ تم حذف المنتج من السلة');
    };
  }
  // مشاركة (تفتح القائمة)
  shareBtn.onclick = () => {
    const arEl = document.querySelector('.brand-text .ar');
    const enEl = document.querySelector('.brand-text .en');
    const storeName = (arEl && arEl.textContent.trim()) || (enEl && enEl.textContent.trim()) || 'متجرنا';
    const url = `${location.origin}/share?id=${p.id}`;
    const text = `شاهد ${p.name} على ${storeName}`;
    
    // تجهيز روابط المنصات
    document.getElementById('shareWa').href = `https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}`;
    document.getElementById('shareFb').href = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
    document.getElementById('shareTg').href = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
    
    // زر النسخ
    document.getElementById('shareCopy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(url);
        showToast('📋 تم نسخ رابط المنتج');
        document.getElementById('shareModal').classList.add('hidden');
      } catch (e) {
        showToast('❌ فشل النسخ');
      }
    };
    
    // إغلاق القائمة عند الضغط على أي زر
    const closeMenu = () => document.getElementById('shareModal').classList.add('hidden');
    document.getElementById('shareWa').addEventListener('click', closeMenu);
    document.getElementById('shareFb').addEventListener('click', closeMenu);
    document.getElementById('shareTg').addEventListener('click', closeMenu);

    // إظهار القائمة
    document.getElementById('shareModal').classList.remove('hidden');
  };
}

// ربط أزرار الإغلاق
if (pmCloseBtn) pmCloseBtn.onclick = () => closeProductModal(true);
if (productModal) {
  productModal.addEventListener('click', (e) => {
    if (e.target === productModal) closeProductModal(true);
  });
}

// دعم زر الرجوع في المتصفح
window.addEventListener('popstate', () => {
  const params = new URLSearchParams(location.search);
  const id = params.get('id');
  if (id) openProductModal(id);
  else closeProductModal(false);
});

// فتح النافذة تلقائياً إذا كان هناك ?id= في الرابط
(function handleInitialUrl() {
  const params = new URLSearchParams(location.search);
  const id = params.get('id');
  if (id) {
    // ننتظر تحميل المنتجات الأساسية ثم نفتح النافذة
    const checkLoaded = setInterval(() => {
      if (state.products.length > 0) {
        clearInterval(checkLoaded);
        openProductModal(id);
      }
    }, 200);
    setTimeout(() => clearInterval(checkLoaded), 10000); // أقصى انتظار 10 ثوان
  }
})();

// ============================================================
// 13) ربط النقر على بطاقة المنتج بفتح النافذة
// ============================================================
document.addEventListener('click', (e) => {
  const card = e.target.closest('.product-card');
  if (!card) return;

  // تجاهل إذا كان النقر على زر (سلة، مشاركة، حذف، شريط السحب)
  if (e.target.closest('button') || e.target.closest('input')) return;

  const id = card.dataset.id;
  if (id) openProductModal(id);
});

// جعل الصورة والاسم مؤشرات للنقر
const style = document.createElement('style');
style.textContent = `
  .product-img-wrap, .product-name { cursor: pointer; }
  .product-img-wrap:hover { opacity: 0.95; }
`;
document.head.appendChild(style);

// ============================================================
// 14) SEARCH (البحث الفوري)
// ============================================================
const searchInput = document.getElementById('searchInput');
const clearSearchBtn = document.getElementById('clearSearchBtn');

if (searchInput) {
  let searchTimeout;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      const q = searchInput.value.trim().toLowerCase();
      
      // إظهار/إخفاء زر المسح
      if (clearSearchBtn) {
        clearSearchBtn.style.display = q ? 'flex' : 'none';
      }

      if (!q) {
        applyFilters(); // إعادة الفلاتر العادية
        return;
      }

      // بحث في الاسم أو الرقم
      state.filtered = state.products.filter(p => {
        // مراعاة فلتر الماركة والقسم الحالي
        if (!state.restaurantModeEnabled && state.selectedBrand && p.brand !== state.selectedBrand) return false;
        if (state.selectedCategory && p.category !== state.selectedCategory) return false;
        
        const nameMatch = (p.name || '').toLowerCase().includes(q);
        const descMatch = (p.description || '').toLowerCase().includes(q);
        const brandMatch = (p.brand || '').toLowerCase().includes(q);
        
        return nameMatch || descMatch || brandMatch;
      });

      renderProducts();
    }, 150); // تأخير بسيط لتحسين الأداء
  });

  // زر المسح
  if (clearSearchBtn) {
    clearSearchBtn.onclick = () => {
      searchInput.value = '';
      clearSearchBtn.style.display = 'none';
      applyFilters();
      searchInput.focus();
    };
  }
}
// ============================================================
// إغلاق نافذة المشاركة (نسخة آمنة)
// ============================================================
document.addEventListener('click', (e) => {
  const shareModal = document.getElementById('shareModal');

  // إذا كانت النافذة مخفية، لا داعي لفعل شيء
  if (!shareModal || shareModal.classList.contains('hidden')) return;

  // إذا تم النقر على زر الإغلاق
  if (e.target.closest('#closeShareModal')) {
    shareModal.classList.add('hidden');
  }

  // إذا تم النقر على الخلفية الداكنة (خارج الصندوق)
  if (e.target === shareModal) {
    shareModal.classList.add('hidden');
  }
});
// ============================================================
// ضمان عمل عجلة الماوس داخل النافذة المنبثقة
// ============================================================

// منع تمرير الصفحة الخلفية عند فتح النافذة
const originalOpenModalForScroll = window.openProductModal;
if (typeof originalOpenModalForScroll === 'function') {
  window.openProductModal = async function(productId) {
    document.body.classList.add('modal-open');
    await originalOpenModalForScroll(productId);
  };
}

// إزالة الكلاس عند الإغلاق
document.addEventListener('click', (e) => {
  const modal = document.getElementById('productModal');
  if (!modal || modal.classList.contains('hidden')) return;
  
  if (e.target.closest('#closeProductModal') || e.target === modal) {
    document.body.classList.remove('modal-open');
  }
});

// ضمان أن التمرير يعمل داخل النافذة
document.addEventListener('DOMContentLoaded', () => {
  const modalContent = document.querySelector('.product-modal-content');
  if (modalContent) {
    // تمرير العجلة يعمل داخل النافذة
    modalContent.addEventListener('wheel', (e) => {
      // إذا كانت النافذة مفتوحة، نسمح بالتمرير داخل النافذة
      const modal = document.getElementById('productModal');
      if (modal && !modal.classList.contains('hidden')) {
        // لا نمنع الحدث، بل نتركه يمر
      }
    }, { passive: true });
  }
});