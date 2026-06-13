/**
 * Novara API smoke test — run: node test-api.js
 */
const BASE = 'http://localhost:3000';

async function req(path, options = {}) {
    const { headers: extraHeaders, ...rest } = options;
    const res = await fetch(`${BASE}${path}`, {
        headers: { 'Content-Type': 'application/json', ...(extraHeaders || {}) },
        ...rest
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
}

async function login(email, password) {
    const r = await req('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
    });
    if (!r.ok) throw new Error(`Login failed ${email}: ${r.data.error || r.status}`);
    return r.data.token;
}

const results = [];
function pass(name) { results.push({ name, ok: true }); console.log('✓', name); }
function fail(name, err) { results.push({ name, ok: false, err }); console.log('✗', name, '-', err); }

async function run() {
    try {
        const health = await req('/api/properties');
        if (!health.ok) throw new Error('Server not reachable');
        pass('Server reachable');

        const demos = [
            ['student@novara.com', 'student123'],
            ['owner@novara.com', 'owner123'],
            ['admin@novara.com', 'admin123'],
            ['service@novara.com', 'service123']
        ];
        for (const [email, pw] of demos) {
            await login(email, pw);
            pass(`Login ${email}`);
        }

        const studentToken = await login('student@novara.com', 'student123');
        const ownerToken = await login('owner@novara.com', 'owner123');
        const auth = (t) => ({ Authorization: `Bearer ${t}` });

        const props = await req('/api/properties');
        if (props.data.properties?.length >= 6) pass('6+ properties in DB');
        else fail('6+ properties in DB', `got ${props.data.properties?.length}`);

        const premium = await req('/api/properties/4');
        if (premium.ok && premium.data.property?.title?.includes('Premium')) pass('Premium property (id 4)');
        else fail('Premium property (id 4)', premium.data.error || 'not found');

        await req('/api/favourites/4', { method: 'DELETE', headers: auth(studentToken) });
        const favAdd = await req('/api/favourites/4', { method: 'POST', headers: auth(studentToken) });
        if (favAdd.ok) pass('Add favourite property 4');
        else fail('Add favourite property 4', favAdd.data.errorAr || favAdd.data.error);

        const favs = await req('/api/favourites', { headers: auth(studentToken) });
        if (favs.data.favourites?.includes(4)) pass('Favourite list includes 4');
        else fail('Favourite list includes 4', JSON.stringify(favs.data.favourites));

        const book = await req('/api/bookings', {
            method: 'POST',
            headers: auth(studentToken),
            body: JSON.stringify({ propertyId: 5, moveInDate: '2026-10-01', durationMonths: 3, notes: 'smoke test' })
        });
        if (book.ok) pass('Create booking property 5');
        else if (book.status === 409) pass('Booking property 5 already exists');
        else fail('Create booking property 5', book.data.errorAr || book.data.error);

        const myBook = await req('/api/bookings/me', { headers: auth(studentToken) });
        const booking5 = myBook.data.bookings?.find((b) => b.property_id === 5);
        if (!booking5) fail('Student booking for property 5', 'not found');
        else if (booking5.status === 'pending') {
            pass('Student sees pending booking');
            const accept = await req(`/api/bookings/${booking5.id}/status`, {
                method: 'PATCH',
                headers: auth(ownerToken),
                body: JSON.stringify({ status: 'confirmed' })
            });
            if (accept.ok) pass('Owner accepts booking');
            else fail('Owner accepts booking', accept.data.errorAr || accept.data.error);
            const after = await req('/api/bookings/me', { headers: auth(studentToken) });
            const confirmed = after.data.bookings?.find((b) => b.id === booking5.id);
            if (confirmed?.status === 'confirmed') pass('Student sees confirmed status');
            else fail('Student sees confirmed status', confirmed?.status || 'missing');
        } else if (booking5.status === 'confirmed') {
            pass('Booking property 5 already confirmed');
        }

        const comment = await req('/api/properties/4/comments', {
            method: 'POST',
            headers: auth(studentToken),
            body: JSON.stringify({ body: 'Smoke test comment' })
        });
        if (comment.ok) pass('Add comment on premium property');
        else fail('Add comment on premium property', comment.data.error);

        const incoming = await req('/api/bookings/incoming', { headers: auth(ownerToken) });
        if (incoming.ok && Array.isArray(incoming.data.bookings)) pass('Owner incoming bookings');
        else fail('Owner incoming bookings', incoming.data.error);

        const adminToken = await login('admin@novara.com', 'admin123');
        const adminIncoming = await req('/api/bookings/incoming', { headers: auth(adminToken) });
        if (adminIncoming.ok) pass('Admin incoming bookings');
        else fail('Admin incoming bookings', adminIncoming.data.error);

        const stats = await req('/api/admin/stats', { headers: auth(adminToken) });
        if (stats.ok) pass('Admin stats');
        else fail('Admin stats', stats.data.error);

        const me = await req('/api/auth/me', { headers: auth(await login('service@novara.com', 'service123')) });
        if (me.data.user?.role === 'service') pass('Service account profile');
        else fail('Service account profile', me.data.error);
    } catch (e) {
        fail('Test suite', e.message);
    }

    const failed = results.filter((r) => !r.ok);
    console.log('\n---');
    console.log(`${results.length - failed.length}/${results.length} passed`);
    if (failed.length) {
        console.log('FAILED:', failed.map((f) => f.name).join(', '));
        process.exit(1);
    }
    console.log('All tests passed');
}

run();
