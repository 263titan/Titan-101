const GUIDES = [
  { title: 'Mastering DTF White Choke', category: 'DTF', difficulty: 'Advanced' },
  { title: 'UV Varnish Texture Maps', category: 'UV', difficulty: 'Intermediate' },
  { title: 'Color Management Basics', category: 'General', difficulty: 'Beginner' },
  { title: 'Gang Sheet Optimization', category: 'DTF', difficulty: 'Intermediate' },
  { title: 'Sublimation Color Profiling', category: 'Sublimation', difficulty: 'Advanced' },
  { title: 'Banner Seam Overlap Setup', category: 'Eco-Solvent', difficulty: 'Beginner' },
];

export function TutorialsPanel() {
  return (
    <div className="ps-hub-panel">
      <div className="ps-hub-panel-header">
        <h1 className="ps-hub-panel-title">Tutorials</h1>
        <p className="ps-hub-panel-subtitle">Learn how to get the most out of PrintSync.</p>
      </div>

      <div className="ps-hub-tutorials-list">
        {GUIDES.map((g, i) => (
          <div key={i} className="ps-hub-tutorial-card">
            <div className="ps-hub-tutorial-play">
              <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20">
                <path d="M8 5v14l11-7z" />
              </svg>
            </div>
            <div className="ps-hub-tutorial-info">
              <div className="ps-hub-tutorial-title">{g.title}</div>
              <div className="ps-hub-tutorial-meta">
                <span className="ps-hub-tutorial-category">{g.category}</span>
                <span className="ps-hub-tutorial-diff">{g.difficulty}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
