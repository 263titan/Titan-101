const ENTRIES = [
  {
    title: 'PrintSync v0.1.0 — Initial Release',
    date: 'July 2026',
    type: 'release',
    body: 'Next-gen Titan-RIP engine with unified Canvas Sheet Setup — size, color profiles, and resolution controls for professional production.',
  },
  {
    title: 'New Media Profile: Premium Cast Gloss Vinyl',
    date: 'July 2026',
    type: 'profile',
    body: 'ICC profile added for premium cast gloss vinyl substrates with LUT calibration.',
  },
  {
    title: 'DTF Gang Sheet Packing Algorithm v2',
    date: 'July 2026',
    type: 'update',
    body: 'Improved nesting efficiency by 18% for DTF gang sheet workflows.',
  },
];

export function NewsPanel() {
  return (
    <div className="ps-hub-panel">
      <div className="ps-hub-panel-header">
        <h1 className="ps-hub-panel-title">News</h1>
        <p className="ps-hub-panel-subtitle">Latest updates and platform announcements.</p>
      </div>

      <div className="ps-hub-news-list">
        {ENTRIES.map((e, i) => (
          <div key={i} className="ps-hub-news-card">
            <div className="ps-hub-news-badge">{e.type}</div>
            <div className="ps-hub-news-title">{e.title}</div>
            <div className="ps-hub-news-date">{e.date}</div>
            <div className="ps-hub-news-body">{e.body}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
