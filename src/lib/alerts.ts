const PORTAL_ID = 'custom-alert-portal';

function ensureAlertPortal(): HTMLElement {
  let portal = document.getElementById(PORTAL_ID);
  if (portal) return portal;

  // Never mount inside the sticky header — its stacking context hides toasts
  // below the bar even when the node is present in the DOM.
  portal = document.createElement('div');
  portal.id = PORTAL_ID;
  portal.setAttribute('aria-live', 'polite');
  portal.className =
    'fixed top-20 right-4 z-[9999] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 pointer-events-none';
  document.body.appendChild(portal);
  return portal;
}

export const showCustomAlert = (
  message: string,
  type: 'success' | 'error' | 'warning' = 'success'
) => {
  if (typeof document === 'undefined') return;

  const alertBox = ensureAlertPortal();

  const div = document.createElement('div');
  let bgColor = '';
  switch (type) {
    case 'success':
      bgColor = 'bg-green-100 text-green-800 border border-green-300';
      break;
    case 'error':
      bgColor = 'bg-red-100 text-red-800 border border-red-300';
      break;
    case 'warning':
      bgColor = 'bg-yellow-100 text-yellow-800 border border-yellow-300';
      break;
  }

  div.className = `pointer-events-auto p-4 rounded-lg shadow-xl mb-0 transition-opacity duration-500 text-sm font-semibold ${bgColor}`;
  div.setAttribute('role', 'status');
  div.textContent = message;
  alertBox.appendChild(div);

  setTimeout(() => {
    div.style.opacity = '0';
    setTimeout(() => div.remove(), 500);
  }, 6000);
};
