const ADMIN_API_BASE_URL = getApiBaseUrl();
const escapeAdminText = value => window.escapeHTML ? window.escapeHTML(value) : String(value ?? '');
const safeAdminId = value => /^[a-f\d]{24}$/i.test(String(value || '')) ? String(value) : '';
const safeAdminHandlerArgument = value => escapeAdminText(JSON.stringify(String(value ?? '')));
const safeAdminStatus = value => ['pending', 'processing', 'completed', 'shipped', 'cancelled'].includes(String(value)) ? String(value) : 'pending';
let editingProductId = null;
let loadedProducts = [];
let activeEditButton = null;
let reviewsPage = 0;
let reviewsLoading = false;

document.addEventListener('DOMContentLoaded', () => {
    (async () => {
        if (typeof window.refreshAuthStatus === 'function') {
            await window.refreshAuthStatus();
        }

        const user = window.getCurrentUser?.();

        if (!user) {
            window.location.href = 'login.html';
            return;
        }

        if (user.role !== 'admin') {
            window.location.href = 'dashboard.html';
            return;
        }

        initializeSidebar();
        initializeProductForm();
        loadAdminData();
    })();
});

function getApiBaseUrl() {
    if (window.API_BASE_URL) {
        return window.API_BASE_URL;
    }

    if (window.location.protocol === 'file:' || (window.location.hostname === 'localhost' && window.location.port !== '5000')) {
        return 'http://localhost:5000/api/v1';
    }

    return '/api/v1';
}

async function fetchApi(path, options = {}) {
    const response = typeof window.apiFetch === 'function'
        ? await window.apiFetch(`${ADMIN_API_BASE_URL}${path}`, options)
        : await fetch(`${ADMIN_API_BASE_URL}${path}`, {
            ...options,
            credentials: 'include',
            headers: {
                ...(options.headers || {}),
                ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' })
            }
        });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || data.success === false) {
        throw new Error(data.message || 'Request failed');
    }

    return data;
}

function initializeSidebar() {
    const links = document.querySelectorAll('.sidebar-link');
    const sections = document.querySelectorAll('.dashboard-section');
    const toggle = document.getElementById('sidebarToggle');
    const sidebar = document.getElementById('dashboardSidebar');
    const overlay = document.getElementById('sidebarOverlay');
    const pageTitle = document.getElementById('pageTitle');
    const addProductBtn = document.getElementById('addProductBtn');

    function showSection(sectionId) {
        const link = Array.from(links).find(item => item.dataset.section === sectionId) || links[0];
        if (!link) return;

        sectionId = link.dataset.section;
        links.forEach(item => {
            item.classList.toggle('active', item === link);
            if (item === link) item.setAttribute('aria-current', 'page');
            else item.removeAttribute('aria-current');
        });
        sections.forEach(section => section.classList.toggle('active', section.id === sectionId));
        if (pageTitle) pageTitle.textContent = sectionId === 'admin-overview' ? 'Admin Overview' : link.textContent.trim();
        if (addProductBtn) addProductBtn.style.display = sectionId === 'admin-products' ? 'block' : 'none';
        if (sidebar) sidebar.classList.remove('active');
        if (overlay) overlay.classList.remove('active');
        if (sectionId === 'admin-reviews' && !reviewsPage && !reviewsLoading) loadReviews();
    }

    links.forEach(link => {
        link.addEventListener('click', event => {
            event.preventDefault();
            const sectionId = link.dataset.section;
            if (window.location.hash !== `#${sectionId}`) window.location.hash = sectionId;
            showSection(sectionId);
        });
    });

    const syncSection = () => showSection(window.location.hash.slice(1));
    window.addEventListener('hashchange', syncSection);
    syncSection();

    if (addProductBtn) addProductBtn.addEventListener('click', openProductModal);
    document.getElementById('loadMoreReviews')?.addEventListener('click', () => loadReviews(reviewsPage + 1));
    document.getElementById('adminReviewsTable')?.addEventListener('click', event => {
        const button = event.target.closest('[data-delete-review]');
        if (button) deleteReview(button.dataset.deleteReview, button);
    });

    if (toggle && sidebar && overlay) {
        toggle.addEventListener('click', () => {
            sidebar.classList.toggle('active');
            overlay.classList.toggle('active');
        });

        overlay.addEventListener('click', () => {
            sidebar.classList.remove('active');
            overlay.classList.remove('active');
        });
    }
}

function initializeProductForm() {
    const form = document.getElementById('addProductForm');
    if (!form) return;

    form.addEventListener('submit', handleAddProduct);
}

