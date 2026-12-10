import { afterEach } from 'vitest'
import { forgetAll } from './shared/api/memory'

// Cada prueba empieza sin lo que recordó la anterior (shared/api/memory.ts vive en la memoria del módulo).
afterEach(() => { forgetAll() })
