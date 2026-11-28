// ============================================================
// catalog-client.js — Клиентский JS для каталога (ES Module)
// Работает с уже отрендеренными в HTML карточками
// ============================================================

import {
    state,
    cleanupModalHandlers,
    setupModal,
    renderModalContent,
    openContactModal,
    setNavigateModal,
    handleShare,
} from './shared.js';

// Параметры пагинации
const ITEMS_PER_PAGE = 20;
let currentPage = 1;
let activeFilter = 'all';
let activeColor = 'all';
let activeSort = 'newest';
let allCards = [];
let filteredCards = [];
let products = [];

const COLOR_SORT_ORDER = [
    'черный', 'белый', 'красный', 'синий', 'зеленый', 
    'золотой', 'розовый', 'фиолетовый', 'бежевый', 'серый'
];

// Загрузка полных данных товаров для модалок
async function fetchProducts() {
    try {
        const response = await fetch('/data/products.json?v=' + Date.now());
        if (!response.ok) throw new Error('Ошибка загрузки данных');
        products = await response.json();
        window.__catalogProducts = products;

        // После загрузки проверяем, нужно ли открыть конкретный товар из URL
        const urlParams = new URLSearchParams(window.location.search);
        const productSlug = urlParams.get('product');
        if (productSlug) {
            const index = products.findIndex(p => p.slug === productSlug && !p.hidden);
            if (index !== -1) {
                // Небольшая задержка, чтобы DOM успел прогрузиться (если нужно)
                setTimeout(() => openCatalogModal(index), 100);
            }
        }
    } catch (e) {
        console.error('Ошибка загрузки products.json:', e);
        products = [];
    }
}

// Применить фильтр по категории и/или цвету
function applyFilter(category = activeFilter, color = activeColor, sort = activeSort) {
    activeFilter = category;
    activeColor = color;
    activeSort = sort;
    currentPage = 1;

    const grid = document.getElementById('catalogGrid');
    const emptyMsg = document.getElementById('catalogEmptyMsg');
    const counterEl = document.getElementById('colorFilterCounter');

    // Фильтруем карточки по категории И цвету
    filteredCards = allCards.filter(card => {
        const cardCat = card.dataset.category;
        const cardColors = (card.dataset.colors || '')
            .split(',')
            .map(c => c.trim().toLowerCase())
            .filter(Boolean);

        const matchesCategory = activeFilter === 'all' || cardCat === activeFilter;
        const matchesColor = activeColor === 'all' || cardColors.includes(activeColor.toLowerCase());

        return matchesCategory && matchesColor;
    });

    if (activeFilter === 'mens') {
        filteredCards.sort((a, b) => {
            const wA = Number(a.dataset.mensWeight || 50);
            const wB = Number(b.dataset.mensWeight || 50);
            return wA - wB;
        });
    } else if (activeSort === 'colors') {
        filteredCards.sort((a, b) => {
            const colorA = (a.dataset.colors || '').split(',')[0]?.trim().toLowerCase() || '';
            const colorB = (b.dataset.colors || '').split(',')[0]?.trim().toLowerCase() || '';
            const idxA = COLOR_SORT_ORDER.indexOf(colorA);
            const idxB = COLOR_SORT_ORDER.indexOf(colorB);
            const orderA = idxA === -1 ? 999 : idxA;
            const orderB = idxB === -1 ? 999 : idxB;
            if (orderA !== orderB) return orderA - orderB;

            const timeA = Number(a.dataset.updated || 0);
            const timeB = Number(b.dataset.updated || 0);
            if (timeB !== timeA) return timeB - timeA;
            return Number(b.dataset.id || 0) - Number(a.dataset.id || 0);
        });
    } else {
        // 'newest'
        filteredCards.sort((a, b) => {
            const timeA = Number(a.dataset.updated || 0);
            const timeB = Number(b.dataset.updated || 0);
            if (timeB !== timeA) return timeB - timeA;
            return Number(b.dataset.id || 0) - Number(a.dataset.id || 0);
        });
    }

    if (grid) {
        filteredCards.forEach(card => grid.appendChild(card));
    }

    allCards.forEach(card => {
        card.style.display = 'none';
    });

    // Показываем/скрываем заглушку если ничего не найдено
    if (emptyMsg) {
        emptyMsg.style.display = filteredCards.length === 0 ? 'block' : 'none';
    }

    // Обновляем счётчик товаров и текст активного цвета
    if (counterEl) {
        counterEl.textContent = `(${filteredCards.length})`;
    }

    const activeColorNameEl = document.getElementById('activeColorName');
    const resetColorBtn = document.getElementById('resetColorFilterBtn');

    if (activeColorNameEl) {
        if (activeColor === 'all') {
            activeColorNameEl.style.display = 'none';
        } else {
            const activeSwatch = document.querySelector(`.color-swatch-btn[data-color="${activeColor}"]`);
            activeColorNameEl.textContent = activeSwatch?.dataset.label || activeColor;
            activeColorNameEl.style.display = 'inline';
        }
    }

    if (resetColorBtn) {
        resetColorBtn.style.display = activeColor === 'all' ? 'none' : 'inline-flex';
    }

    showPage();
    updateLoadMoreButton();
}

