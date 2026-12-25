import React from 'react'

// A medal for the drive and the pit stop, or an empty ring where there is none yet.
export const MEDAL_NAMES = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' }
export const Medal = ({ kind, size = 16 }) => <i className={`medal ${kind ?? 'none'}`} style={{ width: size, height: size }} role="img" aria-label={kind ? `${MEDAL_NAMES[kind]} medal` : 'No medal yet'} />
