import './unit-kind.css';

// Original Studio artwork. Keep it separate from the generated Phosphor set.
// The tinted parts retain their outlines when printed without colour.
const tint = 'var(--unit-icon-tint)';
const symbols = {
  garage: <>
    <path d="M3 28V11L16 4l13 7v17Z" />
    <path fill={tint} d="M7 28V14h18v14Z" />
    <path d="M7 18.5h18M7 23h18" />
  </>,
  parking: <>
    <rect x="21" y="3" width="9" height="10" rx="2" />
    <path d="M25.5 13v12M24.5 10.5v-5H26a1.5 1.5 0 0 1 0 3h-1.5" />
    <path fill={tint} d="m3 18 2-6q.4-1 2-1h9q1.6 0 2 1l2 6" />
    <rect x="2" y="18" width="19" height="8" rx="2" />
    <path d="M5 22h2m9 0h2M4 26v3h3v-3m9 0v3h3v-3" />
  </>,
  shop: <>
    <path d="M4 13v15h24V13M2 28h28M4 24h13V13m4 15v-9h4v9M8 19l2-2m0 5 4-4" />
    <path fill={tint} d="M2 11l3-7h22l3 7a3.5 3.5 0 0 1-7 0 3.5 3.5 0 0 1-7 0 3.5 3.5 0 0 1-7 0 3.5 3.5 0 0 1-7 0Z" />
    <path d="m9 11 1.5-7m5.5 7V4m7 7-1.5-7" />
  </>,
  apartment: <>
    <path d="M4 29h24M6 29V5h20v24M14 29v-5h4v5M10 11V8h3v3m6 0V8h3v3M10 20v-3h3v3m6 0v-3h3v3" />
    <path fill={tint} d="M4 2h24v3H4ZM4 11h24v3H4ZM4 20h24v3H4Z" />
    <path d="M10 11v3m6-3v3m6-3v3M10 20v3m6-3v3m6-3v3" />
  </>,
  villa: <>
    <path d="M2 28h28M4 28V14m16 0v14M8 28v-8h4v8m3-10h2.5v3H15ZM15 7V3h3v6" />
    <path fill={tint} d="M2 11 12 5l10 6v4L12 9 2 15Zm25-4c-2 5-3 9-3 12a3 3 0 0 0 6 0c0-3-1-7-3-12Z" />
    <path d="M27 22v6" />
  </>,
  office: <>
    <path fill={tint} d="M17 28V14h11v14Z" />
    <path d="M2 28h28M4 28V3h13v25M8 8v9m5-9v9M9 28v-6h3v6m9-10v5m3-5v5" />
  </>,
  storage: <>
    <path d="M2 28h28M3 28V10l9-5v5l8-5v5l9-5v23M8 28V15h16v13" />
    <path fill={tint} d="M11 28v-5h10v5Zm2.5-5v-5h5v5Z" />
    <path d="M16 23v5" />
  </>,
  land: <>
    <path fill={tint} d="m17 14-1-.5L2 21l14 8 14-8-4-2" />
    <path d="m9 21 6-3m-2 6 5-3m0 4 5-3M22 18v-6" />
    <path d="M22 12c-5 3-9-4-4.5-6a4.7 4.7 0 0 1 9 0c5 2 1 9-4.5 6Z" />
  </>,
  other: <>
    <path d="M4 29h24M6 29V6h20v23M10 10h4v4h-4Zm8 0h4v4h-4Zm-8 8h4v3h-4Zm8 0h4v3h-4Z" />
    <path fill={tint} d="M4 3h24v3H4Zm10 26v-5h4v5Z" />
  </>,
};

export const unitKinds = Object.freeze(Object.keys(symbols));

// Pass the unit kind saved at issue time for receipts, never the payment kind.
export default function UnitKindIcon({ kind, size = 24, monochrome = false }) {
  const resolved = Object.hasOwn(symbols, kind) ? kind : 'other';
  return <svg aria-hidden="true" focusable="false" className="unit-kind-icon"
    data-unit-kind={resolved} data-monochrome={monochrome || undefined}
    width={size} height={size} viewBox="0 0 32 32" stroke="currentColor"
    strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" fill="none">
    {symbols[resolved]}
  </svg>;
}