// Показать текущую страницу
function showPage() {
    const end = currentPage * ITEMS_PER_PAGE;

    filteredCards.forEach((card, index) => {
        card.style.display = index < end ? '' : 'none';
    });
}

// Обновить кнопку "Показать ещё"
function updateLoadMoreButton() {
    const container = document.getElementById('loadMoreContainer');
    if (!container) return;

    const totalShown = currentPage * ITEMS_PER_PAGE;
    container.style.display = totalShown < filteredCards.length ? 'flex' : 'none';
}

// Загрузить ещё
function loadMore() {
    currentPage++;
    showPage();
    updateLoadMoreButton();
}

// Открытие модалки каталога
function openCatalogModal(index) {
    if (!products.length) return;
    
    const product = products[index];
    if (!product || product.hidden) return;

    state.previousActiveElement = document.activeElement;
    cleanupModalHandlers();

    state.currentProductIndex = index;
    state.currentImageIndex = 0;

    const modal = document.getElementById('productModal');
    if (!modal) return;

    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'modal-title');

    const currentFilteredIdx = filteredCards.findIndex(c => parseInt(c.dataset.index) === index);
    const prevDisabled = currentFilteredIdx <= 0;
    const nextDisabled = currentFilteredIdx === -1 || currentFilteredIdx === filteredCards.length - 1;

    const navHTML = `
        <button class="modal-nav-btn" id="prevBtn" ${prevDisabled ? 'disabled' : ''} aria-label="Предыдущий товар">
            ← Предыдущее
        </button>
        <button class="modal-nav-btn btn-contact js-open-contacts" id="contactBtn" aria-label="Связаться">Связаться</button>
        <button class="modal-nav-btn" id="nextBtn" ${nextDisabled ? 'disabled' : ''} aria-label="Следующий товар">
            Следующее →
        </button>
    `;

    renderModalContent(product, index, products, navHTML);

    // Добавляем запись в историю браузера, чтобы свайп «назад»
    // на мобильных закрывал модалку, а не уходил на предыдущую страницу
    if (!history.state || history.state.modal !== true) {
        history.pushState({ modal: true }, '');
    }

    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    modal.focus();
}

// Навигация в модалке каталога
function navigateCatalogModal(direction) {
    const currentCard = filteredCards.find(c => parseInt(c.dataset.index) === state.currentProductIndex);
    const currentFilteredIdx = filteredCards.indexOf(currentCard);
    const newFilteredIdx = currentFilteredIdx + direction;

    if (newFilteredIdx >= 0 && newFilteredIdx < filteredCards.length) {
        const newProductIndex = parseInt(filteredCards[newFilteredIdx].dataset.index);
        state.currentProductIndex = newProductIndex;
        openCatalogModal(newProductIndex);
    }
}

