import React, { useSyncExternalStore } from 'react'
import { sound } from './sound.js'

export const useSound = () => useSyncExternalStore(sound.watch, sound.get, sound.get)

export default function SoundButton() {
  const { on } = useSound()
  return (
    <button className="sound" aria-pressed={on} aria-label={on ? 'Sound on' : 'Sound off'} title={on ? 'Turn the sound off' : 'Turn the sound on'} onClick={() => sound.set({ on: !on })}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
        {on ? <><path d="M15.5 9a4.2 4.2 0 0 1 0 6" /><path d="M18 6.5a8 8 0 0 1 0 11" /></> : <path d="M16 9.5l5 5m0-5l-5 5" />}
      </svg>
    </button>
  )
}
