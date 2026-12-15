const feedbackApiBase = window.API_BASE_URL || (typeof getApiBaseUrl === 'function' ? getApiBaseUrl() : '/api/v1');
let feedbackProducts = [];
let feedbackReviews = [];
let feedbackFilter = 'all';
let feedbackSort = 'newest';

const escapeReviewText = value => window.escapeHTML ? window.escapeHTML(value) : String(value ?? '');

function normalizeReview(review, product) {
    const productRef = review.product && typeof review.product === 'object'
        ? String(review.product._id || review.product.id || '')
        : String(review.product || '');
    const linkedProduct = product || feedbackProducts.find(item => String(item._id) === productRef);

    return {
        id: String(review._id || review.id || ''),
        name: String(review.user?.name || 'Muse customer'),
        avatar: review.user?.avatar || 'assets/avatar-placeholder.svg',
        product: String(linkedProduct?.name || 'Muse product'),
        rating: Math.max(1, Math.min(5, Number(review.rating) || 1)),
        date: review.createdAt || review.date || '',
        title: String(review.title || ''),
        text: String(review.comment || review.text || ''),
        verified: Boolean(review.isVerified ?? review.verified),
        helpful: Math.max(0, Number(review.helpfulCount ?? review.helpful) || 0),
        images: Array.isArray(review.images) ? review.images : []
    };
}

function renderReviewStars(rating) {
    const roundedRating = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
    return Array.from({ length: 5 }, (_, index) =>
        `<i class="${index < roundedRating ? 'fas' : 'far'} fa-star" aria-hidden="true"></i>`
    ).join('');
}

function updateReviewSummary() {
    const averageElement = document.getElementById('ratingAverage');
    const starsElement = document.getElementById('ratingStars');
    const textElement = document.getElementById('ratingText');
    const total = feedbackReviews.length;

    if (!total) {
        averageElement.textContent = '—';
        starsElement.innerHTML = '';
        starsElement.setAttribute('aria-label', 'No ratings yet');
        textElement.textContent = 'No customer reviews yet';
        return;
    }

    const average = feedbackReviews.reduce((sum, review) => sum + review.rating, 0) / total;
    averageElement.textContent = average.toFixed(1);
    starsElement.innerHTML = renderReviewStars(average);
    starsElement.setAttribute('aria-label', `${average.toFixed(1)} out of 5 stars`);
    textElement.textContent = `Based on ${total} ${total === 1 ? 'review' : 'reviews'}`;
}

function renderReviews() {
    const container = document.getElementById('reviewsContainer');
    let visibleReviews = [...feedbackReviews];

    if (feedbackFilter === 'verified') {
        visibleReviews = visibleReviews.filter(review => review.verified);
    } else if (feedbackFilter !== 'all') {
        visibleReviews = visibleReviews.filter(review => review.rating === Number(feedbackFilter));
    }

    visibleReviews.sort((first, second) => {
        if (feedbackSort === 'highest') return second.rating - first.rating;
        if (feedbackSort === 'lowest') return first.rating - second.rating;
        const firstDate = new Date(first.date || 0).getTime();
        const secondDate = new Date(second.date || 0).getTime();
        return feedbackSort === 'oldest' ? firstDate - secondDate : secondDate - firstDate;
    });

    if (!visibleReviews.length) {
        const message = feedbackReviews.length
            ? 'No reviews match this filter yet.'
            : 'There are no customer reviews yet. If you’ve ordered from Muse, you can be the first to share your experience.';
        container.innerHTML = `<div class="reviews-empty"><i class="far fa-comment-dots" aria-hidden="true"></i><p>${message}</p></div>`;
        return;
    }

    container.innerHTML = visibleReviews.map(review => {
        const imageSource = window.safeImageSource ? window.safeImageSource(review.avatar) : 'assets/avatar-placeholder.svg';
        const id = /^[a-f\d]{24}$/i.test(review.id) ? review.id : '';
        const formattedDate = review.date && Number.isFinite(new Date(review.date).getTime())
            ? new Date(review.date).toLocaleDateString('en-KE', { year: 'numeric', month: 'long', day: 'numeric' })
            : 'Recently';

        return `
            <article class="review-card">
                <div class="review-header">
                    <div class="reviewer-info">
                        <img src="${escapeReviewText(imageSource)}" alt="" class="reviewer-avatar" loading="lazy">
                        <div class="reviewer-details">
                            <h4>${escapeReviewText(review.name)} ${review.verified ? '<span class="verified-review"><i class="fas fa-check-circle" aria-hidden="true"></i> Verified purchase</span>' : ''}</h4>
                            <div class="review-date">${escapeReviewText(formattedDate)}</div>
                        </div>
                    </div>
                    <span class="review-product">${escapeReviewText(review.product)}</span>
                </div>
                <div class="review-rating" aria-label="${review.rating} out of 5 stars">${renderReviewStars(review.rating)}</div>
                ${review.title ? `<h3 class="review-title">${escapeReviewText(review.title)}</h3>` : ''}
                <p class="review-text">${escapeReviewText(review.text)}</p>
                ${review.images.length ? `<div class="review-images">${review.images.map(image => {
                    const safeSource = window.safeImageSource ? window.safeImageSource(image) : '';
                    return safeSource ? `<img src="${escapeReviewText(safeSource)}" alt="Customer review photo" class="review-image" loading="lazy">` : '';
                }).join('')}</div>` : ''}
                ${id ? `<div class="review-helpful"><button class="helpful-btn" type="button" data-review-action="helpful" data-review-id="${id}"><i class="fas fa-thumbs-up" aria-hidden="true"></i> Helpful (${review.helpful})</button></div>` : ''}
            </article>
        `;
    }).join('');
}

