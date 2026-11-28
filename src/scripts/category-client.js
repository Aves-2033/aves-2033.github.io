// ============================================================
// category-client.js — Клиентский JS для страниц отдельной категории (ES Module)
// Обеспечивает работу модального окна без лишней логики фильтрации
// ============================================================

import {
    state,
    cleanupModalHandlers,
    setupModal,
    renderModalContent,
    setNavigateModal,
    handleShare,
} from './shared.js';

let products = [];
let allCards = [];
let filteredCards = [];
let activeColor = 'all';

async function fetchProducts() {
    try {
        const response = await fetch('/data/products.json?v=' + Date.now());
        if (!response.ok) throw new Error('Ошибка загрузки данных');
        products = await response.json();
        window.__catalogProducts = products;

        // Открываем конкретный товар, если он передан в URL (?product=slug)
        const urlParams = new URLSearchParams(window.location.search);
        const productSlug = urlParams.get('product');
        if (productSlug) {
            const index = products.findIndex(p => p.slug === productSlug && !p.hidden);
            if (index !== -1) {
                setTimeout(() => openCategoryModal(index), 100);
            }
        }
    } catch (e) {
        console.error('Ошибка загрузки products.json:', e);
        products = [];
    }
}

function applyCategoryColorFilter(color) {
    activeColor = color;
    const emptyMsg = document.getElementById('catalogEmptyMsg');
    const counterEl = document.getElementById('colorFilterCounter');

    filteredCards = allCards.filter(card => {
        if (activeColor === 'all') return true;
        const cardColors = (card.dataset.colors || '')
            .split(',')
            .map(c => c.trim().toLowerCase())
            .filter(Boolean);
        return cardColors.includes(activeColor.toLowerCase());
    });

    allCards.forEach(card => {
        const isVisible = filteredCards.includes(card);
        card.style.display = isVisible ? '' : 'none';
    });

    if (emptyMsg) {
        emptyMsg.style.display = filteredCards.length === 0 ? 'block' : 'none';
    }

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
}

function openCategoryModal(index) {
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

    // Find position of this card in the current filtered cards to calculate next/prev buttons
    const currentCard = filteredCards.find(c => parseInt(c.dataset.index) === index);
    const viewIndex = filteredCards.indexOf(currentCard);

    const prevDisabled = viewIndex <= 0;
    const nextDisabled = viewIndex === -1 || viewIndex === filteredCards.length - 1;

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

    if (!history.state || history.state.modal !== true) {
        history.pushState({ modal: true }, '');
    }

    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    modal.focus();
}

function navigateCategoryModal(direction) {
    const currentCard = filteredCards.find(c => parseInt(c.dataset.index) === state.currentProductIndex);
    const viewIndex = filteredCards.indexOf(currentCard);
    const newViewIndex = viewIndex + direction;

    if (newViewIndex >= 0 && newViewIndex < filteredCards.length) {
        const newGlobalIndex = parseInt(filteredCards[newViewIndex].dataset.index);
        state.currentProductIndex = newGlobalIndex;
        openCategoryModal(newGlobalIndex);
    }
}

export function initCategoryPage() {
    const grid = document.getElementById('catalogGrid');
    if (!grid) return;

    allCards = Array.from(grid.querySelectorAll('.catalog-card'));
    filteredCards = [...allCards];

    // Кнопки-свотчи цвета в категории
    const colorSwatches = document.querySelectorAll('.color-swatch-btn');
    colorSwatches.forEach(swatch => {
        swatch.addEventListener('click', () => {
            colorSwatches.forEach(s => {
                s.classList.remove('active');
                s.setAttribute('aria-pressed', 'false');
            });
            swatch.classList.add('active');
            swatch.setAttribute('aria-pressed', 'true');
            applyCategoryColorFilter(swatch.dataset.color);
        });
    });

    // Кнопка сброса цвета в тулбаре
    const resetColorBtn = document.getElementById('resetColorFilterBtn');
    if (resetColorBtn) {
        resetColorBtn.addEventListener('click', () => {
            const allSwatch = document.querySelector('.color-swatch-btn[data-color="all"]');
            if (allSwatch) allSwatch.click();
            else applyCategoryColorFilter('all');
        });
    }

    // Кнопка сброса цвета в заглушке
    const resetBtn = document.getElementById('resetFiltersBtn');
    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            const allSwatch = document.querySelector('.color-swatch-btn[data-color="all"]');
            if (allSwatch) allSwatch.click();
            else applyCategoryColorFilter('all');
        });
    }

    allCards.forEach(card => {
        card.style.cursor = 'pointer';
        card.addEventListener('click', (e) => {
            const isShareBtn = e.target.closest('.btn-card-share');
            if (isShareBtn) {
                const slug = isShareBtn.dataset.slug;
                const title = isShareBtn.dataset.title;
                handleShare(title, slug, e);
                return;
            }
            if (e.target.closest('a[href^="/product/"]')) {
                return; // Let browser follow the SEO link
            }
            if (e.target.closest('.btn-text')) {
                e.preventDefault();
            }
            const index = parseInt(card.dataset.index);
            openCategoryModal(index);
        });
    });

    fetchProducts();
    setupModal();
    setNavigateModal(navigateCategoryModal);
}
