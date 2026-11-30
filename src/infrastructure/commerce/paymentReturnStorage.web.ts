export const paymentReturnStorage = {
  read: async (owner: string) => typeof window === 'undefined' ? null : window.localStorage.getItem('estetica.payment.return.' + owner),
  save: async (owner: string, id: string | null) => { const key = 'estetica.payment.return.' + owner; if (id === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, id); },
};
