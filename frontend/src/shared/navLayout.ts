export type NavLayout = 'top' | 'rail'

const STORAGE_KEY = 'tsm.nav'

export function getNavLayout(): NavLayout {
  return document.documentElement.getAttribute('data-nav') === 'rail' ? 'rail' : 'top'
}

export function setNavLayout(layout: NavLayout): void {
  if (layout === 'rail') document.documentElement.setAttribute('data-nav', 'rail')
  else document.documentElement.removeAttribute('data-nav')
  try {
    localStorage.setItem(STORAGE_KEY, layout)
  } catch {
  }
}