async function fetchJson(url, options) {
    const response = options
        ? await window.apiFetch(url, options)
        : await fetch(url, { credentials: 'same-origin' });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success === false) throw new Error(result.message || 'Unable to load this information.');
    return result;
}

async function loadReviewProducts() {
    const select = document.getElementById('reviewProduct');
    const result = await fetchJson(`${feedbackApiBase}/products?limit=50`);
    feedbackProducts = (Array.isArray(result.data) ? result.data : [])
        .filter(product => /^[a-f\d]{24}$/i.test(String(product._id || '')));

    select.innerHTML = feedbackProducts.length
        ? `<option value="">Choose a product…</option>${feedbackProducts.map(product => `<option value="${escapeReviewText(product._id)}">${escapeReviewText(product.name)}</option>`).join('')}`
        : '<option value="">Products are unavailable right now</option>';
    select.disabled = feedbackProducts.length === 0;
}

async function loadReviews() {
    const container = document.getElementById('reviewsContainer');
    try {
        if (!feedbackProducts.length) await loadReviewProducts();
        const reviewLists = await Promise.all(feedbackProducts.map(async product => {
            const result = await fetchJson(`${feedbackApiBase}/reviews/product/${encodeURIComponent(product._id)}?limit=50`);
            const reviews = Array.isArray(result.reviews) ? result.reviews : [];
            return reviews.map(review => normalizeReview(review, product));
        }));
        feedbackReviews = reviewLists.flat();
        updateReviewSummary();
        renderReviews();
    } catch (error) {
        console.error('Unable to load customer reviews:', error);
        updateReviewSummary();
        container.innerHTML = '<div class="reviews-empty"><p>Customer reviews are temporarily unavailable. Please try again shortly.</p></div>';
    }
}

async function openReviewModal() {
    if (!feedbackProducts.length) {
        showNotification('Products are temporarily unavailable. Please try again shortly.', 'error');
        return;
    }

    let signedIn = false;
    try {
        const result = await fetchJson(`${feedbackApiBase}/auth/me`);
        signedIn = Boolean(result.data?.id);
    } catch (error) {
        signedIn = false;
    }

    if (!signedIn) {
        showNotification('Please sign in before writing a review.', 'info');
        window.setTimeout(() => { window.location.href = 'login.html?redirect=feedback.html'; }, 900);
        return;
    }

    document.getElementById('reviewModal').classList.add('active');
    document.body.classList.add('modal-open');
}

function closeReviewModal() {
    document.getElementById('reviewModal').classList.remove('active');
    document.body.classList.remove('modal-open');
}

async function submitReview(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const rating = Number(document.getElementById('ratingValue').value);
    const submitButton = form.querySelector('button[type="submit"]');
    if (!rating) {
        showNotification('Choose a star rating before submitting.', 'error');
        return;
    }

    submitButton.disabled = true;
    try {
        const result = await fetchJson(`${feedbackApiBase}/reviews`, {
            method: 'POST',
            body: JSON.stringify({
                product: document.getElementById('reviewProduct').value,
                rating,
                title: document.getElementById('reviewTitle').value.trim(),
                comment: document.getElementById('reviewComment').value.trim()
            })
        });
        closeReviewModal();
        form.reset();
        document.getElementById('ratingValue').value = '';
        document.querySelectorAll('.rating-star').forEach(star => star.classList.remove('active'));
        showNotification(result.message || 'Your review has been submitted.', 'success');
        await loadReviews();
    } catch (error) {
        showNotification(error.message || 'Your review could not be submitted. Please try again.', 'error');
    } finally {
        submitButton.disabled = false;
    }
}

async function markReviewHelpful(reviewId, button) {
    try {
        const result = await fetchJson(`${feedbackApiBase}/reviews/${encodeURIComponent(reviewId)}/helpful`, {
            method: 'POST',
            body: JSON.stringify({})
        });
        showNotification(result.message || 'Thanks for sharing your feedback.', 'success');
        await loadReviews();
    } catch (error) {
        if (error.message.toLowerCase().includes('token') || error.message.toLowerCase().includes('access denied')) {
            showNotification('Please sign in to mark a review helpful.', 'info');
            window.setTimeout(() => { window.location.href = 'login.html?redirect=feedback.html'; }, 900);
        } else {
            showNotification(error.message || 'Unable to update this review.', 'error');
        }
        button.disabled = false;
    }
}

document.getElementById('openReviewButton').addEventListener('click', openReviewModal);
document.getElementById('closeReviewButton').addEventListener('click', closeReviewModal);
document.getElementById('reviewForm').addEventListener('submit', submitReview);
document.getElementById('reviewSort').addEventListener('change', event => {
    feedbackSort = event.currentTarget.value;
    renderReviews();
});
document.querySelectorAll('[data-review-filter]').forEach(button => {
    button.addEventListener('click', () => {
        feedbackFilter = button.dataset.reviewFilter;
        document.querySelectorAll('[data-review-filter]').forEach(filter => filter.classList.toggle('active', filter === button));
        renderReviews();
    });
});
document.querySelectorAll('.rating-star').forEach(star => {
    star.addEventListener('click', () => {
        const rating = Number(star.dataset.rating);
        document.getElementById('ratingValue').value = rating;
        document.querySelectorAll('.rating-star').forEach(option => option.classList.toggle('active', Number(option.dataset.rating) <= rating));
    });
});
document.getElementById('reviewsContainer').addEventListener('click', event => {
    const button = event.target.closest('[data-review-action="helpful"]');
    if (button && !button.disabled) {
        button.disabled = true;
        markReviewHelpful(button.dataset.reviewId, button);
    }
});
document.getElementById('reviewModal').addEventListener('click', event => {
    if (event.target.id === 'reviewModal') closeReviewModal();
});
document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeReviewModal();
});

loadReviews();
