// ===== Global Variables =====
let currentUser = null;
let cart = [];
const MAIN_API_BASE_URL = getApiBaseUrl();

function getCookieValue(name) {
    return document.cookie
        .split('; ')
        .find(row => row.startsWith(`${name}=`))
        ?.split('=')[1] || '';
}

function getCsrfToken() {
    return decodeURIComponent(getCookieValue('csrfToken') || '');
}

function isUnsafeMethod(method = 'GET') {
    return ['POST', 'PUT', 'PATCH', 'DELETE'].includes(String(method).toUpperCase());
}

function buildRequestHeaders(options = {}) {
    const headers = { ...(options.headers || {}) };
    const method = String(options.method || 'GET').toUpperCase();

    if (!(options.body instanceof FormData) && !headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
    }

    if (isUnsafeMethod(method)) {
        const csrfToken = getCsrfToken();
        if (csrfToken) {
            headers['X-CSRF-Token'] = csrfToken;
        }
    }

    return headers;
}

async function apiFetch(url, options = {}) {
    return fetch(url, {
        ...options,
        credentials: 'include',
        headers: buildRequestHeaders(options)
    });
}

async function fetchCurrentUser() {
    const response = await apiFetch(`${MAIN_API_BASE_URL}/auth/me`, { method: 'GET' });
    const result = await response.json().catch(() => ({}));

    if (!response.ok || result.success === false) {
        throw new Error(result.message || 'Session not available');
    }

    currentUser = result.data || null;
    return currentUser;
}

function getApiBaseUrl() {
    if (window.API_BASE_URL) {
        return window.API_BASE_URL;
    }

    if (window.location.protocol === 'file:' || (window.location.hostname === 'localhost' && window.location.port !== '5000')) {
        return 'http://localhost:5000/api/v1';
    }

    return '/api/v1';
}

// ===== Initialize =====
document.addEventListener('DOMContentLoaded', async () => {
    initializeNavigation();
    initializeCarousel();
    if (typeof loadCart === 'function') {
        loadCart();
    }
    loadFeaturedProducts();
    window.authStatusReady = checkAuthStatus();
});

