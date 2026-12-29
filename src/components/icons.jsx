// آیکون‌های خطی ساده (بدون وابستگی خارجی) برای جایگزینی ایموجی‌ها در رابط کاربری
const base = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
}

// نشان (مونوگرام) برند: یه حلقه با یه شکاف سمت راست + یه نقطه توپر تو شکاف —
// جایگزین لوگوی قدیمی (public/logo.png همون شکل رستر‌شده‌ی همین آیکونه).
export const IconBrandMark = ({ dotless, ...props }) => (
  <svg viewBox="0 0 24 24" fill="none" {...props}>
    <path
      d="M 19.12 16.45 A 8.4 8.4 0 1 1 19.12 7.55"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
    />
    {!dotless && <circle cx="20.4" cy="12" r="1.9" fill="currentColor" />}
  </svg>
)

export const IconGlobe = (props) => (
  <svg {...base} {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
  </svg>
)

export const IconSearch = (props) => (
  <svg {...base} {...props}>
    <circle cx="11" cy="11" r="7" />
    <path d="M21 21l-4.35-4.35" />
  </svg>
)

export const IconLink = (props) => (
  <svg {...base} {...props}>
    <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 1 0-5.66-5.66l-1.5 1.5" />
    <path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 1 0 5.66 5.66l1.5-1.5" />
  </svg>
)

export const IconUpload = (props) => (
  <svg {...base} {...props}>
    <path d="M12 16V4M12 4l-4 4M12 4l4 4" />
    <path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
  </svg>
)

export const IconCamera = (props) => (
  <svg {...base} {...props}>
    <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
    <circle cx="12" cy="13.5" r="3.5" />
  </svg>
)

export const IconDownload = (props) => (
  <svg {...base} {...props}>
    <path d="M12 4v12M12 16l-4-4M12 16l4-4" />
    <path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
  </svg>
)

export const IconSun = (props) => (
  <svg {...base} {...props}>
    <circle cx="12" cy="12" r="4.2" />
    <path d="M12 2v2.2M12 19.8V22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2 12h2.2M19.8 12H22M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" />
  </svg>
)

export const IconMoon = (props) => (
  <svg {...base} {...props}>
    <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" />
  </svg>
)

export const IconGrid = (props) => (
  <svg {...base} {...props}>
    <rect x="3" y="3" width="7" height="7" rx="1.2" />
    <rect x="14" y="3" width="7" height="7" rx="1.2" />
    <rect x="3" y="14" width="7" height="7" rx="1.2" />
    <rect x="14" y="14" width="7" height="7" rx="1.2" />
  </svg>
)

export const IconList = (props) => (
  <svg {...base} {...props}>
    <path d="M8 6h13M8 12h13M8 18h13" />
    <path d="M3 6h.01M3 12h.01M3 18h.01" />
  </svg>
)

export const IconFilm = (props) => (
  <svg {...base} {...props}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" />
  </svg>
)

export const IconPin = (props) => (
  <svg {...base} {...props}>
    <path d="M12 22s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12z" />
    <circle cx="12" cy="10" r="2.4" />
  </svg>
)

export const IconStar = (props) => (
  <svg {...base} fill="currentColor" stroke="none" viewBox="0 0 24 24" width={props.width || 18} height={props.height || 18}>
    <path d="M12 2.5l2.9 6.06 6.6.77-4.9 4.5 1.3 6.6L12 17.3l-5.9 3.13 1.3-6.6-4.9-4.5 6.6-.77z" />
  </svg>
)

export const IconClose = (props) => (
  <svg {...base} {...props}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
)

export const IconChevronRight = (props) => (
  <svg {...base} {...props}>
    <path d="M9 6l6 6-6 6" />
  </svg>
)

export const IconEdit = (props) => (
  <svg {...base} {...props}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
  </svg>
)

export const IconSave = (props) => (
  <svg {...base} {...props}>
    <path d="M5 4h11l3 3v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
    <path d="M8 4v5h8V4M7 20v-6h10v6" />
  </svg>
)

export const IconArchive = (props) => (
  <svg {...base} {...props}>
    <rect x="3" y="4" width="18" height="4.5" rx="1" />
    <path d="M4.5 8.5v9a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-9" />
    <path d="M10 13h4" />
  </svg>
)

export const IconClock = (props) => (
  <svg {...base} {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.5 2" />
  </svg>
)

export const IconBarChart = (props) => (
  <svg {...base} {...props}>
    <path d="M4 20V10M10 20V4M16 20v-7M20 20H4" />
  </svg>
)

export const IconTrophy = (props) => (
  <svg {...base} {...props}>
    <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4ZM7 5H4a2 2 0 0 0 2 2M17 5h3a2 2 0 0 1-2 2" />
  </svg>
)

export const IconShare = (props) => (
  <svg {...base} {...props}>
    <circle cx="18" cy="5" r="2.5" />
    <circle cx="6" cy="12" r="2.5" />
    <circle cx="18" cy="19" r="2.5" />
    <path d="M8.3 10.7l7.4-4.4M8.3 13.3l7.4 4.4" />
  </svg>
)

export const IconLayers = (props) => (
  <svg {...base} {...props}>
    <rect x="5" y="5" width="12" height="12" rx="2" />
    <path d="M9 19h10a2 2 0 0 0 2-2V9" />
  </svg>
)

export const IconBookshelf = (props) => (
  <svg {...base} {...props}>
    <path d="M3 4v16M21 4v16M3 4h18M7 4v16M11 4v16M15 4v16" />
  </svg>
)

export const IconHandshake = (props) => (
  <svg {...base} {...props}>
    <path d="M8 12l3 3 5-5" />
    <path d="M2 11l4.5-4.5a2 2 0 0 1 2.8 0L11 8" />
    <path d="M22 11l-4.5-4.5a2 2 0 0 0-2.8 0L13 8" />
    <path d="M2 11v3a2 2 0 0 0 2 2h1M22 11v3a2 2 0 0 1-2 2h-1" />
  </svg>
)

export const IconUser = (props) => (
  <svg {...base} {...props}>
    <circle cx="12" cy="8" r="3.6" />
    <path d="M5 20c1-4 4.5-6 7-6s6 2 7 6" />
  </svg>
)

export const IconBuilding = (props) => (
  <svg {...base} {...props}>
    <rect x="5" y="3" width="14" height="18" rx="1" />
    <path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1" />
  </svg>
)

export const IconCheck = (props) => (
  <svg {...base} {...props}>
    <path d="M20 6L9 17l-5-5" />
  </svg>
)

export const IconSparkles = (props) => (
  <svg {...base} {...props}>
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18" />
  </svg>
)

export const IconDice = (props) => (
  <svg {...base} {...props}>
    <rect x="3" y="3" width="18" height="18" rx="3" />
    <circle cx="8" cy="8" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="16" cy="8" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="8" cy="16" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="16" cy="16" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
  </svg>
)

export const IconPrinter = (props) => (
  <svg {...base} {...props}>
    <path d="M6 9V3h12v6" />
    <rect x="4" y="9" width="16" height="8" rx="1.2" />
    <path d="M6 17v4h12v-4" />
  </svg>
)

export const IconDocument = (props) => (
  <svg {...base} {...props}>
    <path d="M7 3h7l4 4v14H7z" />
    <path d="M14 3v4h4M9 12h6M9 16h6" />
  </svg>
)

export const IconDisc = (props) => (
  <svg {...base} {...props}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="2.4" />
  </svg>
)

export const IconHardDrive = (props) => (
  <svg {...base} {...props}>
    <rect x="2.5" y="9" width="19" height="10" rx="2" />
    <path d="M4 9l3-5h10l3 5" />
    <circle cx="7" cy="14" r="0.6" fill="currentColor" stroke="none" />
    <path d="M11 14h7" />
  </svg>
)

export const IconMasks = (props) => (
  <svg {...base} {...props}>
    <path d="M4 9c0-3 2.5-5 5.5-5S14 6 14 8c0 2.5-1.5 3.5-3.5 3.5S8 10.2 8 9" />
    <path d="M20 9c0-3-2.5-5-5.5-5" />
    <circle cx="7.2" cy="8.2" r="0.6" fill="currentColor" />
    <path d="M6 15c0 3 2.5 5 5.5 5S17 18 17 16c0-2.5-1.5-3.5-3.5-3.5S10 12.8 10 14" />
  </svg>
)

export const IconClapper = (props) => (
  <svg {...base} {...props}>
    <path d="M3 10.5L4.5 6h15L21 10.5z" />
    <rect x="3" y="10.5" width="18" height="9.5" rx="1" />
    <path d="M6 6l2 4.5M11 6l2 4.5M16 6l2 4.5" />
  </svg>
)

export const IconTV = (props) => (
  <svg {...base} {...props}>
    <rect x="2.5" y="5.5" width="19" height="13" rx="1.5" />
    <path d="M8 21.5h8" />
    <path d="M12 18.5v3" />
    <path d="M7 9l2.5 2.5L7 14" />
    <path d="M13.5 14h3.5" />
  </svg>
)

export const IconNewspaper = (props) => (
  <svg {...base} {...props}>
    <rect x="2.5" y="5" width="14" height="15" rx="1.5" />
    <path d="M6.5 9h6" />
    <path d="M6.5 12.5h6" />
    <path d="M6.5 16h4" />
    <path d="M16.5 8h3.5a1.5 1.5 0 0 1 1.5 1.5V18a2 2 0 0 1-2 2h-3" />
  </svg>
)

export const IconCake = (props) => (
  <svg {...base} {...props}>
    <path d="M4 21v-7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7" />
    <path d="M2 21h20" />
    <path d="M4 16.5c1.2-1 2.3-1 3.5 0s2.3 1 3.5 0 2.3-1 3.5 0 2.3 1 3.5 0" />
    <path d="M12 12V7" />
    <path d="M12 4.5c-.9 0-1.5-.6-1.5-1.25S11.1 2 12 2s1.5.6 1.5 1.25S12.9 4.5 12 4.5Z" />
  </svg>
)

export const IconClapperPlay = (props) => (
  <svg {...base} {...props}>
    <path d="M3 10l1.2-4.8A1.5 1.5 0 0 1 5.65 4h12.7a1.5 1.5 0 0 1 1.45 1.2L21 10" />
    <rect x="3" y="10" width="18" height="10" rx="1.5" />
    <path d="M3 10l3-4.8M8 10l3-4.8M13 10l3-4.8" />
    <path d="M10.5 13.2v3.6l3.2-1.8-3.2-1.8Z" fill="currentColor" stroke="none" />
  </svg>
)

export const IconGear = (props) => (
  <svg {...base} {...props}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </svg>
)

export const IconCart = (props) => (
  <svg {...base} {...props}>
    <path d="M3 4h2.2l2.1 10.2a1.5 1.5 0 0 0 1.5 1.2h8.2a1.5 1.5 0 0 0 1.5-1.1L20 8H6.2" />
    <circle cx="9.5" cy="19" r="1.4" />
    <circle cx="17" cy="19" r="1.4" />
  </svg>
)
