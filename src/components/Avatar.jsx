import { useEffect, useState } from 'react';
import { peekAvatar, requestAvatar, subscribeAvatars } from '../api.js';

function hashCode(s) {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h << 5) - h + s.charCodeAt(i);
  return h;
}

/**
 * Lazy avatar: requests are queued with limited concurrency, cached in the
 * main process (memory + disk), and fall back to deterministic initials.
 */
export function Avatar({ id, login, size = 'md', className = '' }) {
  const key = `${Number(id) || 0}:${login || ''}`;
  const [state, setState] = useState(() => peekAvatar(id, login));
  const [failedUrl, setFailedUrl] = useState(null);

  useEffect(() => {
    const cur = peekAvatar(id, login);
    setState(cur);
    setFailedUrl(null);
    if (!cur || cur.status === 'error') {
      setState(requestAvatar(id, login));
    }
    const off = subscribeAvatars(() => {
      setState(peekAvatar(id, login));
    });
    return off;
  }, [id, login]);

  const dataUrl = state && state.dataUrl && failedUrl !== state.dataUrl ? state.dataUrl : null;
  const initials = String(login || 'gh').replace(/[^a-zA-Z0-9]/g, '').slice(0, 2) || 'gh';
  const hue = Math.abs(hashCode(String(login || key))) % 360;

  // Deterministic initials are always shown underneath, so a slow avatar never
  // leaves an empty hole; the real image fades in over them when ready.
  return (
    <span
      className={`avatar ${size} ${dataUrl ? 'has-img' : ''} ${className}`}
      style={{ background: `hsl(${hue} 32% 88%)` }}
      aria-hidden="true"
    >
      {!dataUrl && <span className="avatar-fallback" style={{ color: `hsl(${hue} 36% 28%)` }}>{initials}</span>}
      {dataUrl && (
        <img src={dataUrl} alt="" draggable="false" onError={() => setFailedUrl(dataUrl)} />
      )}
    </span>
  );
}
