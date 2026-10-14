import { useState, type ReactNode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'

export function DataMemoryRouter({ initialEntries, children }: { initialEntries: string[]; children: ReactNode }) {
  const [router] = useState(() => createMemoryRouter([{ path: '*', element: children }], { initialEntries }))
  return <RouterProvider router={router} />
}
