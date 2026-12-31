const paths = {
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  routes:
    'M4 5h4v4H4zM16 15h4v4h-4zM8 7h8a2.5 2.5 0 0 1 0 5H8a2.5 2.5 0 0 0 0 5h8',
  pages: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4',
  graph: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4m-6 4v-4h12v4',
  api: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  diagnostics: 'M12 3 2 21h20zM12 10v4m0 3v.1',
  layers: 'm2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  dynamic: 'M8 3H4v18h4M16 3h4v18h-4M10 12h4',
  static: 'M4 5h16v14H4zM4 9h16',
  links:
    'M10 13a4 4 0 0 0 6 0l4-4a4.24 4.24 0 0 0-6-6l-2 2M14 11a4 4 0 0 0-6 0l-4 4a4.24 4.24 0 0 0 6 6l2-2',
  search: 'M16 16l5 5M18 10.5a7.5 7.5 0 1 0-15 0 7.5 7.5 0 1 0 15 0',
  folder: 'M2 5h7l2 3h11v12H2z',
};
export function Icon({
  name,
  size = 17,
}: {
  name: keyof typeof paths;
  size?: number;
}) {
  return (
    <svg
      className={'icon icon-' + name}
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Pattern({ path }: { path: string }) {
  return (
    <code className="pattern">
      {path
        .split(/(\[\[?[^\]]+\]\]?)/gu)
        .map((part, i) => (i % 2 ? <span key={i}>{part}</span> : part))}
    </code>
  );
}

// Schematic cover illustration, separate from the project's interactive graph.
export function RouteArtwork() {
  return (
    <svg
      className="artwork"
      aria-hidden="true"
      viewBox="0 0 780 168"
      fill="none"
    >
      <defs>
        <linearGradient id="ocean" x1="0%" x2="100%" y1="0%" y2="80%">
          <stop stopColor="#bcf8ff" />
          <stop offset=".26" stopColor="#37d6ff" />
          <stop offset=".75" stopColor="#0083ee" />
          <stop offset="1" stopColor="#045196" />
        </linearGradient>
        <linearGradient id="edge">
          <stop stopColor="#01386a" />
          <stop offset=".48" stopColor="#039be7" />
          <stop offset=".52" stopColor="#0056a8" />
          <stop offset="1" stopColor="#052c50" />
        </linearGradient>
        <pattern id="grid" width="56" height="28" patternUnits="userSpaceOnUse">
          <path
            d="M0 0 56 28M0 28 56 0"
            stroke="currentColor"
            strokeWidth=".6"
          />
          <circle cx="28" cy="14" r="1.5" fill="currentColor" />
        </pattern>
        <g id="chip">
          <path
            d="M-77 0v10q0 3 4 5l66 33q7 4 14 0l66-33q4-2 4-5V0"
            fill="url(#edge)"
            stroke="#0dbbff"
          />
          <path
            d="M-73 -4 -7 -37q7-4 14 0L73-4q9 4 0 9L7 38q-7 4-14 0L-73 5q-9-5 0-9Z"
            fill="url(#ocean)"
            stroke="#94efff"
            strokeWidth="1.4"
          />
        </g>
      </defs>
      <rect width="780" height="168" fill="url(#grid)" opacity=".3" />
      <g strokeWidth="2.5" strokeLinejoin="round">
        <path
          d="M0 100h145l54-27h86l60 30h64l62-31m95 11 85-43h129"
          stroke="#10bcff"
        />
        <path
          d="M24 64h74l65-33h138l52 26h93l46 23m62 28h70l42-21h52l62-31"
          stroke="#4fe7d1"
        />
        <path
          d="M110 153h105l57-29h111l42 21 94-47m41-36 120 60h100"
          stroke="#ff8d59"
        />
        <path d="M272 0l59 29h63l61 30m89 57 48 24h74l56 28" stroke="#439def" />
      </g>
      {[
        [199, 73, '#10bcff'],
        [285, 73, '#10bcff'],
        [409, 103, '#10bcff'],
        [301, 31, '#4fe7d1'],
        [383, 124, '#ff8d59'],
        [651, 40, '#10bcff'],
        [624, 108, '#4fe7d1'],
        [680, 122, '#ff8d59'],
      ].map(([cx, cy, color], i) => (
        <g key={i} stroke={String(color)}>
          <circle cx={cx} cy={cy} r="10" fill={String(color)} opacity=".15" />
          <circle cx={cx} cy={cy} r="4" fill="#0d1c27" strokeWidth="2.5" />
        </g>
      ))}
      <g transform="translate(504 54)">
        <use href="#chip" y="52" />
        <use href="#chip" y="26" />
        <use href="#chip" />
        <g
          transform="matrix(1 .5 -1 .5 0 0)"
          stroke="white"
          strokeWidth="4"
          strokeLinecap="round"
        >
          <circle cx="-16" cy="13" r="4" />
          <circle cx="16" cy="-13" r="4" />
          <path d="M-12 13H7a6.5 6.5 0 0 0 0-13H-7a6.5 6.5 0 0 1 0-13h19" />
        </g>
      </g>
    </svg>
  );
}
