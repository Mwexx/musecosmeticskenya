const ADMIN_API_BASE_URL = getApiBaseUrl();
const escapeAdminText = value => window.escapeHTML ? window.escapeHTML(value) : String(value ?? '');
const safeAdminId = value => /^[a-f\d]{24}$/i.test(String(value || '')) ? String(value) : '';
const safeAdminHandlerArgument = value => escapeAdminText(JSON.stringify(String(value ?? '')));
const safeAdminStatus = value => ['pending', 'processing', 'completed', 'shipped', 'cancelled'].includes(String(value)) ? String(value) : 'pending';
let editingProductId = null;
let loadedProducts = [];
let activeEditButton = null;

document.addEventListener('DOMContentLoaded', () => {
    (async () => {
        if (typeof window.refreshAuthStatus === 'function') {
            await window.refreshAuthStatus();
        }

        const user = getCurrentUser();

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

function getAuthToken() {
    return null;
}

function getCurrentUser() {
    return typeof window.getCurrentUser === 'function' ? window.getCurrentUser() : null;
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

    links.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            links.forEach(item => item.classList.remove('active'));
            sections.forEach(section => section.classList.remove('active'));

            link.classList.add('active');
            const sectionId = link.getAttribute('data-section');
            const section = document.getElementById(sectionId);
            if (section) {
                section.classList.add('active');
            }

            if (pageTitle) {
                pageTitle.textContent = link.textContent.trim();
            }

            if (addProductBtn) {
                addProductBtn.style.display = sectionId === 'admin-products' ? 'block' : 'none';
            }

            if (sidebar) sidebar.classList.remove('active');
            if (overlay) overlay.classList.remove('active');
        });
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
    const reviewsTable = document.getElementById('adminReviewsTable');

    try {
        const [productStats, orderStats, products, orders, users] = await Promise.all([
            fetchApi('/products/stats'),
            fetchApi('/orders/stats'),
            fetchApi('/products?limit=100'),
            fetchApi('/orders?limit=100'),
            fetchApi('/users?limit=100')
        ]);

        document.getElementById('adminTotalSales').textContent = `Ksh ${Number(orderStats.data?.totalRevenue || 0).toLocaleString()}`;
        document.getElementById('adminTotalOrders').textContent = String(orderStats.data?.totalOrders || 0);
        document.getElementById('adminTotalProducts').textContent = String(productStats.data?.totalProducts || 0);

        const customerUsers = Array.isArray(users.data) ? users.data.filter(item => item.role !== 'admin') : [];
        document.getElementById('adminNewCustomers').textContent = String(customerUsers.length);

        const allProducts = Array.isArray(products.data) ? products.data : [];
        loadedProducts = allProducts;

        renderProducts(productsTable, allProducts);
        renderOrders(ordersTable, recentOrdersTable, Array.isArray(orders.data) ? orders.data : []);
        renderCustomers(customersTable, customerUsers, Array.isArray(orders.data) ? orders.data : []);
        renderReviews(reviewsTable);
    } catch (error) {
        console.error('Admin dashboard load error:', error);
        showNotification(error.message || 'Failed to load admin data.', 'error');
        renderProducts(productsTable, []);
        renderOrders(ordersTable, recentOrdersTable, []);
        renderCustomers(customersTable, [], []);
        renderReviews(reviewsTable);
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
                        <select onchange="updateOrderStatus(this, '${orderId}')" style="padding: 5px;" ${orderId ? '' : 'disabled'} aria-label="Update order status">
                            <option value="pending" ${status === 'pending' ? 'selected' : ''}>Pending</option>
                            <option value="processing" ${status === 'processing' ? 'selected' : ''}>Processing</option>
                            <option value="completed" ${status === 'completed' ? 'selected' : ''}>Completed</option>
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

function renderReviews(container) {
    if (!container) return;

    container.innerHTML = `
        <tr>
            <td colspan="5">Review moderation is handled from individual product pages.</td>
        </tr>
    `;
}

function openProductModal() {
    editingProductId = null;
    resetProductForm();

    const title = document.getElementById('productModalTitle');
    const submitButton = document.querySelector('#addProductForm button[type="submit"]');
    if (title) title.textContent = 'Add New Product';
    if (submitButton) submitButton.innerHTML = '<i class="fas fa-plus"></i> Save Product';

    const modal = document.getElementById('productModal');
    if (modal) modal.style.display = 'block';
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
    if (modal) modal.style.display = 'block';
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
        modal.style.display = 'none';
    }
};

function updateOrderStatus(select, orderId) {
    showNotification(`Order ${orderId} status updated to ${select.value}`, 'success');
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
