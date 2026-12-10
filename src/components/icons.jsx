// Stroke icons, 24px grid, currentColor.
const Svg = ({ size = 20, children, ...rest }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
    {children}
  </svg>
)

export const UploadIcon = (p) => (
  <Svg {...p}><path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /></Svg>
)
export const FilmIcon = (p) => (
  <Svg {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></Svg>
)
export const FeatherIcon = (p) => (
  <Svg {...p}><path d="M20.2 4.8a6 6 0 0 0-8.5 0L5 11.5V19h7.5l6.7-6.7a6 6 0 0 0 1-7.5Z" /><path d="M16 8 3 21" /><path d="M17.5 15H9" /></Svg>
)
export const ScaleIcon = (p) => (
  <Svg {...p}><path d="M12 3v18" /><path d="M5 7h14" /><path d="m5 7-3 7a4 4 0 0 0 6 0Z" /><path d="m19 7-3 7a4 4 0 0 0 6 0Z" /><path d="M8 21h8" /></Svg>
)
export const BoltIcon = (p) => (
  <Svg {...p}><path d="M13 2 4 14h7l-1 8 9-12h-7Z" /></Svg>
)
export const CheckIcon = (p) => (
  <Svg {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></Svg>
)
export const CloseIcon = (p) => (
  <Svg {...p}><path d="M6 6l12 12M18 6 6 18" /></Svg>
)
export const DownloadIcon = (p) => (
  <Svg {...p}><path d="M12 4v12" /><path d="m7 11 5 5 5-5" /><path d="M4 20h16" /></Svg>
)
export const SendIcon = (p) => (
  <Svg {...p}><path d="M4 12 20 4l-6 16-3-7Z" /><path d="m11 13 9-9" /></Svg>
)
export const LockIcon = (p) => (
  <Svg {...p}><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></Svg>
)
export const ChipIcon = (p) => (
  <Svg {...p}><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" /></Svg>
)
export const GaugeIcon = (p) => (
  <Svg {...p}><path d="M4.5 17a9 9 0 1 1 15 0" /><path d="m12 13 4-5" /><circle cx="12" cy="13" r="1.4" /></Svg>
)
export const ArrowIcon = (p) => (
  <Svg {...p}><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></Svg>
)
export const RefreshIcon = (p) => (
  <Svg {...p}><path d="M20 11a8 8 0 0 0-14.6-4.5L4 8" /><path d="M4 4v4h4" /><path d="M4 13a8 8 0 0 0 14.6 4.5L20 16" /><path d="M20 20v-4h-4" /></Svg>
)
