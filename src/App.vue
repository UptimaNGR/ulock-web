<template>
  <v-app>
    <router-view />
  </v-app>
</template>

<script>
export default {
  name: 'App'
}
</script>

<style lang="scss">
:root {
  --ground: #f7f8f9;
  --surface: #ffffff;
  --border: #e5e7eb;
  --control: #c9ced6;
  --text: #15181c;
  --muted: #5b6370;
  --accent: #1d6ae0;
  --positive: #247b50;
  --negative: #c4242a;
  --warning: #92400e;
}

.v-application.v-application {
  font-family: 'Figtree', system-ui, sans-serif;
  color: var(--text);
  background: var(--ground);

  p {
    margin: 0;
  }

  // Vuetify makes the page as tall as the screen without toolbars, which lets phones scroll it.
  .v-application--wrap {
    min-height: 0;
    backface-visibility: visible;
  }

  .v-btn {
    text-transform: none;
    letter-spacing: 0;
    font-weight: 600;
  }

  a:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    transition-duration: 0.01ms !important;
  }
}
</style>
