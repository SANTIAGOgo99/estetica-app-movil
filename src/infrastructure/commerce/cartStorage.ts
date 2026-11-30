import * as SecureStore from 'expo-secure-store';
export const cartStorage = {
  read: (owner: string) => SecureStore.getItemAsync('estetica.cart.pending.' + owner),
  save: (owner: string, value: string | null) => value === null
    ? SecureStore.deleteItemAsync('estetica.cart.pending.' + owner)
    : SecureStore.setItemAsync('estetica.cart.pending.' + owner, value),
};
