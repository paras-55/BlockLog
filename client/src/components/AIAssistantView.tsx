export default function AIAssistantView() {
  return (
    <section className="assistant-view card" aria-labelledby="assistant-view-title">
      <header className="assistant-view-header">
        <div className="assistant-view-mark" aria-hidden="true">AI</div>
        <div>
          <h2 id="assistant-view-title">AI Assistant</h2>
          <p>A dedicated space for future BlockLog guidance.</p>
        </div>
        <span className="assistant-phase-badge">Phase 2</span>
      </header>
      <div className="assistant-placeholder" role="status">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
          <path d="m19 15 .9 2.1L22 18l-2.1.9L16 18l2.1-.9L19 15Z" />
        </svg>
        <strong>AI features are not connected yet</strong>
        <p>
          This view is ready for a future assistant integration. Your tracking
          data stays in BlockLog; no AI provider is connected.
        </p>
      </div>
    </section>
  );
}
