import { ref, onUnmounted } from 'vue';
export function useGeolocation(store) {
  const active = ref(false);
  const searching = ref(false);
  let watch;
  const stop = () => { if (watch != null) navigator.geolocation.clearWatch(watch); watch = null; active.value = false; searching.value = false; };
  const start = () => {
    if (!window.isSecureContext) { store.error = 'Geolocation requires HTTPS, except on localhost. You can choose your position on the map.'; return; }
    if (!navigator.geolocation) { store.error = 'Geolocation is unavailable. Choose your position on the map.'; return; }
    stop(); active.value = true; searching.value = true;
    watch = navigator.geolocation.watchPosition(position => {
      searching.value = false;
      store.setPosition({ lat: position.coords.latitude, lng: position.coords.longitude, accuracy: position.coords.accuracy, source: 'gps', timestamp: position.timestamp });
    }, error => {
      searching.value = false;
      store.error = error.code === 1 ? 'GPS permission denied. You can choose your position on the map.' : 'GPS position unavailable or timed out. Try again or choose your position on the map.';
      stop();
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
  };
  onUnmounted(stop);
  return { active, searching, start, stop };
}
