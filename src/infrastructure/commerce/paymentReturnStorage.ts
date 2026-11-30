import * as SecureStore from 'expo-secure-store';
export const paymentReturnStorage = {
  read: (owner: string) => SecureStore.getItemAsync('estetica.payment.return.' + owner),
  save: (owner: string, id: string | null) => id === null ? SecureStore.deleteItemAsync('estetica.payment.return.' + owner) : SecureStore.setItemAsync('estetica.payment.return.' + owner, id),
};