// Инициализация каталога
function initCatalog() {
    const grid = document.getElementById('catalogGrid');
    if (!grid) return;

    allCards = Array.from(grid.querySelectorAll('.catalog-card'));
    filteredCards = [...allCards];

    const urlParams = new URLSearchParams(window.location.search);
    const urlCategory = urlParams.get('category');

    // Переключатель сортировки (Сначала новые / По цветам)
    const sortBtns = document.querySelectorAll('.sort-btn');
    sortBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            sortBtns.forEach(b => {
                b.classList.remove('active');
                b.setAttribute('aria-checked', 'false');
            });
            btn.classList.add('active');
            btn.setAttribute('aria-checked', 'true');
            applyFilter(activeFilter, activeColor, btn.dataset.sort);
        });
    });

    const filterBtns = document.querySelectorAll('.filter-btn');
    filterBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            filterBtns.forEach(b => {
                b.classList.remove('active');
                b.setAttribute('aria-pressed', 'false');
            });
            btn.classList.add('active');
            btn.setAttribute('aria-pressed', 'true');
            applyFilter(btn.dataset.filter, activeColor);
        });
    });

    // Обработчик цветных кнопок-свотчей
    const colorSwatches = document.querySelectorAll('.color-swatch-btn');
    colorSwatches.forEach(swatch => {
        swatch.addEventListener('click', () => {
            colorSwatches.forEach(s => {
                s.classList.remove('active');
                s.setAttribute('aria-pressed', 'false');
            });
            swatch.classList.add('active');
            swatch.setAttribute('aria-pressed', 'true');
            applyFilter(activeFilter, swatch.dataset.color);
        });
    });

    // Кнопка сброса цвета в тулбаре
    const resetColorBtn = document.getElementById('resetColorFilterBtn');
    if (resetColorBtn) {
        resetColorBtn.addEventListener('click', () => {
            const allSwatch = document.querySelector('.color-swatch-btn[data-color="all"]');
            if (allSwatch) allSwatch.click();
            else applyFilter(activeFilter, 'all');
        });
    }

    // Кнопка сброса цвета в блоке пустого результата
    const resetEmptyBtn = document.getElementById('resetFiltersBtn');
    if (resetEmptyBtn) {
        resetEmptyBtn.addEventListener('click', () => {
            const allSwatch = document.querySelector('.color-swatch-btn[data-color="all"]');
            if (allSwatch) allSwatch.click();
            else applyFilter(activeFilter, 'all');
        });
    }

    const loadMoreBtn = document.getElementById('loadMoreBtn');
    if (loadMoreBtn) {
        loadMoreBtn.addEventListener('click', loadMore);
    }

    allCards.forEach(card => {
        card.style.cursor = 'pointer';
        card.addEventListener('click', (e) => {
            const isImageLink = e.target.closest('a.image-seo-link');
            const isTitleLink = e.target.closest('a.seo-link');
            const isShareBtn = e.target.closest('.btn-card-share');

            if (isShareBtn) {
                const slug = isShareBtn.dataset.slug;
                const title = isShareBtn.dataset.title;
                handleShare(title, slug, e);
                return;
            }
            
            if (isImageLink) {
                e.preventDefault(); // Show modal instead
            } else if (isTitleLink || e.target.closest('a[href^="/product/"]')) {
                return; // Let browser follow the SEO link
            }
            
            if (e.target.closest('.btn-text')) {
                e.preventDefault();
            }
            const index = parseInt(card.dataset.index);
            openCatalogModal(index);
        });
    });

    // Применяем фильтр сразу — данные категорий уже есть в data-category атрибутах HTML.
    // Это предотвращает layout shift при переходе по ссылке с ?category=...
    if (urlCategory) {
        const targetBtn = document.querySelector(`.filter-btn[data-filter="${urlCategory}"]`);
        if (targetBtn) {
            filterBtns.forEach(b => {
                b.classList.remove('active');
                b.setAttribute('aria-pressed', 'false');
            });
            targetBtn.classList.add('active');
            targetBtn.setAttribute('aria-pressed', 'true');
            applyFilter(urlCategory);
        } else {
            applyFilter('all');
        }
    } else {
        applyFilter('all');
    }

    // Загружаем данные товаров в фоне — нужны только для открытия модальных окон
    fetchProducts();

    setupModal();

    // Устанавливаем навигацию модалки для каталога
    setNavigateModal(navigateCatalogModal);
}

document.addEventListener('DOMContentLoaded', initCatalog);
