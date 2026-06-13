require('dotenv').config();
const bcrypt = require('bcryptjs');
const supabase = require('./supabase');

if (!supabase) {
    console.error('');
    console.error('  ملف .env ناقص أو المفاتيح غير صحيحة');
    console.error('  افتح server/.env وأضف:');
    console.error('    SUPABASE_URL=https://xxx.supabase.co');
    console.error('    SUPABASE_SERVICE_ROLE_KEY=eyJ...');
    console.error('');
    process.exit(1);
}

async function seed() {
    const hash = (pw) => bcrypt.hashSync(pw, 10);

    const demoUsers = [
        { name: 'Student User', email: 'student@novara.com', password: hash('student123'), role: 'student', student_id: 'STU-1001' },
        { name: 'Property Owner', email: 'owner@novara.com', password: hash('owner123'), role: 'owner', student_id: null },
        { name: 'Admin User', email: 'admin@novara.com', password: hash('admin123'), role: 'admin', student_id: null },
        { name: 'Service Owner', email: 'service@novara.com', password: hash('service123'), role: 'service', student_id: null }
    ];

    for (const u of demoUsers) {
        const { error } = await supabase.from('users').upsert(u, { onConflict: 'email' });
        if (error) console.error('User', u.email, error.message);
        else console.log('✓ user', u.email);
    }

    const { data: owner } = await supabase.from('users').select('id').eq('email', 'owner@novara.com').single();
    if (!owner) throw new Error('Owner user not found');

    const props = [
        { id: 1, owner_id: owner.id, title: 'Cozy Studio Near Campus', price: 450, location: 'Near SQU', description: 'Fully furnished studio with WiFi.', type: 'studio', images: [], rating: 4.8, lat: 23.595, lng: 58.405 },
        { id: 2, owner_id: owner.id, title: 'Modern Shared Apartment', price: 350, location: 'City Center', description: 'Spacious shared apartment.', type: 'apartment', images: [], rating: 4.5, lat: 23.610, lng: 58.540 },
        { id: 3, owner_id: owner.id, title: 'Luxury Ensuite Room', price: 550, location: 'Student Village', description: 'Ensuite with private bathroom.', type: 'room', images: [], rating: 4.9, lat: 23.580, lng: 58.420 },
        { id: 4, owner_id: owner.id, title: 'Premium Studio Near MEC', price: 420, location: 'Knowledge Oasis Muscat', description: 'Sleek modern studio for MEC students.', type: 'studio', images: [], rating: 4.7, lat: 23.6066, lng: 58.3054 },
        { id: 5, owner_id: owner.id, title: 'Budget Shared Room', price: 250, location: 'Al Khoudh', description: 'Affordable shared room.', type: 'room', images: [], rating: 4.2, lat: 23.5850, lng: 58.1750 },
        { id: 6, owner_id: owner.id, title: 'Spacious Family Apartment', price: 600, location: 'Near MEC, Knowledge Oasis', description: 'Large 2-bedroom apartment.', type: 'apartment', images: [], rating: 4.6, lat: 23.6020, lng: 58.3100 }
    ];

    for (const p of props) {
        const { error } = await supabase.from('properties').upsert(p, { onConflict: 'id' });
        if (error) console.error('Property', p.id, error.message);
        else console.log('✓ property', p.title);
    }

    console.log('\nDone. Demo accounts ready (same passwords as SQLite).');
}

seed().catch((e) => {
    console.error(e);
    process.exit(1);
});
