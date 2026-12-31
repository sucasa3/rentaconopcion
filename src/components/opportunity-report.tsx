import "./opportunity-report.css";

type Group = { label: string; count: number; blurb?: string };
export function OpportunityReport({
  groups,
  scope,
  target,
  sample = false,
}: {
  groups: Group[];
  scope: string;
  target?: string;
  sample?: boolean;
}) {
  const total = groups.reduce((n, g) => n + g.count, 0);
  return (
    <section className="op-report">
      <header>
        <span>{sample ? "Fictional example" : "Discovery"}</span>
        <h2>Opportunity report</h2>
      </header>
      <p>
        <strong>{total}</strong> {total === 1 ? "priority" : "priorities"} to review
      </p>
      <small>{scope}</small>
      <ul>
        {groups.map((g) => (
          <li key={g.label}>
            <div>
              <span>{g.label}</span>
              <b>{g.count}</b>
            </div>
            <div className="op-track" aria-hidden>
              <i style={{ width: total ? (100 * g.count) / total + "%" : "0%" }} />
            </div>
            {g.blurb &&
              (sample ? (
                <details>
                  <summary>What to check</summary>
                  <small>{g.blurb}</small>
                </details>
              ) : (
                <small>{g.blurb}</small>
              ))}
          </li>
        ))}
      </ul>
      {target && (
        <a href={"#" + target}>{sample ? "Explore the signals" : "Review top results"} ↓</a>
      )}
    </section>
  );
}
