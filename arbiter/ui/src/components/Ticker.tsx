export interface TickerItem {
  label: string;
  price: string;
  dir?: "up" | "dn";
  delta?: string;
}

const DEFAULT_ITEMS: TickerItem[] = [
  { label: "Argentina goals Over 1.5", price: "YES 62¢", dir: "up" },
  { label: "Brazil goals Over 0.5", price: "YES 78¢", dir: "up" },
  { label: "Total goals Over 2.5", price: "YES 55¢", dir: "dn" },
  { label: "France goals Under 0.5", price: "NO 71¢", dir: "up" },
  { label: "Spain corners Over 4.5", price: "YES 64¢", dir: "up" },
  { label: "England goals Over 0.5", price: "YES 59¢", dir: "dn" },
  { label: "Settlement queue", price: "0 disputes", dir: "up", delta: "live" },
];

export function Ticker({ items }: { items?: TickerItem[] }) {
  const loop = items && items.length ? items : DEFAULT_ITEMS;
  return (
    <div className="ticker">
      <div className="ticker-track">
        {[0, 1].map((k) =>
          loop.map((r, i) => (
            <span key={`${k}-${i}`} style={{ display: "inline" }}>
              <span>
                <b>{r.label}</b> {r.price}
                {r.dir && (
                  <span className={r.dir === "up" ? "up" : "dn"}>
                    {" "}
                    {r.dir === "up" ? "▲" : "▼"}
                    {r.delta ? ` ${r.delta}` : ""}
                  </span>
                )}
              </span>
              <span className="sep">●</span>
            </span>
          )),
        )}
      </div>
    </div>
  );
}