async function handleAddProduct(e) {
    e.preventDefault();

    const submitButton = e.target.querySelector('button[type="submit"]');
    const name = document.getElementById('productName')?.value.trim();
    const category = document.getElementById('productCategory')?.value;
    const description = document.getElementById('productDescription')?.value.trim();
    const price = document.getElementById('productPrice')?.value;
    const stock = document.getElementById('productStock')?.value;
    const imageFile = document.getElementById('productImage')?.files?.[0];
    const isFeatured = document.getElementById('productFeatured')?.checked || false;

    if (!name || !category || !description || !price || !stock) {
        showNotification('Please complete all required product fields.', 'error');
        return;
    }

    if (editingProductId) {
        const confirmUpdate = window.confirm('Save changes to this product?');
        if (!confirmUpdate) {
            return;
        }
    }

    try {
        submitButton.disabled = true;
        submitButton.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';

        if (editingProductId && activeEditButton) {
            setRowActionLoading(activeEditButton, true, '<i class="fas fa-spinner fa-spin"></i>');
        }

        const formData = new FormData();
        formData.append('name', name);
        formData.append('category', category);
        formData.append('description', description);
        formData.append('price', price);
        formData.append('stock', stock);
        formData.append('isFeatured', String(isFeatured));

        if (imageFile) {
            formData.append('image', imageFile);
        }

        await fetchApi(editingProductId ? `/products/${editingProductId}` : '/products', {
            method: editingProductId ? 'PUT' : 'POST',
            body: formData
        });

        showNotification(editingProductId ? 'Product updated in the database.' : 'Product saved to the database.', 'success');
        e.target.reset();
        closeProductModal();
        await loadAdminData();
    } catch (error) {
        showNotification(error.message || 'Failed to save product.', 'error');
    } finally {
        submitButton.disabled = false;
        submitButton.innerHTML = editingProductId ? '<i class="fas fa-save"></i> Update Product' : '<i class="fas fa-plus"></i> Save Product';

        if (activeEditButton) {
            setRowActionLoading(activeEditButton, false);
            activeEditButton = null;
        }
    }
}

async function loadAdminData() {
    const productsTable = document.getElementById('adminProductsTable');
    const ordersTable = document.getElementById('adminAllOrders');
    const recentOrdersTable = document.getElementById('adminRecentOrders');
    const customersTable = document.getElementById('adminCustomersTable');

    const results = await Promise.allSettled([
        fetchApi('/products/stats'),
        fetchApi('/orders/stats'),
        fetchApi('/products?limit=50'),
        fetchApi('/orders?limit=100'),
        fetchApi('/users?limit=100')
    ]);
    const [productStats, orderStats, products, orders, users] = results.map(result =>
        result.status === 'fulfilled' ? result.value : null);
    const failed = results.filter(result => result.status === 'rejected');
    if (failed.length) showNotification('Some dashboard data could not be loaded.', 'error');

    document.getElementById('adminTotalSales').textContent = orderStats ? `Ksh ${Number(orderStats.data?.totalRevenue || 0).toLocaleString()}` : '—';
    document.getElementById('adminTotalOrders').textContent = orderStats ? String(orderStats.data?.totalOrders || 0) : '—';
    document.getElementById('adminTotalProducts').textContent = productStats ? String(productStats.data?.totalProducts || 0) : '—';

    const customerUsers = Array.isArray(users?.data) ? users.data.filter(item => item.role !== 'admin') : [];
    document.getElementById('adminNewCustomers').textContent = users ? String(customerUsers.length) : '—';
    loadedProducts = Array.isArray(products?.data) ? products.data : [];
    const orderList = Array.isArray(orders?.data) ? orders.data : [];
    renderProducts(productsTable, loadedProducts);
    renderOrders(ordersTable, recentOrdersTable, orderList);
    renderCustomers(customersTable, customerUsers, orderList);

    for (const [available, table, columns] of [
        [products, productsTable, 6], [orders, ordersTable, 6],
        [orders, recentOrdersTable, 5], [users, customersTable, 6]
    ]) {
        if (!available && table) table.innerHTML = `<tr><td colspan="${columns}">Could not load this data. Refresh to retry.</td></tr>`;
    }
}

