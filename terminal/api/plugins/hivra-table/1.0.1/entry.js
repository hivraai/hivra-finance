// HIVRA tables: draws the `table` panels of the HIVRA data engine (OpenBB Platform rows).
const MAX_ROWS = 2000;

function rowsOf(data) {
  if (Array.isArray(data)) return data.filter((r) => r && typeof r === "object");
  if (data && typeof data === "object") {
    if (Array.isArray(data.results)) return rowsOf(data.results);
    if (Array.isArray(data.data)) return rowsOf(data.data);
    return [data];
  }
  return [];
}

function columnsOf(rows) {
  const seen = new Set();
  for (const r of rows.slice(0, 300)) for (const k of Object.keys(r)) seen.add(k);
  return [...seen];
}

const label = (k) =>
  String(k).replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
const plain = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });

function show(v) {
  if (v == null || v === "") return "–";
  if (typeof v === "number") return Math.abs(v) >= 1e6 ? compact.format(v) : plain.format(v);
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function compare(a, b) {
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true });
}

function toCsv(rows, cols) {
  const q = (v) => {
    const s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map(q).join(","), ...rows.map((r) => cols.map((c) => q(r[c])).join(","))].join("\n");
}

function themeName(t) {
  if (typeof t === "string") return t;
  if (t && typeof t === "object") return t.mode || t.name || t.theme || "dark";
  return "dark";
}

export default {
  async initialize({ model }) {
    return {
      async exportOptions() {
        return [{ id: "rows", label: "Rows (CSV)", extension: "csv", mime: "text/csv" }];
      },
      async exportData() {
        const rows = rowsOf(model.get("data"));
        return toCsv(rows, columnsOf(rows));
      },
      async copilotContext() {
        const rows = rowsOf(model.get("data"));
        return { columns: columnsOf(rows), totalRows: rows.length, rows: rows.slice(0, 200) };
      },
    };
  },

  async render({ model, el }) {
    const root = document.createElement("div");
    root.className = "ht";
    el.appendChild(root);
    let sortKey = null;
    let sortDir = 1;
    let filter = "";

    const draw = () => {
      root.classList.toggle("light", themeName(model.get("theme")) === "light");
      const all = rowsOf(model.get("data"));
      const cols = columnsOf(all);
      root.textContent = "";
      if (!all.length) {
        const m = document.createElement("div");
        m.className = "ht-msg";
        m.textContent = "No rows for these settings.";
        root.appendChild(m);
        return;
      }
      const bar = document.createElement("div");
      bar.className = "ht-bar";
      const input = document.createElement("input");
      input.placeholder = "Filter rows…";
      input.value = filter;
      const count = document.createElement("span");
      bar.append(input, count);
      const scroll = document.createElement("div");
      scroll.className = "ht-scroll";
      root.append(bar, scroll);

      const numeric = new Set(cols.filter((c) => all.slice(0, 50).some((r) => typeof r[c] === "number")));

      const paint = () => {
        const f = filter.trim().toLowerCase();
        let rows = f ? all.filter((r) => cols.some((c) => show(r[c]).toLowerCase().includes(f))) : all;
        if (sortKey) rows = [...rows].sort((a, b) => sortDir * compare(a[sortKey], b[sortKey]));
        count.textContent = `${rows.length.toLocaleString()} rows${rows.length > MAX_ROWS ? `, first ${MAX_ROWS.toLocaleString()} shown` : ""}`;
        const table = document.createElement("table");
        const head = table.createTHead().insertRow();
        for (const c of cols) {
          const th = document.createElement("th");
          th.textContent = label(c) + (sortKey === c ? (sortDir > 0 ? " ▲" : " ▼") : "");
          if (numeric.has(c)) th.className = "n";
          th.onclick = () => {
            sortDir = sortKey === c ? -sortDir : numeric.has(c) ? -1 : 1;
            sortKey = c;
            paint();
          };
          head.appendChild(th);
        }
        const body = table.createTBody();
        for (const r of rows.slice(0, MAX_ROWS)) {
          const tr = body.insertRow();
          for (const c of cols) {
            const td = tr.insertCell();
            const v = r[c];
            if (typeof v === "string" && /^https?:\/\//.test(v)) {
              const a = document.createElement("a");
              a.href = v;
              a.target = "_blank";
              a.rel = "noopener noreferrer";
              a.textContent = "open";
              td.appendChild(a);
            } else {
              td.textContent = show(v);
              td.title = td.textContent;
            }
            if (numeric.has(c)) td.className = typeof v === "number" && v < 0 ? "n neg" : "n";
          }
        }
        scroll.textContent = "";
        scroll.appendChild(table);
      };

      input.oninput = () => {
        filter = input.value;
        paint();
      };
      paint();
    };

    model.on("change:data", draw);
    model.on("change:theme", draw);
    draw();
    return () => {
      model.off("change:data", draw);
      model.off("change:theme", draw);
    };
  },
};
