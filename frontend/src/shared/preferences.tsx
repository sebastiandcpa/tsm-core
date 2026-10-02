import { createContext, useContext } from 'react'
import type { Theme } from './theme'
import type { NavLayout } from './navLayout'

interface Preferences {
  theme: Theme
  navLayout: NavLayout
  onTheme: (theme: Theme) => void
  onNavLayout: (layout: NavLayout) => void
}

export const PreferencesContext = createContext<Preferences | null>(null)
export function usePreferences() { return useContext(PreferencesContext) }