function renderProducts(container, products) {
    if (!container) return;

    if (!products.length) {
        container.innerHTML = '<tr><td colspan="6">No products found.</td></tr>';
        return;
    }

    container.innerHTML = products.map(product => {
        const productId = safeAdminId(product._id || product.id);
        const image = escapeAdminText(resolveProductImage(product.image));
        const fallback = escapeAdminText(getFallbackProductImage());
        const name = product.name || 'Product';
        return `
        <tr>
            <td><img src="${image}" class="product-img-thumb" alt="${escapeAdminText(name)}" onerror="this.onerror=null;this.src='${fallback}';"></td>
            <td>${escapeAdminText(product.name || '')}</td>
            <td>${escapeAdminText(product.category || '')}</td>
            <td>Ksh ${Number(product.price || 0).toLocaleString()}</td>
            <td>${Number(product.stock) || 0}</td>
            <td>
                <button class="action-btn btn-edit" onclick="openEditProductModal('${productId}', this)" data-original-icon="<i class='fas fa-edit'></i>" ${productId ? '' : 'disabled'} aria-label="Edit ${escapeAdminText(name)}"><i class="fas fa-edit"></i></button>
                <button class="action-btn btn-delete" onclick="deleteProduct('${productId}', this)" data-original-icon="<i class='fas fa-trash'></i>" ${productId ? '' : 'disabled'} aria-label="Delete ${escapeAdminText(name)}"><i class="fas fa-trash"></i></button>
            </td>
        </tr>
    `;
    }).join('');
}

function renderOrders(allOrdersContainer, recentOrdersContainer, orders) {
    if (allOrdersContainer) {
        if (!orders.length) {
            allOrdersContainer.innerHTML = '<tr><td colspan="6">No orders found.</td></tr>';
        } else {
            allOrdersContainer.innerHTML = orders.map(order => {
                const orderId = safeAdminId(order._id);
                const status = safeAdminStatus(order.status);
                return `
                <tr>
                    <td>${escapeAdminText(order.orderNumber || order.id || '')}</td>
                    <td>${escapeAdminText(order.user?.name || order.customer || 'Guest')}</td>
                    <td>${order.items?.length || 0}</td>
                    <td>Ksh ${Number(order.total || 0).toLocaleString()}</td>
                    <td><span class="status-badge status-${status}">${status}</span></td>
                    <td>
                        <select onchange="updateOrderStatus(this, '${orderId}')" data-status="${status}" style="padding: 5px;" ${orderId ? '' : 'disabled'} aria-label="Update order status">
                            <option value="pending" ${status === 'pending' ? 'selected' : ''}>Pending</option>
                            <option value="processing" ${status === 'processing' ? 'selected' : ''}>Processing</option>
                            <option value="shipped" ${status === 'shipped' ? 'selected' : ''}>Shipped</option>
                            <option value="completed" ${status === 'completed' ? 'selected' : ''}>Completed</option>
                            <option value="cancelled" ${status === 'cancelled' ? 'selected' : ''}>Cancelled</option>
                        </select>
                    </td>
                </tr>
            `;
            }).join('');
        }
    }

    if (recentOrdersContainer) {
        if (!orders.length) {
            recentOrdersContainer.innerHTML = '<tr><td colspan="5">No recent orders.</td></tr>';
        } else {
            recentOrdersContainer.innerHTML = orders.slice(0, 3).map(order => {
                const status = safeAdminStatus(order.status);
                return `
                <tr>
                    <td>${escapeAdminText(order.orderNumber || order.id || '')}</td>
                    <td>${escapeAdminText(order.user?.name || order.customer || 'Guest')}</td>
                    <td>Ksh ${Number(order.total || 0).toLocaleString()}</td>
                    <td><span class="status-badge status-${status}">${status}</span></td>
                    <td>${new Date(order.createdAt || Date.now()).toISOString().slice(0, 10)}</td>
                </tr>
            `;
            }).join('');
        }
    }
}

function renderCustomers(container, users, orders) {
    if (!container) return;

    if (!users.length) {
        container.innerHTML = '<tr><td colspan="5">No customers found.</td></tr>';
        return;
    }

    const orderCounts = orders.reduce((counts, order) => {
        const userId = order.user?._id || order.user;
        if (userId) {
            counts[userId] = (counts[userId] || 0) + 1;
        }
        return counts;
    }, {});

    container.innerHTML = users.map(user => {
        const userId = safeAdminId(user._id);
        const safeNameArgument = safeAdminHandlerArgument(user.name || 'this customer');
        return `
        <tr>
            <td>${escapeAdminText(user.name || '')}</td>
            <td>${escapeAdminText(user.email || '')}</td>
            <td>${escapeAdminText(user.phone || '')}</td>
            <td>${orderCounts[user._id] || 0}</td>
            <td>${new Date(user.createdAt || Date.now()).toISOString().slice(0, 10)}</td>
            <td>
                <button class="action-btn btn-delete" onclick="deleteCustomer('${userId}', ${safeNameArgument}, this)" data-original-icon="<i class='fas fa-user-times'></i>" ${userId ? '' : 'disabled'} aria-label="Delete ${escapeAdminText(user.name || 'customer')}"><i class="fas fa-user-times"></i></button>
            </td>
        </tr>
    `;
    }).join('');
}

