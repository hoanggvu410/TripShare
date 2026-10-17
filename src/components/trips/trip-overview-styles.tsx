const darkOverviewPalette =
  "--primary:#a9beff; --primary-hover:#d4dfff; --primary-fill:#204ecf; --primary-fill-hover:#315fdb; --primary-soft:#2b3f68; --ring:#a9beff; --ov-shell:#131b2d; --ov-panel:#1d2940; --ov-soft:#202f4c; --ov-ink:#f6f4f3; --ov-muted:#aebbd3; --ov-line:#3c4c69; --ov-blue:#a9beff; --ov-dark:#101a2d; --ov-dark-line:rgba(255,255,255,.18); --ov-yellow:#ea9836; box-shadow:0 36px 80px -55px rgba(0,0,0,.45);";

export function TripOverviewStyles() {
  return (
    <style>{`
      .trip-overview { --primary:#204ecf; --primary-hover:#173fae; --primary-fill:#204ecf; --primary-fill-hover:#173fae; --primary-soft:#e6ecfc; --ring:#204ecf; --ov-shell:#fff9f6; --ov-panel:#fff; --ov-soft:#f2f5ff; --ov-ink:#202940; --ov-muted:#65718a; --ov-line:#dce3f2; --ov-blue:#204ecf; --ov-dark:#1d2940; --ov-dark-line:rgba(255,255,255,.15); --ov-yellow:#fff0da; color:var(--ov-ink); background:var(--ov-shell); border:1px solid var(--ov-line); box-shadow:0 36px 80px -65px rgba(28,39,55,.42); }
      [data-theme="dark"] .trip-overview { ${darkOverviewPalette} }
      @media (prefers-color-scheme: dark) {
        :root:not([data-theme]) .trip-overview { ${darkOverviewPalette} }
      }
      .trip-overview { --surface:var(--ov-panel); --surface-muted:var(--ov-soft); --border:var(--ov-line); --text:var(--ov-ink); --text-secondary:var(--ov-muted); --text-muted:var(--ov-muted); }
      .trip-overview a:focus-visible { outline:3px solid var(--ov-blue); outline-offset:3px; border-radius:6px; }
      .trip-overview-grid { display:grid; grid-template-columns:minmax(0,1.55fr) minmax(0,.95fr) minmax(0,1fr) minmax(0,1.25fr); grid-template-areas:"hero spend recent departure" "map itinerary itinerary people"; grid-template-rows:minmax(285px,auto) minmax(450px,auto); gap:18px; }
      .ov-card { min-width:0; min-height:0; display:flex; flex-direction:column; overflow:hidden; border:1px solid var(--ov-line); border-radius:25px; padding:22px; background:var(--ov-panel); }
      .ov-card-heading { display:flex; align-items:center; gap:9px; min-width:0; }
      .ov-card-heading h2 { min-width:0; overflow-wrap:anywhere; font-size:clamp(1rem,1.2vw,1.22rem); font-weight:750; line-height:1.25; letter-spacing:-.035em; }
      .ov-heading-icon { display:inline-flex; flex:none; align-items:center; justify-content:center; width:25px; height:25px; color:var(--ov-blue); }
      .ov-heading-count { margin-left:auto; flex:none; font-size:12px; color:var(--ov-muted); }
      .ov-overline { font-size:11px; font-weight:800; letter-spacing:.16em; }
      .ov-muted { color:var(--ov-muted); }
      .ov-text-link { display:inline-flex; align-items:center; align-self:flex-start; gap:6px; min-height:38px; color:var(--ov-blue); font-size:13px; font-weight:750; text-decoration:none; }
      .ov-text-link:hover { text-decoration:underline; text-underline-offset:4px; }
      .ov-empty { display:flex; flex:1; flex-direction:column; justify-content:center; gap:12px; padding:18px 0; color:var(--ov-muted); font-size:13px; line-height:1.6; }
      .ov-hero { grid-area:hero; position:relative; justify-content:space-between; min-height:285px; padding:25px; border-color:transparent; color:#fff; background:linear-gradient(135deg,#173fae 0%,#204ecf 55%,#315fdb 100%); }
      .ov-hero-art { position:absolute; z-index:0; inset:0 0 0 25%; overflow:hidden; opacity:.85; pointer-events:none; }
      .ov-hero-art svg { width:100%; height:100%; }
      .ov-hero::after { content:""; position:absolute; z-index:0; inset:0; background:linear-gradient(90deg,rgba(12,35,83,.58),transparent 80%); pointer-events:none; }
      .ov-hero > :not(.ov-hero-art) { position:relative; z-index:1; }
      .ov-hero-top,.ov-hero-footer { display:flex; align-items:center; justify-content:space-between; gap:16px; }
      .ov-hero-destination { display:inline-flex; align-items:center; gap:5px; max-width:62%; padding:7px 10px; border:1px solid rgba(255,255,255,.25); border-radius:999px; background:rgba(11,29,65,.46); font-size:12px; font-weight:700; overflow-wrap:anywhere; }
      .ov-hero-content { padding:32px 0 28px; }
      @media (min-width:768px) {
        .ov-hero-title { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; }
      }
      .ov-hero-footer { flex-wrap:wrap; border-top:1px solid rgba(255,255,255,.3); padding-top:13px; }
      .ov-hero-link { display:inline-flex; align-items:center; gap:5px; min-height:32px; font-size:13px; font-weight:750; color:white; text-decoration:underline; text-underline-offset:4px; }
      .ov-spend { grid-area:spend; }
      .ov-total-label { margin-top:13px; font-size:10px; font-weight:800; letter-spacing:.14em; color:var(--ov-muted); }
      .ov-total { overflow-wrap:anywhere; font-size:clamp(1.1rem,1.7vw,1.5rem); font-weight:800; }
      .ov-donut { position:relative; align-self:center; width:clamp(115px,12vw,157px); height:clamp(115px,12vw,157px); margin:12px 0; border-radius:50%; }
      .ov-donut-center { position:absolute; inset:26%; display:flex; align-items:center; justify-content:center; flex-direction:column; border-radius:50%; background:var(--ov-panel); line-height:1.1; }
      .ov-donut-center span { font-size:20px; font-weight:800; }
      .ov-donut-center small { margin-top:3px; font-size:10px; color:var(--ov-muted); }
      .ov-legend { display:grid; gap:6px; margin-top:auto; }
      .ov-legend li { display:flex; align-items:center; gap:6px; min-width:0; font-size:11px; }
      .ov-legend-dot { flex:none; width:7px; height:7px; border-radius:50%; }
      .ov-legend strong { margin-left:auto; font-size:11px; }
      .ov-recent { grid-area:recent; }
      .ov-expense-list { display:grid; gap:0; margin-top:10px; }
      .ov-expense-list li { display:grid; grid-template-columns:26px minmax(0,1fr) auto; align-items:center; gap:8px; min-height:46px; border-bottom:1px solid var(--ov-line); font-size:12px; }
      .ov-expense-marker { display:grid; place-items:center; width:25px; height:25px; border-radius:50%; background:var(--ov-soft); color:var(--ov-blue); font-size:11px; font-weight:800; }
      .ov-departure { grid-area:departure; align-items:center; background:var(--ov-yellow); border-color:transparent; color:#202940; }
      .ov-departure .ov-card-heading { align-self:stretch; }
      .ov-departure .ov-heading-icon { color:#202940; }
      .ov-count-ring { display:grid; place-items:center; width:min(170px,75%); aspect-ratio:1; margin:auto; border:13px solid #204ecf; border-right-color:#f26749; border-bottom-color:rgba(32,78,207,.25); border-radius:50%; transform:rotate(-35deg); }
      .ov-count-inner { display:flex; align-items:center; justify-content:center; flex-direction:column; width:100%; height:100%; transform:rotate(35deg); text-align:center; }
      .ov-departure-number { font-size:clamp(2.9rem,4.2vw,4.1rem); font-weight:800; line-height:1; letter-spacing:-.07em; }
      .ov-departure-word { font-size:clamp(1.35rem,2vw,1.7rem); font-weight:800; }
      .ov-departure-unit { max-width:90px; font-size:11px; font-weight:700; line-height:1.35; }
      .ov-departure-date { margin-top:4px; font-size:11px; font-weight:750; text-align:center; }
      .ov-map { grid-area:map; gap:12px; }
      .ov-map-canvas { position:relative; flex:1; min-height:245px; overflow:hidden; border:1px solid var(--ov-line); border-radius:17px; background:var(--ov-soft); }
      .ov-map-canvas .tripshare-plan-map { min-height:245px; }
      .ov-map-empty { display:flex; align-items:center; justify-content:center; flex-direction:column; gap:12px; height:100%; padding:24px; color:var(--ov-muted); text-align:center; font-size:13px; }
      .ov-place-list { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px 12px; margin:0; }
      .ov-place-list li { display:flex; align-items:center; gap:7px; min-width:0; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; font-size:12px; font-weight:650; }
      .ov-place-list li span { flex:none; width:8px; height:8px; border:2px solid var(--ov-blue); border-radius:50%; background:#f26749; }
      .ov-itinerary { grid-area:itinerary; background:var(--ov-soft); }
      .ov-day-list { display:grid; gap:0; margin:17px 0 0; }
      .ov-day-list li { display:grid; grid-template-columns:70px minmax(0,1fr); align-items:start; gap:11px; min-height:90px; padding:15px 0; border-bottom:1px solid var(--ov-line); }
      .ov-day-badge { display:inline-flex; align-items:center; justify-content:center; min-height:27px; border-radius:999px; background:var(--ov-panel); font-size:11px; font-weight:800; }
      .ov-day-list h3 { font-size:14px; font-weight:750; }
      .ov-day-list p { margin-top:5px; overflow:hidden; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; color:var(--ov-muted); font-size:12px; line-height:1.55; }
      .ov-day-list .ov-day-note { margin-top:3px; font-style:italic; }
      .ov-itinerary-empty { display:flex; flex:1; flex-direction:column; align-items:flex-start; justify-content:center; gap:10px; max-width:25rem; color:var(--ov-muted); font-size:13px; line-height:1.6; }
      .ov-more-days { margin-top:12px; font-size:12px; color:var(--ov-muted); }
      .ov-people { grid-area:people; background:var(--ov-dark); border-color:transparent; color:#fff; }
      .ov-people .ov-heading-icon,.ov-people .ov-heading-count { color:#fcded6; }
      .ov-people-intro { margin-top:24px; color:#d1daec; font-size:13px; line-height:1.5; }
      .ov-people-list { display:grid; margin-top:13px; }
      .ov-people-list li { display:flex; align-items:center; gap:9px; min-height:51px; border-bottom:1px solid var(--ov-dark-line); font-size:13px; }
      .ov-people-list .rounded-full { border-color:rgba(255,255,255,.25); }
      .ov-people-list small { margin-left:auto; flex:none; color:#b8c7dd; font-size:10px; }
      .ov-people-more,.ov-people-mode { margin-top:12px; color:#c1cee0; font-size:11px; line-height:1.5; }
      .ov-people-mode { margin-top:auto; padding-top:17px; }
      .ov-people .ov-text-link { color:#fcded6; }
      .ov-people a:focus-visible { outline-color:#fcded6; }
      @media (max-width:1279px) {
        .trip-overview-grid { grid-template-columns:minmax(0,1.12fr) minmax(0,.88fr); grid-template-areas:"hero departure" "spend recent" "map itinerary" "people people"; grid-template-rows:auto; }
        .ov-hero,.ov-departure { min-height:285px; }
        .ov-map,.ov-itinerary { min-height:420px; }
        .ov-people-list { grid-template-columns:repeat(2,minmax(0,1fr)); column-gap:22px; }
      }
      @media (max-width:767px) {
        .trip-overview { border:0; border-radius:0; box-shadow:none; }
        .trip-overview-grid { display:flex; flex-direction:column; gap:14px; }
        .trip-overview-grid .ov-hero { order:0; }
        .trip-overview-grid .ov-departure { order:1; }
        .trip-overview-grid .ov-spend { order:2; }
        .trip-overview-grid .ov-recent { order:3; }
        .trip-overview-grid .ov-map { order:4; }
        .trip-overview-grid .ov-itinerary { order:5; }
        .trip-overview-grid .ov-people { order:6; }
        .trip-overview nav[aria-label="Trip sections"] > div { min-width:0; justify-content:space-between; gap:8px; }
        .trip-overview nav[aria-label="Trip sections"] a { min-width:0; font-size:13px; white-space:nowrap; }
        .trip-overview nav[aria-label="Trip sections"] a > span { display:none; }
        .ov-overline,.ov-total-label,.ov-donut-center small,.ov-legend li,.ov-legend strong,.ov-departure-unit,.ov-departure-date,.ov-day-badge,.ov-people-list small,.ov-people-more,.ov-people-mode { font-size:12px; }
        .ov-card { min-height:0; border-radius:22px; padding:19px; }
        .ov-hero { min-height:320px; }
        .ov-departure { min-height:230px; }
        .ov-count-ring { width:125px; border-width:10px; margin:14px auto 9px; }
        .ov-donut { width:155px; height:155px; }
        .ov-map { min-height:390px; }
        .ov-map-canvas { flex:0 0 255px; height:255px; min-height:255px; }
        .ov-itinerary { min-height:300px; }
        .ov-people-list { grid-template-columns:1fr; }
      }
    `}</style>
  );
}
