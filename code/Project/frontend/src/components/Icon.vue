<script setup>
defineProps({ name: String });
const paths = {
  map: 'M9 18l-6 3V6l6-3 6 3 6-3v15l-6 3-6-3zm0 0V3m6 3v15',
  locate: 'M12 3v3m0 12v3M3 12h3m12 0h3M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0z',
  plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M6 18L18 6',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M13 3.13a4 4 0 0 1 0 7.75M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  building: 'M4 21V3h12v18M16 9h4v12M2 21h20M8 7h4M8 11h4M8 15h4M8 21v-3h4v3',
  arrow: 'M4 12h16m-6-6 6 6-6 6', clock: 'M12 8v4l3 3M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  pin: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0zM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  walk: 'M13 4h.01M12 8l-3 4-4 1m7-5 4 4 4 1M9 12l3 3-3 7m3-7 5 7',
  car: 'M3 16V9l2-5h14l2 5v7H3zm0-7h18M6 16v4m12-4v4M6 12h2m8 0h2',
  layers: 'M12 3 2 9l10 6 10-6-10-6zM2 13l10 6 10-6M2 17l10 6 10-6',
  chevron: 'M6 9l6 6 6-6', check: 'M5 12l4 4L19 6', edit: 'M16 3l5 5L9 20l-6 1 1-6L16 3z',
};
</script>
<template><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="paths[name] || paths.pin" /></svg></template>
