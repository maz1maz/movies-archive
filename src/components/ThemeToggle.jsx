import { useTheme } from '../context/ThemeContext.jsx'
import { IconMoon, IconSun } from './icons.jsx'

// دکمه‌ی شب/روز برای صفحه‌هایی که هدر اصلی رو ندارن
export default function ThemeToggle({ className = 'btn btn-ghost theme-toggle', size = 16 }) {
  const { theme, setTheme } = useTheme()
  const Icon = theme === 'dark' ? IconSun : IconMoon
  return (
    <button type="button" className={className} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} title="Toggle dark / light" aria-label="Toggle dark / light">
      <Icon width={size} height={size} />
    </button>
  )
}
