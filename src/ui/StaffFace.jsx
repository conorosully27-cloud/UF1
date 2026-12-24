// A face for the people who work in the factory and on the pit wall. They have
// only a name, so their looks and age are rolled from it and never change.

import React from 'react'
import { hashString } from '../engine/rng.js'
import Face from './Face.jsx'

export default function StaffFace({ name, color, size = 56, mood = 0.15 }) {
  return <Face driver={{ id: `staff|${name}`, name, age: 33 + (hashString(name) % 27) }} color={color} size={size} mood={mood} />
}