async function loadReviews(page = 1) {
    const container = document.getElementById('adminReviewsTable');
    const moreButton = document.getElementById('loadMoreReviews');
    if (!container || reviewsLoading) return;

    reviewsLoading = true;
    if (page === 1) container.innerHTML = '<tr><td colspan="5">Loading reviews...</td></tr>';
    if (moreButton) moreButton.disabled = true;
    try {
        const result = await fetchApi(`/reviews?page=${page}`);
        const reviews = Array.isArray(result.data) ? result.data : [];
        if (page === 1) container.innerHTML = '';
        if (!reviews.length && page === 1) container.innerHTML = '<tr><td colspan="5">No reviews found.</td></tr>';
        container.insertAdjacentHTML('beforeend', reviews.map(review => {
            const id = safeAdminId(review._id);
            return `<tr>
                <td>${escapeAdminText(review.product?.name || 'Product unavailable')}</td>
                <td>${escapeAdminText(review.user?.name || 'Customer unavailable')}</td>
                <td>${Number(review.rating) || 0} / 5</td>
                <td>${escapeAdminText(review.comment || '')}</td>
                <td><button class="action-btn btn-delete" type="button" data-delete-review="${id}" ${id ? '' : 'disabled'} aria-label="Delete review"><i class="fas fa-trash"></i></button></td>
            </tr>`;
        }).join(''));
        reviewsPage = page;
        if (moreButton) moreButton.hidden = page >= (result.pagination?.pages || 0);
    } catch (error) {
        if (page === 1) container.innerHTML = '<tr><td colspan="5">Could not load reviews. Open Reviews again to retry.</td></tr>';
        showNotification(error.message || 'Could not load reviews.', 'error');
    } finally {
        reviewsLoading = false;
        if (moreButton) moreButton.disabled = false;
    }
}

async function deleteReview(id, button) {
    if (!id || !window.confirm('Delete this review?')) return;
    button.disabled = true;
    try {
        await fetchApi(`/reviews/${id}/admin`, { method: 'DELETE' });
        showNotification('Review deleted successfully.', 'success');
        reviewsPage = 0;
        await loadReviews();
    } catch (error) {
        showNotification(error.message || 'Could not delete review.', 'error');
        button.disabled = false;
    }
}

function openProductModal() {
    editingProductId = null;
    resetProductForm();

    const title = document.getElementById('productModalTitle');
    const submitButton = document.querySelector('#addProductForm button[type="submit"]');
    if (title) title.textContent = 'Add New Product';
    if (submitButton) submitButton.innerHTML = '<i class="fas fa-plus"></i> Save Product';

    const modal = document.getElementById('productModal');
    if (modal) modal.style.display = 'flex';
}

function closeProductModal() {
    const modal = document.getElementById('productModal');
    if (modal) modal.style.display = 'none';

    editingProductId = null;
    activeEditButton = null;
    resetProductForm();
}

function resetProductForm() {
    const form = document.getElementById('addProductForm');
    if (form) form.reset();

    const featured = document.getElementById('productFeatured');
    if (featured) featured.checked = false;
}

function openEditProductModal(productId, triggerButton = null) {
    const product = loadedProducts.find(item => String(item._id || item.id) === String(productId));
    if (!product) {
        showNotification('Product details not found.', 'error');
        return;
    }

    editingProductId = productId;
    activeEditButton = triggerButton;

    const title = document.getElementById('productModalTitle');
    const submitButton = document.querySelector('#addProductForm button[type="submit"]');
    if (title) title.textContent = 'Edit Product';
    if (submitButton) submitButton.innerHTML = '<i class="fas fa-save"></i> Update Product';

    document.getElementById('productName').value = product.name || '';
    document.getElementById('productCategory').value = product.category || 'lotions';
    document.getElementById('productDescription').value = product.description || '';
    document.getElementById('productPrice').value = Number(product.price || 0);
    document.getElementById('productStock').value = Number(product.stock ?? 0);
    document.getElementById('productFeatured').checked = Boolean(product.isFeatured);

    const modal = document.getElementById('productModal');
    if (modal) modal.style.display = 'flex';
}

