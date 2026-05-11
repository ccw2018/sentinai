import { IntentEvent } from "../lib/types";

export function IntentLog({ events }: { events: IntentEvent[] }) {
  return (
    <section className="panel">
      <h2 className="panel-title">Intent Audit Log</h2>
      <div className="log-list">
        {events.length === 0 ? (
          <p className="muted">No indexed intents yet.</p>
        ) : (
          events.map((event, index) => (
            <article className="log-item" key={`${event.txSignature ?? "local"}-${index}`}>
              <div className="row">
                <strong>{event.blocked ? "Blocked" : "Executed"}</strong>
                <span className="muted">{new Date(event.timestamp * 1000).toLocaleString()}</span>
              </div>
              <p className="mono muted">{event.targetProgram}</p>
              <div className="row muted">
                <span>{(event.amount / 1e9).toFixed(4)} SOL</span>
                <span>{event.slippageBpsActual} bps</span>
              </div>
              {event.blockReason ? <p>{event.blockReason}</p> : null}
            </article>
          ))
        )}
      </div>
    </section>
  );
}
