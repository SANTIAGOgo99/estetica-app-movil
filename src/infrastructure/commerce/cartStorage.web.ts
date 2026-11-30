export const cartStorage = {
  read: async (owner: string) => typeof window === 'undefined' ? null : window.localStorage.getItem('estetica.cart.pending.' + owner),
  save: async (owner: string, value: string | null) => {
    const key = 'estetica.cart.pending.' + owner;
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  },
};
