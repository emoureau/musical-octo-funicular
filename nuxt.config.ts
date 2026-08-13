// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',

  modules: ['@nuxt/ui'],

  css: ['~/assets/css/main.css'],

  devtools: { enabled: true },

  // Bundle every Lucide icon referenced in source into the build, so the app
  // renders offline instead of falling back to the Iconify HTTP API.
  icon: {
    serverBundle: { collections: ['lucide'] },
    clientBundle: {
      scan: {
        // The default glob set omits `.ts`, so icon names referenced from
        // composables/menu definitions would be missed.
        globInclude: ['app/**/*.{vue,ts}'],
        globExclude: ['node_modules', 'dist', '.nuxt', '.output'],
      },
      includeCustomCollections: true,
    },
  },

  typescript: {
    strict: true,
    // Run `npm run typecheck` explicitly instead of blocking dev-server HMR.
    typeCheck: false,
  },

  // The editor is a client-only concern, but the shell (header/panels) still
  // renders on the server. `immediatelyRender: false` in `useEditor` is what
  // makes that safe — see app/components/Editor/TiptapEditor.vue.
  ssr: true,

  vite: {
    optimizeDeps: {
      // Pre-bundle the ProseMirror graph once instead of letting Vite discover
      // ~20 CJS-ish sub-packages lazily on first editor mount (avoids a full
      // page reload the first time you open the editor in dev).
      include: [
        '@tiptap/vue-3',
        '@tiptap/starter-kit',
        '@tiptap/extensions',
        '@tiptap/suggestion',
        '@tiptap/pm/state',
        '@tiptap/pm/view',
        '@tiptap/pm/model',
      ],
    },
  },
})