async function deleteProduct(productId, triggerButton = null) {
    if (!productId) return;

    const confirmed = window.confirm('Delete this product? It will be removed from active catalog.');
    if (!confirmed) return;

    try {
        if (triggerButton) {
            setRowActionLoading(triggerButton, true, '<i class="fas fa-spinner fa-spin"></i>');
        }

        await fetchApi(`/products/${productId}`, {
            method: 'DELETE'
        });

        showNotification('Product deleted successfully.', 'success');
        await loadAdminData();
    } catch (error) {
        showNotification(error.message || 'Failed to delete product.', 'error');
    } finally {
        if (triggerButton) {
            setRowActionLoading(triggerButton, false);
        }
    }
}

async function deleteCustomer(userId, userName = 'this customer', triggerButton = null) {
    if (!userId) return;

    const confirmed = window.confirm(`Delete ${userName}? This action cannot be undone.`);
    if (!confirmed) return;

    try {
        if (triggerButton) {
            setRowActionLoading(triggerButton, true, '<i class="fas fa-spinner fa-spin"></i>');
        }

        await fetchApi(`/users/${userId}`, {
            method: 'DELETE'
        });

        showNotification('Customer deleted successfully.', 'success');
        await loadAdminData();
    } catch (error) {
        showNotification(error.message || 'Failed to delete customer.', 'error');
    } finally {
        if (triggerButton) {
            setRowActionLoading(triggerButton, false);
        }
    }
}

function setRowActionLoading(button, isLoading, loadingContent = '<i class="fas fa-spinner fa-spin"></i>') {
    if (!button) return;

    const row = button.closest('tr');
    if (!row) return;

    const actionButtons = row.querySelectorAll('.action-btn');
    actionButtons.forEach(actionButton => {
        if (isLoading) {
            actionButton.disabled = true;
            actionButton.style.opacity = '0.65';
            if (!actionButton.dataset.originalIcon) {
                actionButton.dataset.originalIcon = actionButton.innerHTML;
            }
        } else {
            actionButton.disabled = false;
            actionButton.style.opacity = '1';
            if (actionButton.dataset.originalIcon) {
                actionButton.innerHTML = actionButton.dataset.originalIcon;
            }
        }
    });

    if (isLoading) {
        button.innerHTML = loadingContent;
    }
}

function resolveProductImage(imageValue) {
    const fallback = getFallbackProductImage();
    if (!imageValue || typeof imageValue !== 'string') {
        return fallback;
    }

    const trimmed = imageValue.trim();
    if (!trimmed) {
        return fallback;
    }

    let candidate = trimmed;
    if (/^\/?uploads\//i.test(trimmed)) {
        candidate = `/assets/${trimmed.split('/').pop()}`;
    } else if (/^assets\//i.test(trimmed)) {
        candidate = `/${trimmed}`;
    } else if (!/^(?:https:\/\/|data:image\/)/i.test(trimmed) && !trimmed.startsWith('/')) {
        candidate = `/assets/${trimmed.split('/').pop()}`;
    }

    return window.safeImageSource ? window.safeImageSource(candidate) : fallback;
}

function getFallbackProductImage() {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80"><rect width="80" height="80" fill="#f2ece3"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#6b5b4a" font-family="Arial" font-size="11">No Image</text></svg>';
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

window.onclick = function(event) {
    const modal = document.getElementById('productModal');
    if (event.target === modal) {
        closeProductModal();
    }
};

async function updateOrderStatus(select, orderId) {
    if (!orderId) return;
    const previousStatus = select.dataset.status;
    const status = safeAdminStatus(select.value);
    select.disabled = true;
    try {
        await fetchApi(`/orders/${orderId}/status`, {
            method: 'PUT',
            body: JSON.stringify({ status })
        });
        select.dataset.status = status;
        showNotification('Order status updated successfully.', 'success');
        await loadAdminData();
    } catch (error) {
        select.value = previousStatus;
        showNotification(error.message || 'Could not update order status.', 'error');
    } finally {
        select.disabled = false;
    }
}

function logout() {
    localStorage.removeItem('user');
    sessionStorage.removeItem('user');
    if (typeof window.apiFetch === 'function') {
        window.apiFetch(`${ADMIN_API_BASE_URL}/auth/logout`, { method: 'POST' }).catch(() => {});
    }
    window.location.href = 'index.html';
}

window.openEditProductModal = openEditProductModal;
window.deleteProduct = deleteProduct;
window.deleteCustomer = deleteCustomer;
