/**
 * Novara API client — MUST run via server (START-NOVARA.bat or npm start in /server)
 */
const NovaraAPI = (function () {
    const BASE = window.NOVARA_API_BASE || '';

    function showWrongOpenWarning() {
        if (document.getElementById('novara-wrong-open')) return;
        const el = document.createElement('div');
        el.id = 'novara-wrong-open';
        el.setAttribute('dir', 'rtl');
        el.style.cssText = [
            'position:fixed', 'inset:0', 'z-index:99999', 'background:rgba(15,23,42,0.92)',
            'display:flex', 'align-items:center', 'justify-content:center', 'padding:1.5rem',
            'font-family:Segoe UI,Tahoma,sans-serif', 'color:#fff'
        ].join(';');
        el.innerHTML = `
            <div style="max-width:480px;background:#1E293B;border-radius:16px;padding:2rem;border:1px solid #334155;text-align:center;line-height:1.7;">
                <div style="font-size:2.5rem;margin-bottom:0.75rem;">⚠️</div>
                <h2 style="margin-bottom:0.75rem;font-size:1.25rem;">الموقع ما يشتغل بهالطريقة</h2>
                <p style="opacity:0.9;font-size:0.95rem;margin-bottom:1rem;">
                    فتحت الملف مباشرة من الجهاز.<br>
                    لازم تشغّل <strong>START-NOVARA.bat</strong> أولاً<br>
                    (أو: cd server ثم npm install ثم npm start)
                </p>
                <p style="font-size:0.85rem;opacity:0.75;margin-bottom:1.25rem;">
                    بعد التشغيل افتح: <strong>http://localhost:3000</strong>
                </p>
                <p style="font-size:0.8rem;opacity:0.6;">Node.js مطلوب من nodejs.org</p>
            </div>`;
        document.body.appendChild(el);
    }

    if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', showWrongOpenWarning);
        } else {
            showWrongOpenWarning();
        }
    }

    function getToken() {
        return localStorage.getItem('novara_token');
    }

    function getStoredUser() {
        const raw = localStorage.getItem('currentUser');
        return raw ? JSON.parse(raw) : null;
    }

    function saveSession(token, user) {
        if (token) localStorage.setItem('novara_token', token);
        if (user) {
            localStorage.setItem('currentUser', JSON.stringify({
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                studentId: user.studentId
            }));
        }
    }

    function clearSession() {
        localStorage.removeItem('novara_token');
        localStorage.removeItem('currentUser');
    }

    function isLettersOnlyName(name) {
        const trimmed = (name || '').trim();
        if (trimmed.length < 2) return false;
        return /^[\p{L}][\p{L}\s'.-]*$/u.test(trimmed) && !/\d/.test(trimmed);
    }

    async function request(path, options = {}) {
        const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
        const token = getToken();
        if (token) headers.Authorization = `Bearer ${token}`;

        let res;
        try {
            res = await fetch(`${BASE}${path}`, { ...options, headers });
        } catch {
            throw new Error('Cannot reach server. Run: cd server && npm install && npm start');
        }

        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.errorAr || data.error || res.statusText);
        return data;
    }

    return {
        getToken,
        getStoredUser,
        saveSession,
        clearSession,
        isLettersOnlyName,
        isOnline: () => !!BASE || window.location.port === '3000',

        register: (payload) => request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
        login: (email, password) => request('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
        me: () => request('/api/auth/me'),
        updateProfile: (payload) => request('/api/auth/profile', { method: 'PUT', body: JSON.stringify(payload) }),

        getProperties: (query = '') => request(`/api/properties${query}`),
        getAllProperties: () => request('/api/properties?status=all'),
        getProperty: (id) => request(`/api/properties/${id}`),
        getMyProperties: () => request('/api/properties?owner=me'),
        createProperty: (data) => request('/api/properties', { method: 'POST', body: JSON.stringify(data) }),
        updateProperty: (id, data) => request(`/api/properties/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
        deleteProperty: (id) => request(`/api/properties/${id}`, { method: 'DELETE' }),

        getComments: (propertyId) => request(`/api/properties/${propertyId}/comments`),
        addComment: (propertyId, body) =>
            request(`/api/properties/${propertyId}/comments`, { method: 'POST', body: JSON.stringify({ body }) }),
        deleteComment: (commentId) =>
            request(`/api/comments/${commentId}`, { method: 'DELETE' }),

        getReviews: (propertyId) => request(`/api/properties/${propertyId}/reviews`),
        addReview: (propertyId, rating, comment) =>
            request(`/api/properties/${propertyId}/reviews`, {
                method: 'POST',
                body: JSON.stringify({ rating, comment })
            }),
        addReviewComment: (reviewId, body) =>
            request(`/api/reviews/${reviewId}/comments`, { method: 'POST', body: JSON.stringify({ body }) }),
        deleteReviewComment: (commentId) =>
            request(`/api/review-comments/${commentId}`, { method: 'DELETE' }),

        getRpmStatus: () => request('/api/rpm/status'),
        checkBooking: (propertyId) => request(`/api/bookings/check/${propertyId}`),
        createBooking: (payload) => request('/api/bookings', { method: 'POST', body: JSON.stringify(payload) }),
        myBookings: () => request('/api/bookings/me'),
        incomingBookings: () => request('/api/bookings/incoming'),
        updateBookingStatus: (id, status) =>
            request(`/api/bookings/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),

        adminStats: () => request('/api/admin/stats'),
        adminReports: () => request('/api/admin/reports'),
        adminUsers: () => request('/api/admin/users'),
        adminCreateUser: (payload) =>
            request('/api/admin/users', { method: 'POST', body: JSON.stringify(payload) }),
        adminDeleteUser: (id) => request(`/api/admin/users/${id}`, { method: 'DELETE' }),

        getFavourites: () => request('/api/favourites'),
        addFavourite: (id) => request(`/api/favourites/${id}`, { method: 'POST' }),
        removeFavourite: (id) => request(`/api/favourites/${id}`, { method: 'DELETE' })
    };
})();
