import React, { createContext, useContext } from 'react'
import { hasWebGL } from './webgl.js'

// Opens the drive (Drive.jsx) at a circuit, or a pit stop (PitStop.jsx) for 'pit'. App.jsx provides how.
export const DriveContext = createContext(null)

export default function DriveButton({ trackId, className = '', children = 'Drive it yourself' }) {
  const open = useContext(DriveContext)
  if (!open || !hasWebGL()) return null
  return (
    <button className={`drive-it ${className}`} onClick={() => open(trackId)}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 6h14a3 3 0 0 1 3 3v3a6 6 0 0 1-6 6h-1l-1.5-3h-3L9 18H8a6 6 0 0 1-6-6V9a3 3 0 0 1 3-3zM9 9.5h6" /></svg>
      {children}
    </button>
  )
}
