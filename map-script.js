map-script.js
// Add to your existing JavaScript or create new file
const propertyLocations = {
    1: { lat: 51.7548, lng: -1.2544, name: "Studio", places: ["Campus", "Supermarket"] },
    2: { lat: 51.7519, lng: -1.2578, name: "Apartment", places: ["City Center", "Mall"] },
    3: { lat: 51.7582, lng: -1.2465, name: "Luxury", places: ["Gym", "Cafe"] }
};

function showPropertyOnMap(propertyId) {
    const p = propertyLocations[propertyId];
    const modal = document.getElementById('propertyModal');
    const mapDiv = document.getElementById('modalMap');
    
    modal.style.display = 'block';
    
    // Initialize map
    const map = L.map('modalMap').setView([p.lat, p.lng], 16);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);
    L.marker([p.lat, p.lng]).addTo(map).bindPopup(p.name).openPopup();
}

function closeModal() {
    document.getElementById('propertyModal').style.display = 'none';
}