function escapeHTML(value = '') {
    return String(value).replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

window.escapeHTML = escapeHTML;

function safeImageSource(value = '') {
    const source = String(value).trim();
    if (/^(assets\/|\/assets\/|\/uploads\/)/i.test(source)) return source;
    if (/^https:\/\//i.test(source)) return source;
    if (/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(source)) return source;
    return 'assets/avatar-placeholder.svg';
}

window.safeImageSource = safeImageSource;

// ===== Navigation =====
function initializeNavigation() {
    const hamburger = document.getElementById('hamburger');
    const navMenu = document.getElementById('navMenu');
    
    if (hamburger && navMenu) {
        const setMenuOpen = isOpen => {
            navMenu.classList.toggle('active', isOpen);
            hamburger.classList.toggle('active', isOpen);
            hamburger.setAttribute('aria-expanded', String(isOpen));
            hamburger.setAttribute('aria-label', isOpen ? 'Close menu' : 'Open menu');
            document.body.classList.toggle('nav-open', isOpen);
        };

        hamburger.addEventListener('click', () => {
            setMenuOpen(hamburger.getAttribute('aria-expanded') !== 'true');
        });
        
        document.querySelectorAll('.nav-link').forEach(link => {
            link.addEventListener('click', () => setMenuOpen(false));
        });

        document.addEventListener('keydown', event => {
            if (event.key === 'Escape') setMenuOpen(false);
        });
        document.addEventListener('click', event => {
            if (!navMenu.contains(event.target) && !hamburger.contains(event.target)) setMenuOpen(false);
        });
        window.addEventListener('resize', () => {
            if (window.innerWidth > 992) setMenuOpen(false);
        });
    }
    
    // Navbar scroll effect
    window.addEventListener('scroll', () => {
        const navbar = document.getElementById('navbar');
        if (!navbar) return;
        navbar.classList.toggle('scrolled', window.scrollY > 24);
    });
}

// ===== Hero Carousel =====
function initializeCarousel() {
    const slides = document.querySelectorAll('.carousel-slide');
    const dots = document.querySelectorAll('.dot');
    let currentSlide = 0;
    const hero = document.querySelector('.hero');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let carouselTimer = null;
    
    if (slides.length === 0) return;
    
    function showSlide(index) {
        currentSlide = (index + slides.length) % slides.length;
        slides.forEach((slide, i) => {
            const isActive = i === currentSlide;
            slide.classList.toggle('active', isActive);
            slide.setAttribute('aria-hidden', String(!isActive));
            if (dots[i]) {
                dots[i].classList.toggle('active', isActive);
                dots[i].setAttribute('aria-pressed', String(isActive));
            }
        });
    }

    function startCarousel() {
        if (reducedMotion || document.hidden || carouselTimer) return;
        carouselTimer = window.setInterval(() => showSlide(currentSlide + 1), 7000);
    }

    function stopCarousel() {
        window.clearInterval(carouselTimer);
        carouselTimer = null;
    }
    
    // Dot navigation
    dots.forEach((dot, index) => {
        dot.addEventListener('click', () => {
            stopCarousel();
            showSlide(index);
            startCarousel();
        });
    });

    if (hero) {
        hero.addEventListener('mouseenter', stopCarousel);
        hero.addEventListener('mouseleave', startCarousel);
        hero.addEventListener('focusin', stopCarousel);
        hero.addEventListener('focusout', startCarousel);
    }
    document.addEventListener('visibilitychange', () => document.hidden ? stopCarousel() : startCarousel());
    startCarousel();
}

// ===== Authentication Status =====
async function checkAuthStatus() {
    clearLegacyFallbackAuth();

    try {
        await fetchCurrentUser();
        updateAuthUI(true);
        if (typeof loadUserCart === 'function') {
            loadUserCart();
        }
        return true;
    } catch (error) {
        currentUser = null;
        updateAuthUI(false);
        return false;
    }
}

function isJwtToken(value) {
    return typeof value === 'string' && value.split('.').length === 3;
}

function isLegacyFallbackSession(token, user) {
    return !isJwtToken(token) && Boolean(user && typeof user.id === 'string' && user.id.startsWith('local-'));
}

function clearLegacyFallbackAuth() {
    localStorage.removeItem('token');
    localStorage.removeItem('authToken');
    localStorage.removeItem('user');
    localStorage.removeItem('remember');
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('authToken');
    sessionStorage.removeItem('user');
}

function updateAuthUI(isLoggedIn) {
    const authLink = document.getElementById('authLink');
    if (authLink) {
        if (isLoggedIn) {
            const isAdmin = currentUser?.role === 'admin';
            authLink.textContent = isAdmin ? 'Admin Dashboard' : 'Dashboard';
            authLink.href = isAdmin ? 'admin.html' : 'dashboard.html';
        } else {
            authLink.textContent = 'Login';
            authLink.href = 'login.html';
        }
    }
}

// ===== Featured Products =====
async function loadFeaturedProducts() {
    const container = document.getElementById('featuredProducts');
    if (!container) return;
    
    try {
        const fallbackProducts = typeof window.getCatalogProducts === 'function'
            ? window.getCatalogProducts().slice(0, 4)
            : [];

        let products = fallbackProducts;

        if (products.length === 0) {
            const response = await fetch(`${MAIN_API_BASE_URL}/products/featured?limit=4`);
            const result = await response.json().catch(() => null);
            products = response.ok && result?.success && Array.isArray(result.data)
                ? result.data.map(product => ({
                    id: product.id ?? product._id,
                    name: product.name,
                    category: product.category,
                    theme: product.theme || product.category,
                    price: product.price,
                    size: product.sizes?.[0]?.size || 'Standard',
                    image: product.image,
                    badge: product.isFeatured ? 'Featured' : null
                }))
                : [];
        }
        
        container.innerHTML = products.map(product => {
            const productId = String(product.id ?? '');
            const safeProductId = /^[A-Za-z0-9_-]{1,64}$/.test(productId) ? JSON.stringify(productId) : "''";
            const productDetailsUrl = `product-details.html?id=${encodeURIComponent(String(product.id))}`;
            const themeClass = window.getProductThemeClass ? window.getProductThemeClass(product) : '';
            return `
            <article class="product-card ${escapeHTML(themeClass)}" data-id="${escapeHTML(productId)}">
                <a class="product-image" href="${productDetailsUrl}" aria-label="View details for ${escapeHTML(product.name)}">
                    <img src="${escapeHTML(safeImageSource(product.image))}" alt="${escapeHTML(product.name)}" loading="lazy">
                    <div class="product-overlay">
                        ${product.badge ? `<span class="product-badge">${escapeHTML(product.badge)}</span>` : ''}
                        <div class="overlay-copy">
                            <strong>Tap to explore</strong>
                            <span>Click then add the right size to cart</span>
                        </div>
                    </div>
                </a>
                <div class="product-info">
                    <div class="product-category">${escapeHTML(product.category)}</div>
                    <h3 class="product-name">${escapeHTML(product.name)}</h3>
                    <p class="product-description-snippet">${escapeHTML(product.description || 'Premium skincare crafted for everyday use.')}</p>
                    <div class="product-price">${window.getProductPriceSummary ? window.getProductPriceSummary(product) : `Ksh ${product.price}/=`}</div>
                    <div class="product-actions">
                        <button class="btn-add-cart" onclick="showSizeOptions(${safeProductId})">
                            <i class="fas fa-cart-plus"></i> Add to Cart
                        </button>
                        <a href="product-details.html?id=${encodeURIComponent(String(product.id))}" class="btn-view">
                            <i class="fas fa-eye"></i>
                        </a>
                    </div>
                </div>
            </article>
        `;
        }).join('');
        
    } catch (error) {
        console.error('Error loading products:', error);
        container.innerHTML = '<p class="text-center">Featured products are temporarily unavailable.</p>';
    }
}

// ===== Utility Functions =====
function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.textContent = message;
    notification.style.cssText = `
        position: fixed;
        top: 100px;
        right: 20px;
        background: ${type === 'success' ? '#28a745' : type === 'error' ? '#dc3545' : '#17a2b8'};
        color: white;
        padding: 15px 25px;
        border-radius: 5px;
        box-shadow: 0 5px 20px rgba(0,0,0,0.2);
        z-index: 10000;
        animation: slideIn 0.3s ease;
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => notification.remove(), 300);
    }, 3000);
}

// Add CSS animations for notifications
const style = document.createElement('style');
style.textContent = `
    @keyframes slideIn {
        from { transform: translateX(400px); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
    }
    @keyframes slideOut {
        from { transform: translateX(0); opacity: 1; }
        to { transform: translateX(400px); opacity: 0; }
    }
`;
document.head.appendChild(style);

// ===== Smooth Scroll =====
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
        const href = this.getAttribute('href');
        if (href !== '#') {
            e.preventDefault();
            const target = document.querySelector(href);
            if (target) {
                target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }
    });
});

// ===== Export Functions =====
window.addToCart = function(productId) {
    // This will be implemented in cart.js
};

window.logout = function() {
    apiFetch(`${MAIN_API_BASE_URL}/auth/logout`, {
        method: 'POST'
    }).catch(() => {});
    currentUser = null;
    updateAuthUI(false);
    window.location.href = 'index.html';
};

window.apiFetch = apiFetch;
window.getCsrfToken = getCsrfToken;
window.getCurrentUser = () => currentUser;
window.isLoggedIn = () => Boolean(currentUser);
window.refreshAuthStatus = checkAuthStatus;
window.checkAuthStatus = checkAuthStatus;
