import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { savedUser, saveUser, watchAuth } from '../utils/authCheck.js'
import { clearArchive } from '../utils/archiveStore.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  // کاربر قبلی فوری نشون داده می‌شه و سرور پشت صحنه تأیید می‌کنه؛ null = مهمان
  const [user, setUserState] = useState(savedUser)
  const [loading, setLoading] = useState(!user)
  const setUser = useCallback((next) => {
    saveUser(next)
    if (!next) clearArchive()
    setUserState(next)
  }, [])
  const stopCheck = useRef(null)
  const [loginOpen, setLoginOpen] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [adminOpen, setAdminOpen] = useState(false)

  useEffect(() => {
    // اگه جواب نرسید، کسی که وارد بوده همون‌جا می‌مونه و بقیه صفحه‌ی ورود رو می‌بینن
    stopCheck.current = watchAuth(
      (next) => {
        setUser(next)
        setLoading(false)
      },
      () => setLoading(false)
    )
    return () => stopCheck.current?.()
  }, [setUser])

  const login = useCallback(async (username, password) => {
    setLoginError('')
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      const data = await res.json()
      if (!res.ok) {
        setLoginError(data.error || 'Login failed')
        return false
      }
      // یه لاگین تازه باید صفحه‌ی اصلی (FolderNav) رو نشون بده، نه بخشی که
      // آخرین بار قبل از لاگ‌اوت باز بود — وگرنه App.jsx با section ذخیره‌شده
      // تو localStorage مستقیم می‌ره تو همون بخش و هیچ‌وقت Home دیده نمی‌شه.
      localStorage.removeItem('fa_section')
      // جواب دیررسِ بررسی قبل از ورود نباید کاربر تازه‌وارد رو بیرون کنه
      stopCheck.current?.()
      setLoading(false)
      setUser(data)
      setLoginOpen(false)
      return true
    } catch {
      setLoginError('Failed to connect to server')
      return false
    }
  }, [setUser])

  const logout = useCallback(async () => {
    stopCheck.current?.()
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
    } catch {}
    setUser(null)
  }, [setUser])

  // اگه یه فراخوانی API با 401 برگرده (سشن منقضی شده)، همین تابع رو صدا بزن
  // تا هم وضعیت کاربر پاک بشه و هم مدال ورود باز بشه.
  const openLogin = useCallback(() => {
    setLoginError('')
    setLoginOpen(true)
  }, [])

  const value = {
    user,
    loading,
    isGuest: !user,
    isViewer: user?.role === 'viewer',
    isAdmin: user?.role === 'admin',
    login,
    logout,
    loginOpen,
    setLoginOpen,
    loginError,
    openLogin,
    adminOpen,
    setAdminOpen,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
