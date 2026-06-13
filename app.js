// ============= STORAGE KEYS =============
const STORAGE = {
    USERS: 'unihaven_users',
    LISTINGS: 'unihaven_listings',
    REVIEWS: 'unihaven_reviews',
    FAVOURITES: 'unihaven_favourites',
    CURRENT_USER: 'unihaven_current_user'
};

// ============= INITIALIZE DATA =============
function initializeData() {
    // Initialize users
    if (!localStorage.getItem(STORAGE.USERS)) {
        const users = [
            { id: 1, name: 'John Student', email: 'student@test.com', password: '123456', role: 'student' },
            { id: 2, name: 'Admin User', email: 'admin@unihaven.com', password: 'admin123', role: 'admin' },
            { id: 3, name: 'Sarah Landlord', email: 'landlord@test.com', password: '123456', role: 'landlord' }
        ];
        localStorage.setItem(STORAGE.USERS, JSON.stringify(users));
    }

    // Initialize listings
    if (!localStorage.getItem(STORAGE.LISTINGS)) {
        const listings = [
            { id: 1, ownerId: 3, title: 'Cozy Studio Near Campus', price: 450, location: '5 min from University', description: 'Fully furnished studio with kitchenette, private bathroom, study desk, and high-speed WiFi. Perfect for one student.', rating: 4.8, type: 'studio', images: [] },
            { id: 2, ownerId: 3, title: 'Modern Shared Apartment', price: 350, location: 'City Center', description: 'Spacious 2-bedroom apartment to share. Each room has bed, desk, wardrobe. Shared living room, kitchen, and bathroom.', rating: 4.5, type: 'apartment', images: [] },
            { id: 3, ownerId: 3, title: 'Luxury Ensuite Room', price: 550, location: 'Student Village', description: 'Brand new ensuite room with private bathroom, double bed, study area, and common kitchen/lounge. 24/7 security.', rating: 4.9, type: 'ensuite', images: [] },
            { id: 4, ownerId: 3, title: 'Budget Single Room', price: 300, location: 'Green Street', description: 'Affordable single room in family home. Shared bathroom and kitchen. Quiet area, great for studying. Bills included.', rating: 4.2, type: 'studio', images: [] }
        ];
        localStorage.setItem(STORAGE.LISTINGS, JSON.stringify(listings));
    }

    // Initialize reviews
    if (!localStorage.getItem(STORAGE.REVIEWS)) {
        const reviews = [
            { id: 1, userId: 1, listingId: 1, rating: 5, comment: 'Amazing place! Very clean and great location.' },
            { id: 2, userId: 1, listingId: 2, rating: 4, comment: 'Good value for money. Nice roommates.' }
        ];
        localStorage.setItem(STORAGE.REVIEWS, JSON.stringify(reviews));
    }

    // Initialize favourites
    if (!localStorage.getItem(STORAGE.FAVOURITES)) {
        localStorage.setItem(STORAGE.FAVOURITES, JSON.stringify([]));
    }      
}