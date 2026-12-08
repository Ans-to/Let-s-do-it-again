// Luna Command · icon set (stroke SVG, Lucide-style)
import React from 'react';

const I = ({ children, size = 20 }: { children: React.ReactNode; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const Icons = {
  grid: ({ size }: { size?: number }) => (<I size={size}><rect x="3" y="3" width="7.5" height="7.5" rx="1.8"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.8"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.8"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.8"/></I>),
  layers: ({ size }: { size?: number }) => (<I size={size}><path d="M12 3 3 8.5l9 5.5 9-5.5L12 3Z"/><path d="m3 13 9 5.5 9-5.5"/></I>),
  teams: ({ size }: { size?: number }) => (<I size={size}><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5c.6-3.4 2.8-5 5.5-5s4.9 1.6 5.5 5"/><circle cx="17" cy="9.5" r="2.4"/><path d="M15.5 14.6c2.6.2 4.1 2 4.7 4.9"/></I>),
  key: ({ size }: { size?: number }) => (<I size={size}><circle cx="8" cy="15.5" r="4.5"/><path d="m11.5 12 8.5-8.5"/><path d="m17 4 2.5 2.5M14 7l2 2"/></I>),
  settings: ({ size }: { size?: number }) => (<I size={size}><circle cx="12" cy="12" r="3.1"/><path d="M19.2 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.03-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.03 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h0a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56h0a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v0a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.71 1Z"/></I>),
  play: ({ size }: { size?: number }) => (<I size={size}><path d="M8 5.5v13l11-6.5-11-6.5Z" fill="currentColor" stroke="none"/></I>),
  check: ({ size }: { size?: number }) => (<I size={size}><path d="m4.5 12.5 5 5L19.5 6.5"/></I>),
  x: ({ size }: { size?: number }) => (<I size={size}><path d="M6 6l12 12M18 6 6 18"/></I>),
  plus: ({ size }: { size?: number }) => (<I size={size}><path d="M12 5v14M5 12h14"/></I>),
  folder: ({ size }: { size?: number }) => (<I size={size}><path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h4L12 8h6.5a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-10.5Z"/></I>),
  folderTree: ({ size }: { size?: number }) => (<I size={size}><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2.5 2.5h6.5a2 2 0 0 1 2 2V16a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7.5Z"/><path d="M8 12v3M8 15h4"/></I>),
  doc: ({ size }: { size?: number }) => (<I size={size}><path d="M6 3.5h8L18.5 8v12.5a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 6 3.5Z"/><path d="M13.5 3.5V8H18.5M9 12.5h6M9 16h6"/></I>),
  shield: ({ size }: { size?: number }) => (<I size={size}><path d="M12 3 5 6.5v5c0 4.5 3 8 7 9.5 4-1.5 7-5 7-9.5v-5L12 3Z"/><path d="m9.5 12 2 2 3.5-4"/></I>),
  bolt: ({ size }: { size?: number }) => (<I size={size}><path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12L13 2Z"/></I>),
  beaker: ({ size }: { size?: number }) => (<I size={size}><path d="M9.5 3h5M10.5 3v6L5.8 17a2 2 0 0 0 1.9 2.5h8.6a2 2 0 0 0 1.9-2.5L13.5 9V3"/><path d="M8 14.5h8"/></I>),
  trash: ({ size }: { size?: number }) => (<I size={size}><path d="M4 7h16M9.5 7V4.5A1.5 1.5 0 0 1 11 3h2a1.5 1.5 0 0 1 1.5 1.5V7M6.5 7l1 13a2 2 0 0 0 2 1.8h5a2 2 0 0 0 2-1.8l1-13"/></I>),
  refresh: ({ size }: { size?: number }) => (<I size={size}><path d="M20 11A8 8 0 0 0 5.6 6.4L4 8.2M4 4v4.4h4.4"/><path d="M4 13a8 8 0 0 0 14.4 4.6L20 15.8M20 20v-4.4h-4.4"/></I>),
  terminal: ({ size }: { size?: number }) => (<I size={size}><path d="m5 7 5 5-5 5M12 17h7"/><rect x="2.5" y="3.5" width="19" height="17" rx="2.5"/></I>),
  back: ({ size }: { size?: number }) => (<I size={size}><path d="M15 5l-7 7 7 7"/></I>),
  send: ({ size }: { size?: number }) => (<I size={size}><path d="M21 3 3 10.5l7 2.5 2.5 7L21 3Z"/><path d="M10 13l4.5-4.5"/></I>),
  lock: ({ size }: { size?: number }) => (<I size={size}><rect x="5" y="10.5" width="14" height="9.5" rx="2.2"/><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7"/></I>),
  moon: ({ size }: { size?: number }) => (<I size={size}><path d="M20 13.5A8 8 0 1 1 10.5 4 6.8 6.8 0 0 0 20 13.5Z"/></I>),
  message: ({ size }: { size?: number }) => (<I size={size}><path d="M20 12a8 8 0 0 1-11.6 7.2L4 20.8l1.8-4.1A8 8 0 1 1 20 12Z"/></I>),
  comment: ({ size }: { size?: number }) => (<I size={size}><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 5.2 8.4 8.4 0 0 1-3.8-.9L3 21l1.4-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 5.2-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z"/></I>),
  spark: ({ size }: { size?: number }) => (<I size={size}><path d="M12 2v6M12 16v6M2 12h6M16 12h6M4.9 4.9l4.2 4.2M15 15l4.1 4.1M19.1 4.9 14.9 9M9 14.9l-4.2 4.2"/></I>),
  checkCircle: ({ size }: { size?: number }) => (<I size={size}><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 5-5.5"/></I>),
  alertTriangle: ({ size }: { size?: number }) => (<I size={size}><path d="M12 4 2.8 19.5h18.4L12 4Z"/><path d="M12 10v4.5M12 17.2h.01"/></I>),
  info: ({ size }: { size?: number }) => (<I size={size}><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6h.01"/></I>),
  download: ({ size }: { size?: number }) => (<I size={size}><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></I>),
  cpu: ({ size }: { size?: number }) => (<I size={size}><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/></I>),
  rocket: ({ size }: { size?: number }) => (<I size={size}><path d="M12 15c5-4 6.5-9.5 6.5-12S13 1 9 5c-2.5 2.5-3 6.5-2 9l5 1Z"/><path d="M7 12c-2 .5-3.5 2-4 4 2 .5 4.5.5 6-1M13 9l2 2M9.5 14.5c-.5 1.5-1.5 3-3.5 4.5 1.5 0 4-.5 5.5-2"/></I>),
  clock: ({ size }: { size?: number }) => (<I size={size}><circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/></I>),
  gitBranch: ({ size }: { size?: number }) => (<I size={size}><circle cx="6.5" cy="6" r="2.3"/><circle cx="6.5" cy="18" r="2.3"/><circle cx="17.5" cy="9" r="2.3"/><path d="M6.5 8.3v7.4M17.5 11.3c0 3-2 4.7-6 5.2"/></I>)
};
