import { defineConfig } from 'vitest/config';
export default defineConfig({test:{environment:'node',include:['supabase/functions/generate-livekit-token/screen-share-policy.test.ts']}});
