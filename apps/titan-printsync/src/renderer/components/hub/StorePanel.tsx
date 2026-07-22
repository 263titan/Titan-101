const ASSETS = [
  { name: 'T-Shirt Vector Bundle', category: 'Apparel', price: 'Free' },
  { name: 'Vinyl Decal Shapes Pack', category: 'Signs', price: 'Free' },
  { name: 'DTF Gang Sheet Template', category: 'DTF', price: 'Free' },
  { name: 'CMYK Test Target v3', category: 'Calibration', price: 'Free' },
  { name: 'Fonts: Print Ready Sans', category: 'Fonts', price: 'Free' },
  { name: 'UV Texture Maps Bundle', category: 'UV', price: 'Free' },
];

export function StorePanel() {
  return (
    <div className="ps-hub-panel">
      <div className="ps-hub-panel-header">
        <h1 className="ps-hub-panel-title">Store</h1>
        <p className="ps-hub-panel-subtitle">Print assets, presets, and test patterns.</p>
      </div>

      <div className="ps-hub-store-grid">
        {ASSETS.map((a, i) => (
          <div key={i} className="ps-hub-store-card">
            <div className="ps-hub-store-placeholder">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" width="28" height="28">
                <rect x="3" y="3" width="18" height="18" rx="3" />
                <path d="M3 15l5-5 4 4 3-3 6 6" />
              </svg>
            </div>
            <div className="ps-hub-store-info">
              <div className="ps-hub-store-name">{a.name}</div>
              <div className="ps-hub-store-meta">
                <span>{a.category}</span>
                <span className="ps-hub-store-price">{a.price}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
