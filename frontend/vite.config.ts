import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'

const REQUIRED_ENV_KEYS = ['VITE_API_URL']

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Fail the dev server and build when a required environment variable is missing or empty
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const missingKeys = REQUIRED_ENV_KEYS.filter((key) => !env[key]?.trim())
  if (missingKeys.length > 0) {
    throw new Error(`Missing required environment variables: ${missingKeys.join(', ')}`)
  }

  return {
    plugins: [react(), tailwindcss()],
  }
})
